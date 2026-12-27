import * as THREE from 'three';
import { BALL } from '../core/constants';
import { createSoccerBallTexture } from '../world/textures';

/**
 * 3D Soccer ball entity with physical state, rolling quaternion rotation,
 * Magnus spin vector, soft ground shadow disc, and possession indicator ring.
 */
export class SoccerBall {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  readonly shadowDisc: THREE.Mesh;
  readonly controlRing: THREE.Mesh;

  readonly pos = new THREE.Vector3(0, BALL.RADIUS, 0);
  readonly vel = new THREE.Vector3(0, 0, 0);
  readonly spin = new THREE.Vector3(0, 0, 0); // rad/s around axis

  // Telemetry for goal screen
  lastKickOrigin = new THREE.Vector3(0, 0, 0);
  lastKickSpeed = 0;
  lastKickTime = -10;
  lastKickWasShot = false;
  kickCooldown = 0;
  dribbleSoundCooldown = 0;
  dribbleTouchTimer = 0;
  dribbleFootSide: 1 | -1 = 1;
  inControl = false;

  private readonly tmpAxis = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly prevVisualPos = new THREE.Vector3(0, BALL.RADIUS, 0);
  private hasPrevVisualPos = false;
  private readonly trailMeshes: Array<{ mesh: THREE.Mesh; life: number }> = [];
  private readonly trailGeo = new THREE.SphereGeometry(BALL.RADIUS * 0.42, 8, 8);
  private trailAccum = 0;

