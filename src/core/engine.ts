import * as THREE from 'three';
import { COLORS, PLAYER } from './constants';
import type { SkyPreset } from '../world/textures';

export type GraphicsTier = 'ultra_low' | 'low' | 'medium' | 'high';
export type RenderMode = 'active' | 'idle' | 'paused';

const GFX_STORAGE_KEY = 'striker_gfx_tier_v1';

/**
 * Core Three.js rendering context (scene, camera, renderer, golden-hour lighting rig,
 * procedural environment reflections, FPS limiter, idle/pause throttling, and
 * thermal-safe adaptive graphics quality scaler).
 */
export class GameEngine {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private baseFogDensity = 0.0052;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  readonly isMobileTouch: boolean;

  // Live thermal-safe graphics quality & FPS cap state
  private qualityTier: GraphicsTier;
  private targetFps = 30;
  private renderMode: RenderMode = 'idle';
  private forceRenderOnce = true;
  private shadowUpdateInterval = 2;
  private shadowFrameCounter = 0;
  private fpsWindowTime = 0;
  private fpsWindowFrames = 0;
  private lowFpsStreak = 0;
  private highFpsStreak = 0;
  private lastRenderTime = 0;
  private readonly baseExposureMap: Record<SkyPreset, number> = {
    day: 1.07,
    sunset: 1.06,
    night: 1.12,
    incursion: 1.06,
  };
  private currentSkyPreset: SkyPreset = 'day';

  private readonly container: HTMLElement;
  private rafId: number | null = null;
  private updateFn: ((dt: number, elapsed: number) => void) | null = null;
  private elapsed = 0;

