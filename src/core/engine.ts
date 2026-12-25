import * as THREE from 'three';
import { COLORS, PLAYER } from './constants';

/**
 * Core Three.js rendering context (scene, camera, renderer, golden-hour lighting rig).
 */
export class GameEngine {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly sunLight: THREE.DirectionalLight;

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
    this.camera = new THREE.PerspectiveCamera(PLAYER.BASE_FOV, width / height, 0.08, 260);
    this.camera.rotation.order = 'YXZ';

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    container.appendChild(this.renderer.domElement);

    // Golden-hour daylight lighting rig
    const hemi = new THREE.HemisphereLight(0xaad5ff, 0x3b6e32, 0.88);
    hemi.position.set(0, 40, 0);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(COLORS.SUN_LIGHT, 2.15);
    this.sunLight.position.set(28, 36, 20);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 110;
    const d = 34;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);

    // Cool subtle rim light from behind the goal so ball and cones pop with depth
    const rim = new THREE.DirectionalLight(0x9bc7ff, 0.45);
    rim.position.set(-18, 14, -40);
    this.scene.add(rim);

    window.addEventListener('resize', this.handleResize);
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
