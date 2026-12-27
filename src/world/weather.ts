import * as THREE from 'three';

export type WeatherPreset = 'clear' | 'rain' | 'snow' | 'fog';

const RAIN_COUNT = 850;
const SNOW_COUNT = 600;
const VOLUME_XZ = 46;
const VOLUME_Y = 22;

function createSnowflakeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255,255,255,0.98)');
  g.addColorStop(0.45, 'rgba(235,244,255,0.75)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lightweight camera-anchored Weather FX system (single draw call per active effect):
 * - 'clear': clean sunny air
 * - 'rain' : slanted fast falling rain streaks wrapping seamlessly around camera
 * - 'snow' : drifting soft snowflakes swirling smoothly around camera
 * - 'fog'  : thick atmospheric mist fog + low ground haze planes
 */
export class WeatherSystem {
  readonly group = new THREE.Group();
  private preset: WeatherPreset = 'clear';

  private readonly rainLines: THREE.LineSegments;
  private readonly rainPos: Float32Array;
  private readonly rainSpeed: Float32Array;

  private readonly snowPoints: THREE.Points;
  private readonly snowPos: Float32Array;
  private readonly snowPhase: Float32Array;
  private readonly snowSpeed: Float32Array;

  private readonly fogVeilGroup = new THREE.Group();

  constructor() {
    // === RAIN ===
    this.rainPos = new Float32Array(RAIN_COUNT * 6);
    this.rainSpeed = new Float32Array(RAIN_COUNT);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const x = (Math.random() - 0.5) * VOLUME_XZ;
      const y = Math.random() * VOLUME_Y;
      const z = (Math.random() - 0.5) * VOLUME_XZ;
      this.rainSpeed[i] = 18 + Math.random() * 10;
      const len = 0.65 + Math.random() * 0.45;
      this.rainPos[i * 6] = x;
      this.rainPos[i * 6 + 1] = y;
      this.rainPos[i * 6 + 2] = z;
      this.rainPos[i * 6 + 3] = x + 0.14;
      this.rainPos[i * 6 + 4] = y - len;
      this.rainPos[i * 6 + 5] = z + 0.08;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xc2dfff,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.group.add(this.rainLines);

    // === SNOW ===
    this.snowPos = new Float32Array(SNOW_COUNT * 3);
    this.snowPhase = new Float32Array(SNOW_COUNT);
    this.snowSpeed = new Float32Array(SNOW_COUNT);
    for (let i = 0; i < SNOW_COUNT; i++) {
      this.snowPos[i * 3] = (Math.random() - 0.5) * VOLUME_XZ;
      this.snowPos[i * 3 + 1] = Math.random() * VOLUME_Y;
      this.snowPos[i * 3 + 2] = (Math.random() - 0.5) * VOLUME_XZ;
      this.snowPhase[i] = Math.random() * Math.PI * 2;
      this.snowSpeed[i] = 1.45 + Math.random() * 1.4;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    const snowMat = new THREE.PointsMaterial({
      map: createSnowflakeTexture(),
      size: 0.34,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.group.add(this.snowPoints);

    // === FOG MIST VEILS ===
    const mistMat = new THREE.MeshBasicMaterial({
      color: 0xdce4ea,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const y of [0.85, 2.2]) {
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), mistMat);
      sheet.rotation.x = -Math.PI / 2;
      sheet.position.y = y;
      this.fogVeilGroup.add(sheet);
    }
    this.fogVeilGroup.visible = false;
    this.group.add(this.fogVeilGroup);
  }

  getPreset(): WeatherPreset {
    return this.preset;
  }

  setPreset(preset: WeatherPreset): void {
    this.preset = preset;
    this.rainLines.visible = preset === 'rain';
    this.snowPoints.visible = preset === 'snow';
    this.fogVeilGroup.visible = preset === 'fog';
  }

  /** Modulates scene fog density cleanly on top of the active sky preset */
  applyFogAdjustment(scene: THREE.Scene, baseDensity: number): void {
    const fog = scene.fog as THREE.FogExp2 | null;
    if (!fog) return;
    if (this.preset === 'fog') {
      fog.density = 0.025;
      fog.color.lerp(new THREE.Color(0xd2dce4), 0.55);
    } else if (this.preset === 'rain') {
      fog.density = Math.max(baseDensity, 0.0115);
    } else if (this.preset === 'snow') {
      fog.density = Math.max(baseDensity, 0.013);
    } else {
      fog.density = baseDensity;
    }
  }

  update(dt: number, elapsed: number, focusPos: THREE.Vector3): void {
    if (this.preset === 'rain') {
      this.rainLines.position.set(focusPos.x, 0, focusPos.z);
      const attr = this.rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < RAIN_COUNT; i++) {
        const sp = this.rainSpeed[i] * dt;
        let x = this.rainPos[i * 6] + sp * 0.14;
        let y = this.rainPos[i * 6 + 1] - sp;
        let z = this.rainPos[i * 6 + 2] + sp * 0.06;
        if (y < 0) {
          y = VOLUME_Y - Math.random() * 2;
          x = (Math.random() - 0.5) * VOLUME_XZ;
          z = (Math.random() - 0.5) * VOLUME_XZ;
        }
        const len = 0.78 + (i % 5) * 0.09;
        this.rainPos[i * 6] = x;
        this.rainPos[i * 6 + 1] = y;
        this.rainPos[i * 6 + 2] = z;
        this.rainPos[i * 6 + 3] = x + 0.14;
        this.rainPos[i * 6 + 4] = y - len;
        this.rainPos[i * 6 + 5] = z + 0.08;
      }
      attr.needsUpdate = true;
    } else if (this.preset === 'snow') {
      this.snowPoints.position.set(focusPos.x, 0, focusPos.z);
      const attr = this.snowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < SNOW_COUNT; i++) {
        const ph = this.snowPhase[i];
        this.snowPos[i * 3] += Math.sin(elapsed * 0.8 + ph) * 0.55 * dt;
        this.snowPos[i * 3 + 1] -= this.snowSpeed[i] * dt;
        this.snowPos[i * 3 + 2] += Math.cos(elapsed * 0.65 + ph) * 0.45 * dt;
        if (this.snowPos[i * 3 + 1] < 0.05) {
          this.snowPos[i * 3 + 1] = VOLUME_Y;
          this.snowPos[i * 3] = (Math.random() - 0.5) * VOLUME_XZ;
          this.snowPos[i * 3 + 2] = (Math.random() - 0.5) * VOLUME_XZ;
        }
      }
      attr.needsUpdate = true;
    } else if (this.preset === 'fog') {
      this.fogVeilGroup.position.set(
        focusPos.x + Math.sin(elapsed * 0.18) * 6,
        0,
        focusPos.z + Math.cos(elapsed * 0.15) * 6
      );
    }
  }
}
