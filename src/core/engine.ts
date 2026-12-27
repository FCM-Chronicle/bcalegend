import * as THREE from 'three';
import { COLORS, PLAYER } from './constants';
import type { SkyPreset } from '../world/textures';

export type GraphicsTier = 'low' | 'medium' | 'high';

/**
 * Core Three.js rendering context (scene, camera, renderer, golden-hour lighting rig,
 * procedural environment reflections, and live device-adaptive graphics quality scaler).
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
  private readonly isMobileTouch: boolean;

  // Live adaptive graphics quality state
  private qualityTier: GraphicsTier;
  private fpsWindowTime = 0;
  private fpsWindowFrames = 0;
  private lowFpsStreak = 0;
  private highFpsStreak = 0;
  private readonly baseExposureMap: Record<SkyPreset, number> = {
    day: 1.07,
    sunset: 1.06,
    night: 1.12,
    incursion: 1.06,
  };
  private currentSkyPreset: SkyPreset = 'day';

  private readonly container: HTMLElement;
  private rafId: number | null = null;
  private lastTime = 0;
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
      antialias: !this.isMobileTouch || this.qualityTier === 'high',
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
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
    this.sunLight.castShadow = true;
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

    this.rebuildEnvironmentMap('day');
    this.applyQualityTier(this.qualityTier);

    window.addEventListener('resize', this.handleResize);
  }

  private detectInitialQualityTier(): GraphicsTier {
    const cores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 4) : 4;
    const mem = typeof navigator !== 'undefined' ? ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4) : 4;
    if (this.isMobileTouch) {
      if (cores >= 8 && mem >= 6) return 'medium';
      if (cores <= 4 || mem <= 2) return 'low';
      return 'medium';
    }
    if (cores >= 8 && mem >= 8) return 'high';
    if (cores <= 2 || mem <= 2) return 'low';
    return 'medium';
  }

  getQualityTier(): GraphicsTier {
    return this.qualityTier;
  }

  applyQualityTier(tier: GraphicsTier): void {
    this.qualityTier = tier;
    const nativeDpr = window.devicePixelRatio || 1;
    const maxDpr = tier === 'high' ? 2.0 : tier === 'medium' ? 1.5 : 1.0;
    const shadowSize = tier === 'high' ? 2048 : tier === 'medium' ? 1024 : 512;

    this.renderer.setPixelRatio(Math.min(nativeDpr, maxDpr));
    this.renderer.shadowMap.type =
      tier === 'low' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
      this.sunLight.shadow.map = null;
    }
    this.renderer.shadowMap.needsUpdate = true;

    // Keep subtle specular environment reflections on medium/high, skip on ultra-low devices
    if (tier === 'low') {
      this.scene.environment = null;
    } else if (this.envRenderTarget) {
      this.scene.environment = this.envRenderTarget.texture;
    }
    this.renderer.toneMappingExposure = this.baseExposureMap[this.currentSkyPreset];
  }

  /** Lightweight procedural sky/turf reflection map so boots, ball, posts & kits catch crisp light! */
  private rebuildEnvironmentMap(preset: SkyPreset): void {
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
      if (this.qualityTier !== 'low') {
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
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  start(updateFn: (dt: number, elapsed: number) => void): void {
    this.updateFn = updateFn;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      // Clamp dt to protect physics against tab-switching spikes
      const dt = Math.min(rawDt, 0.05);
      this.elapsed += dt;

      // Live adaptive quality scaling based on real frame pacing (ignore tab-switch spikes > 0.25s)
      if (rawDt > 0.001 && rawDt < 0.25) {
        this.fpsWindowTime += rawDt;
        this.fpsWindowFrames += 1;
        if (this.fpsWindowTime >= 2.0) {
          const avgFps = this.fpsWindowFrames / this.fpsWindowTime;
          this.fpsWindowTime = 0;
          this.fpsWindowFrames = 0;
          if (avgFps < 36) {
            this.lowFpsStreak += 1;
            this.highFpsStreak = 0;
            if (this.lowFpsStreak >= 2 && this.qualityTier !== 'low') {
              this.lowFpsStreak = 0;
              this.applyQualityTier(this.qualityTier === 'high' ? 'medium' : 'low');
            }
          } else if (avgFps > 56) {
            this.highFpsStreak += 1;
            this.lowFpsStreak = 0;
            if (this.highFpsStreak >= 4 && this.qualityTier !== 'high') {
              this.highFpsStreak = 0;
              this.applyQualityTier(this.qualityTier === 'low' ? 'medium' : 'high');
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
  };

  dispose(): void {
    this.stop();
    window.removeEventListener('resize', this.handleResize);
    this.renderer.dispose();
  }
}