  constructor() {
    const tex = createSoccerBallTexture();
    const geo = new THREE.SphereGeometry(BALL.RADIUS, 32, 24);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.42,
      metalness: 0.04,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.group.add(this.mesh);

    // Pre-allocate trail particles for zero GC curve-shot visual ribbon
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(
        this.trailGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffd86b,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      m.visible = false;
      this.group.add(m);
      this.trailMeshes.push({ mesh: m, life: 0 });
    }

    // Subtle soft dark ground contact shadow (stays at y=0.018 directly under ball)
    this.shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(BALL.RADIUS * 1.18, 20),
      new THREE.MeshBasicMaterial({
        color: 0x0b1f0d,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.018;
    this.group.add(this.shadowDisc);

    // Subtle possession / kickable ring around ball so 1st-person spacing is crystal clear
    this.controlRing = new THREE.Mesh(
      new THREE.RingGeometry(BALL.RADIUS * 1.65, BALL.RADIUS * 2.05, 32),
      new THREE.MeshBasicMaterial({
        color: 0x3ef08a,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.controlRing.rotation.x = -Math.PI / 2;
    this.controlRing.position.y = 0.022;
    this.group.add(this.controlRing);

    this.syncVisuals(0, false, false);
  }

  reset(x: number, z: number): void {
    this.pos.set(x, BALL.RADIUS, z);
    this.vel.set(0, 0, 0);
    this.spin.set(0, 0, 0);
    this.kickCooldown = 0;
    this.dribbleTouchTimer = 0;
    this.dribbleFootSide = 1;
    this.lastKickWasShot = false;
    this.lastKickSpeed = 0;
    this.lastKickOrigin.set(x, BALL.RADIUS, z);
    this.mesh.quaternion.identity();
    this.prevVisualPos.set(x, BALL.RADIUS, z);
    this.hasPrevVisualPos = true;
    for (const t of this.trailMeshes) {
      t.life = 0;
      t.mesh.visible = false;
    }
    this.syncVisuals(0, false, false);
  }

  kick(
    dirX: number,
    dirZ: number,
    horizontalSpeed: number,
    liftVelY: number,
    origin: THREE.Vector3,
    isShot: boolean,
    elapsed: number,
    curveSpin = 0
  ): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;

    this.vel.set(nx * horizontalSpeed, liftVelY, nz * horizontalSpeed);
    // Natural topspin/backspin + optional side curve
    this.spin.set(nz * 6.5, curveSpin, -nx * 6.5);
    this.kickCooldown = 0.24;
    this.lastKickOrigin.copy(origin);
    this.lastKickSpeed = Math.hypot(horizontalSpeed, liftVelY);
    this.lastKickTime = elapsed;
    this.lastKickWasShot = isShot;
  }

  syncVisuals(dt: number, elapsedCanKick: boolean, isCharging: boolean): void {
    this.mesh.position.copy(this.pos);

    // Roll ball realistically from ACTUAL displacement (works in live play, dribble, AND slow-mo replay!)
    if (!this.hasPrevVisualPos) {
      this.prevVisualPos.copy(this.pos);
      this.hasPrevVisualPos = true;
    }
    const mdx = this.pos.x - this.prevVisualPos.x;
    const mdz = this.pos.z - this.prevVisualPos.z;
    const moveXZ = Math.hypot(mdx, mdz);
    if (moveXZ > 0.0015 && moveXZ < 2.5) {
      this.tmpAxis.set(mdz, 0, -mdx).normalize();
      const angle = moveXZ / BALL.RADIUS;
      this.tmpQuat.setFromAxisAngle(this.tmpAxis, angle);
      this.mesh.quaternion.premultiply(this.tmpQuat);
    } else if (dt > 0) {
      const hSpeed = Math.hypot(this.vel.x, this.vel.z);
      if (hSpeed > 0.05) {
        this.tmpAxis.set(this.vel.z, 0, -this.vel.x).normalize();
        this.tmpQuat.setFromAxisAngle(this.tmpAxis, (hSpeed * dt) / BALL.RADIUS);
        this.mesh.quaternion.premultiply(this.tmpQuat);
      }
    }
    // Apply full 3D Magnus / topspin / backspin rotation while airborne
    if (dt > 0 && Math.abs(this.spin.y) > 0.1) {
      this.tmpQuat.setFromAxisAngle(this.up, this.spin.y * dt);
      this.mesh.quaternion.premultiply(this.tmpQuat);
    }
    if (dt > 0 && this.pos.y > BALL.RADIUS + 0.06) {
      const airSpin = Math.hypot(this.spin.x, this.spin.z);
      if (airSpin > 0.25) {
        this.tmpAxis.set(this.spin.x, 0, this.spin.z).normalize();
        this.tmpQuat.setFromAxisAngle(this.tmpAxis, airSpin * dt * 0.65);
        this.mesh.quaternion.premultiply(this.tmpQuat);
      }
    }
    this.prevVisualPos.copy(this.pos);

    // Spawn luminous trail dots on high-speed shots & curved finesse shots!
    if (dt > 0) {
      const speed = this.vel.length();
      const isCurved = Math.abs(this.spin.y) > 2.2;
      if (speed > 13.5 || (isCurved && speed > 7.5)) {
        this.trailAccum += dt;
        if (this.trailAccum >= 0.022) {
          this.trailAccum = 0;
          const slot = this.trailMeshes.find((t) => t.life <= 0);
          if (slot) {
            slot.life = 0.42;
            slot.mesh.visible = true;
            slot.mesh.position.copy(this.pos);
            slot.mesh.scale.setScalar(isCurved ? 1.15 : 0.78);
            const mat = slot.mesh.material as THREE.MeshBasicMaterial;
            mat.color.setHex(isCurved ? 0xffd147 : 0xffffff);
            mat.opacity = isCurved ? 0.52 : 0.28;
          }
        }
      }
      for (const t of this.trailMeshes) {
        if (t.life > 0) {
          t.life = Math.max(0, t.life - dt);
          const ratio = t.life / 0.42;
          t.mesh.scale.setScalar(0.3 + ratio * 0.85);
          (t.mesh.material as THREE.MeshBasicMaterial).opacity = ratio * 0.46;
          if (t.life === 0) t.mesh.visible = false;
        }
      }
    }

    // Contact shadow tracks XZ and fades/widens slightly with height
    const height = Math.max(0, this.pos.y - BALL.RADIUS);
    this.shadowDisc.position.set(this.pos.x, 0.018, this.pos.z);
    const s = 1 + height * 0.22;
    this.shadowDisc.scale.setScalar(s);
    (this.shadowDisc.material as THREE.MeshBasicMaterial).opacity = Math.max(
      0.08,
      0.34 - height * 0.07
    );

    // Ground ring indicates kickable range clearly in first-person
    this.controlRing.position.set(this.pos.x, 0.022, this.pos.z);
    const ringMat = this.controlRing.material as THREE.MeshBasicMaterial;
    if (elapsedCanKick) {
      ringMat.color.setHex(isCharging ? 0xffd147 : 0x3ef08a);
      ringMat.opacity = isCharging ? 0.72 : 0.42;
      this.controlRing.scale.setScalar(isCharging ? 1.18 : 1.0);
    } else {
      ringMat.opacity = 0;
    }
  }
}