  constructor(container: HTMLElement) {
    this.container = container;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(COLORS.FOG, 0.0068);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(PLAYER.BASE_FOV, width / height, 0.08, 340);
    this.camera.rotation.order = 'YXZ';

    this.isMobileTouch =
      window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.qualityTier = this.detectInitialQualityTier();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobileTouch && this.qualityTier === 'high',
      powerPreference: this.isMobileTouch ? 'low-power' : 'default',
      precision: this.isMobileTouch ? 'mediump' : 'highp',
    });
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.baseExposureMap.day;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    container.appendChild(this.renderer.domElement);

    // Golden-hour daylight lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xb2dbff, 0x3b7334, 0.92);
    this.hemiLight.position.set(0, 40, 0);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(COLORS.SUN_LIGHT, 2.28);
    this.sunLight.position.set(28, 36, 20);
    this.sunLight.castShadow = false;
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 110;
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0007;
    this.sunLight.shadow.normalBias = 0.04;
    this.scene.add(this.sunLight);

    // Cool subtle rim light from behind the goal so ball, players, and cones pop with depth
    this.rimLight = new THREE.DirectionalLight(0xa3ceff, 0.56);
    this.rimLight.position.set(-18, 14, -40);
    this.scene.add(this.rimLight);

    if (!this.isMobileTouch) {
      this.rebuildEnvironmentMap('day');
    }
    this.applyQualityTier(this.qualityTier, false);

    window.addEventListener('resize', this.handleResize);
  }

  private detectInitialQualityTier(): GraphicsTier {
    try {
      const saved = localStorage.getItem(GFX_STORAGE_KEY) as GraphicsTier | null;
      if (saved === 'ultra_low' || saved === 'low' || saved === 'medium' || saved === 'high') {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 4;
    const mem = typeof navigator !== 'undefined' ? ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4) : 4;
    if (this.isMobileTouch) {
      // Default mobile to thermal-friendly low (30 FPS, no shadow pass, no PMREM) to prevent overheating
      return cores <= 4 || mem <= 3 ? 'ultra_low' : 'low';
    }
    if (cores >= 8 && mem >= 8) return 'high';
    if (cores <= 2 || mem <= 2) return 'low';
    return 'medium';
  }

  getQualityTier(): GraphicsTier {
    return this.qualityTier;
  }

  getTargetFps(): number {
    return this.targetFps;
  }

  setRenderMode(mode: RenderMode): void {
    if (this.renderMode === mode) return;
    this.renderMode = mode;
    if (mode !== 'paused') {
      this.forceRenderOnce = true;
    }
    // Reset FPS window on mode transitions so menu throttling never triggers downgrade
    this.fpsWindowTime = 0;
    this.fpsWindowFrames = 0;
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
  }

  requestRender(): void {
    this.forceRenderOnce = true;
  }

  applyQualityTier(tier: GraphicsTier, persist = false): void {
    this.qualityTier = tier;
    if (persist) {
      try {
        localStorage.setItem(GFX_STORAGE_KEY, tier);
      } catch {
        // ignore storage errors
      }
    }

    const lowPowerUi = tier === 'ultra_low' || tier === 'low' || this.isMobileTouch;
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('low-power', lowPowerUi);
    }

    const nativeDpr = window.devicePixelRatio || 1;
    const maxDpr =
      tier === 'high'
        ? (this.isMobileTouch ? 1.25 : 1.5)
        : tier === 'medium'
          ? (this.isMobileTouch ? 1.05 : 1.25)
          : tier === 'low'
            ? 0.9
            : 0.72;

    this.targetFps =
      tier === 'high'
        ? 60
        : tier === 'medium'
          ? (this.isMobileTouch ? 40 : 60)
          : 30;

    this.renderer.setPixelRatio(Math.min(nativeDpr, maxDpr));
    this.renderer.shadowMap.autoUpdate = false;
    this.shadowFrameCounter = 0;

    if (tier === 'ultra_low' || tier === 'low') {
      // Disable real-time shadow maps; rely on existing ground contact shadow discs under players & ball
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      this.scene.environment = null;
      this.renderer.toneMappingExposure = this.baseExposureMap[this.currentSkyPreset];
      this.forceRenderOnce = true;
      return;
    }

    const shadowSize =
      tier === 'high'
        ? (this.isMobileTouch ? 1024 : 2048)
        : (this.isMobileTouch ? 512 : 1024);

    this.shadowUpdateInterval =
      tier === 'high'
        ? (this.isMobileTouch ? 2 : 1)
        : (this.isMobileTouch ? 3 : 2);

    this.renderer.shadowMap.enabled = true;
    this.sunLight.castShadow = true;
    this.renderer.shadowMap.type =
      tier === 'medium' && this.isMobileTouch ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.renderer.shadowMap.needsUpdate = true;

    // Skip expensive PMREM environment reflections on mobile GPUs
    if (this.isMobileTouch) {
      this.scene.environment = null;
    } else if (this.envRenderTarget) {
      this.scene.environment = this.envRenderTarget.texture;
    }
    this.renderer.toneMappingExposure = this.baseExposureMap[this.currentSkyPreset];
    this.forceRenderOnce = true;
  }

  /** Lightweight procedural sky/turf reflection map so desktop boots, ball, posts & kits catch crisp light. */
  private rebuildEnvironmentMap(preset: SkyPreset): void {
    if (this.isMobileTouch) return;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      const skyColor =
        preset === 'night' ? 0x162b52 : preset === 'sunset' ? 0xf2a16b : preset === 'incursion' ? 0x2d2838 : 0x7cbfff;
      const groundColor =
        preset === 'night' ? 0x12261a : preset === 'sunset' ? 0x3b2c20 : preset === 'incursion' ? 0x1f2622 : 0x2d6e30;
      const hemi = new THREE.HemisphereLight(skyColor, groundColor, 2.2);
      envScene.add(hemi);
      const sunOrb = new THREE.Mesh(
        new THREE.SphereGeometry(2.5, 12, 8),
        new THREE.MeshBasicMaterial({
          color: preset === 'night' ? 0xd8e8ff : preset === 'sunset' ? 0xffae66 : 0xfff3da,
        })
      );
      sunOrb.position.set(16, 14, -18);
      envScene.add(sunOrb);

      const nextRt = pmrem.fromScene(envScene, 0.04);
      pmrem.dispose();
      if (this.envRenderTarget) this.envRenderTarget.dispose();
      this.envRenderTarget = nextRt;
      if (this.qualityTier === 'medium' || this.qualityTier === 'high') {
        this.scene.environment = nextRt.texture;
      }
    } catch {
      // Gracefully ignore on constrained WebGL contexts
    }
  }

  getBaseFogDensity(): number {
    return this.baseFogDensity;
  }

  applySkyPreset(preset: SkyPreset): void {
    this.currentSkyPreset = preset;
    const fog = this.scene.fog as THREE.FogExp2;
    if (preset === 'sunset') {
      fog.color.setHex(0xd48e66);
      this.baseFogDensity = 0.0056;
      fog.density = this.baseFogDensity;
      this.hemiLight.color.setHex(0xffc39c);
      this.hemiLight.groundColor.setHex(0x4a2f22);
      this.hemiLight.intensity = 0.85;
      this.sunLight.color.setHex(0xff924c);
      this.sunLight.intensity = 2.15;
      this.sunLight.position.set(22, 16, -42);
      this.rimLight.color.setHex(0xb876ff);
      this.rimLight.intensity = 0.62;
    } else if (preset === 'night') {
      fog.color.setHex(0x0c172b);
      this.baseFogDensity = 0.0062;
      fog.density = this.baseFogDensity;
      this.hemiLight.color.setHex(0x7aa4e8);
      this.hemiLight.groundColor.setHex(0x162b1c);
      this.hemiLight.intensity = 0.96;
      this.sunLight.color.setHex(0xdfe8ff);
      this.sunLight.intensity = 1.78;
      this.sunLight.position.set(-20, 42, -24);
      this.rimLight.color.setHex(0x7ab8ff);
      this.rimLight.intensity = 0.88;
    } else if (preset === 'incursion') {
      fog.color.setHex(0x1f1c28);
      this.baseFogDensity = 0.0056;
      fog.density = this.baseFogDensity;
      this.hemiLight.color.setHex(0x9fb0cc);
      this.hemiLight.groundColor.setHex(0x232a24);
      this.hemiLight.intensity = 0.9;
      this.sunLight.color.setHex(0xebd0c0);
      this.sunLight.intensity = 1.88;
      this.sunLight.position.set(-14, 24, -46);
      this.rimLight.color.setHex(0xc4736c);
      this.rimLight.intensity = 0.62;
    } else {
      fog.color.setHex(COLORS.FOG);
      this.baseFogDensity = 0.0052;
      fog.density = this.baseFogDensity;
      this.hemiLight.color.setHex(0xb2dbff);
      this.hemiLight.groundColor.setHex(0x3b7334);
      this.hemiLight.intensity = 0.92;
      this.sunLight.color.setHex(COLORS.SUN_LIGHT);
      this.sunLight.intensity = 2.28;
      this.sunLight.position.set(28, 36, 20);
      this.rimLight.color.setHex(0xa3ceff);
      this.rimLight.intensity = 0.56;
    }
    this.renderer.toneMappingExposure = this.baseExposureMap[preset];
    this.rebuildEnvironmentMap(preset);
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.forceRenderOnce = true;
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  start(updateFn: (dt: number, elapsed: number) => void): void {
    this.updateFn = updateFn;
    this.lastRenderTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      if (document.hidden) {
        this.lastRenderTime = now;
        return;
      }

      // Skip continuous GPU rendering while paused (still flush input deltas & allow 1-shot previews)
      if (this.renderMode === 'paused') {
        const rawDt = (now - this.lastRenderTime) / 1000;
        if (this.updateFn && rawDt >= 0.05) {
          this.lastRenderTime = now;
          this.updateFn(Math.min(rawDt, 0.05), this.elapsed);
        }
        if (this.forceRenderOnce) {
          this.forceRenderOnce = false;
          this.renderer.render(this.scene, this.camera);
        }
        return;
      }

      // Strict FPS cap: 15 FPS in menu/idle overlays, tier-based cap (30/40/60) during active play
      const effectiveFps = this.renderMode === 'idle' ? 15 : this.targetFps;
      const minIntervalMs = 1000 / effectiveFps;
      const elapsedMs = now - this.lastRenderTime;
      if (!this.forceRenderOnce && elapsedMs < minIntervalMs - 1.5) {
        return;
      }
      this.forceRenderOnce = false;

      const rawDt = elapsedMs / 1000;
      this.lastRenderTime = now;
      // Clamp dt to protect physics against tab-switching spikes
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
      this.elapsed += dt;

      // Thermal-safe adaptive quality downgrade during active play (never auto-upgrades on mobile)
      if (this.renderMode === 'active' && rawDt > 0.005 && rawDt < 0.25) {
        this.fpsWindowTime += rawDt;
        this.fpsWindowFrames += 1;
        if (this.fpsWindowTime >= 2.2) {
          const avgFps = this.fpsWindowFrames / this.fpsWindowTime;
          this.fpsWindowTime = 0;
          this.fpsWindowFrames = 0;
          const downThreshold = Math.min(25, this.targetFps * 0.78);
          if (avgFps < downThreshold) {
            this.lowFpsStreak += 1;
            this.highFpsStreak = 0;
            if (this.lowFpsStreak >= 2 && this.qualityTier !== 'ultra_low') {
              this.lowFpsStreak = 0;
              const next: GraphicsTier =
                this.qualityTier === 'high'
                  ? 'medium'
                  : this.qualityTier === 'medium'
                    ? 'low'
                    : 'ultra_low';
              this.applyQualityTier(next, false);
            }
          } else if (!this.isMobileTouch && avgFps > 57) {
            this.highFpsStreak += 1;
            this.lowFpsStreak = 0;
            if (this.highFpsStreak >= 5 && this.qualityTier !== 'high') {
              this.highFpsStreak = 0;
              const next: GraphicsTier =
                this.qualityTier === 'ultra_low'
                  ? 'low'
                  : this.qualityTier === 'low'
                    ? 'medium'
                    : 'high';
              this.applyQualityTier(next, false);
            }
          } else {
            this.lowFpsStreak = 0;
            this.highFpsStreak = 0;
          }
        }
      }

      if (this.updateFn) {
        this.updateFn(dt, this.elapsed);
      }

      if (this.renderer.shadowMap.enabled) {
        this.shadowFrameCounter += 1;
        if (this.shadowFrameCounter >= this.shadowUpdateInterval) {
          this.shadowFrameCounter = 0;
          this.renderer.shadowMap.needsUpdate = true;
        }
      }

      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private handleResize = (): void => {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.forceRenderOnce = true;
  };

  dispose(): void {
    this.stop();
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }
}
