import * as THREE from 'three';
import type { PassTargetZone } from '../core/types';

/**
 * 3D ground pass target zone for Precision Pass training mode.
 * Displays a crisp glowing landing ring, pulsing inner circle, and tall translucent marker beacon.
 */
export class PassTargetVisual {
  readonly group = new THREE.Group();
  private readonly outerRing: THREE.Mesh;
  private readonly innerDisc: THREE.Mesh;
  private readonly beam: THREE.Mesh;
  private readonly diamond: THREE.Mesh;
  private activeTarget: PassTargetZone | null = null;
  private hitFlash = 0;

  constructor() {
    this.outerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 1.0, 40),
      new THREE.MeshBasicMaterial({
        color: 0x3ef0ff,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.outerRing.rotation.x = -Math.PI / 2;
    this.outerRing.position.y = 0.032;
    this.group.add(this.outerRing);

    this.innerDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.84, 32),
      new THREE.MeshBasicMaterial({
        color: 0x2ed573,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.innerDisc.rotation.x = -Math.PI / 2;
    this.innerDisc.position.y = 0.028;
    this.group.add(this.innerDisc);

    // Subtle vertical beacon cylinder so the target pops clearly across the pitch
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.72, 2.2, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x3ef0ff,
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.beam.position.y = 1.1;
    this.group.add(this.beam);

    // Floating downward diamond marker
    this.diamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.26, 0),
      new THREE.MeshStandardMaterial({
        color: 0x3ef0ff,
        emissive: 0x00c2d1,
        emissiveIntensity: 0.7,
        roughness: 0.25,
      })
    );
    this.diamond.position.y = 2.45;
    this.group.add(this.diamond);

    this.group.visible = false;
  }

  setTarget(target: PassTargetZone | null): void {
    this.activeTarget = target;
    if (!target) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    this.group.position.set(target.x, 0, target.z);
    this.outerRing.scale.setScalar(target.radius);
    this.innerDisc.scale.setScalar(target.radius);
    this.beam.scale.set(target.radius * 0.85, 1, target.radius * 0.85);
    this.hitFlash = 0;
  }

  flashHit(): void {
    this.hitFlash = 1.0;
  }

  update(dt: number, elapsed: number): void {
    if (!this.activeTarget) return;

    const pulse = 1 + Math.sin(elapsed * 4.5) * 0.06;
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 2.2);
      (this.outerRing.material as THREE.MeshBasicMaterial).color.setHex(0xffe042);
      (this.innerDisc.material as THREE.MeshBasicMaterial).opacity = 0.52;
      this.outerRing.scale.setScalar(this.activeTarget.radius * (1 + (1 - this.hitFlash) * 0.4));
    } else {
      (this.outerRing.material as THREE.MeshBasicMaterial).color.setHex(0x3ef0ff);
      (this.innerDisc.material as THREE.MeshBasicMaterial).opacity = 0.22 + Math.sin(elapsed * 4.5) * 0.08;
      this.outerRing.scale.setScalar(this.activeTarget.radius * pulse);
    }

    this.diamond.position.y = 2.15 + Math.sin(elapsed * 3.8) * 0.16;
    this.diamond.rotation.y = elapsed * 2.0;
  }
}
