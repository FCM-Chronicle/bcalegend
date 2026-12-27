import * as THREE from 'three';
import { COLORS, GOAL } from '../core/constants';
import type { GoalTargetZone } from '../core/types';
import { createNetTexture } from './textures';

interface NetRipple {
  x: number;
  y: number;
  z: number;
  amp: number;
  age: number;
}

interface TargetVisual {
  zone: GoalTargetZone;
  group: THREE.Group;
  ring: THREE.Mesh;
  hitFlash: number;
}

/**
 * Regulation 3D soccer goal (7.32m x 2.44m x 2.25m) with:
 * - Aluminum posts, crossbar, ground bar, rear support stanchions
 * - Dynamic vertex-rippling net mesh when hit by the ball
 * - Optional bonus corner target rings for training drills
 */
export class SoccerGoal {
  readonly group = new THREE.Group();
  private readonly netPlanes: Array<{
    mesh: THREE.Mesh;
    basePositions: Float32Array;
  }> = [];
  private readonly ripples: NetRipple[] = [];
  private targets: TargetVisual[] = [];
  private readonly targetGroup = new THREE.Group();

  constructor() {
    this.buildFrame();
    this.buildNets();
    this.group.add(this.targetGroup);
  }

  private buildFrame(): void {
    const postMat = new THREE.MeshStandardMaterial({
      color: COLORS.GOAL_POST,
      roughness: 0.28,
      metalness: 0.45,
    });
    const r = GOAL.POST_RADIUS;
    const hw = GOAL.HALF_WIDTH;
    const h = GOAL.HEIGHT;
    const lineZ = GOAL.LINE_Z;
    const backZ = GOAL.BACK_Z;

    // Left & right front goalposts
    const postGeo = new THREE.CylinderGeometry(r, r, h, 16);
    const leftPost = new THREE.Mesh(postGeo, postMat);
    leftPost.position.set(-hw, h / 2, lineZ);
    leftPost.castShadow = true;
    this.group.add(leftPost);

    const rightPost = new THREE.Mesh(postGeo, postMat);
    rightPost.position.set(hw, h / 2, lineZ);
    rightPost.castShadow = true;
    this.group.add(rightPost);

    // Crossbar
    const crossbar = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, GOAL.WIDTH + r * 2, 16),
      postMat
    );
    crossbar.rotation.z = Math.PI / 2;
    crossbar.position.set(0, h, lineZ);
    crossbar.castShadow = true;
    this.group.add(crossbar);

    // Corner joint spheres
    const capGeo = new THREE.SphereGeometry(r * 1.02, 12, 12);
    for (const sx of [-hw, hw]) {
      const cap = new THREE.Mesh(capGeo, postMat);
      cap.position.set(sx, h, lineZ);
      this.group.add(cap);
    }

    // Back stanchion support frame (slightly thinner dark steel)
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xcbd2d6,
      roughness: 0.42,
      metalness: 0.55,
    });
    const sr = 0.036;

    // Rear vertical bars
    for (const sx of [-hw, hw]) {
      const rearPost = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, h, 10), steelMat);
      rearPost.position.set(sx, h / 2, backZ);
      this.group.add(rearPost);

      // Top side bar
      const topSide = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, GOAL.DEPTH, 10), steelMat);
      topSide.rotation.x = Math.PI / 2;
      topSide.position.set(sx, h, (lineZ + backZ) / 2);
      this.group.add(topSide);

      // Bottom side bar
      const botSide = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, GOAL.DEPTH, 10), steelMat);
      botSide.rotation.x = Math.PI / 2;
      botSide.position.set(sx, sr, (lineZ + backZ) / 2);
      this.group.add(botSide);
    }

    // Rear top & bottom bars
    const rearTop = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, GOAL.WIDTH, 10), steelMat);
    rearTop.rotation.z = Math.PI / 2;
    rearTop.position.set(0, h, backZ);
    this.group.add(rearTop);

    const rearBot = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, GOAL.WIDTH, 10), steelMat);
    rearBot.rotation.z = Math.PI / 2;
    rearBot.position.set(0, sr, backZ);
    this.group.add(rearBot);
  }

  private buildNetMesh(
    width: number,
    height: number,
    segW: number,
    segH: number,
    repeatX: number,
    repeatY: number
  ): THREE.Mesh {
    const tex = createNetTexture();
    tex.repeat.set(repeatX, repeatY);
    const geo = new THREE.PlaneGeometry(width, height, segW, segH);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.DoubleSide,
      opacity: 0.88,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    this.netPlanes.push({
      mesh,
      basePositions: new Float32Array(pos.array),
    });
    return mesh;
  }

  private buildNets(): void {
    const hw = GOAL.HALF_WIDTH;
    const h = GOAL.HEIGHT;
    const midZ = (GOAL.LINE_Z + GOAL.BACK_Z) / 2;

    // Back net
    const back = this.buildNetMesh(GOAL.WIDTH, h, 24, 10, 26, 9);
    back.position.set(0, h / 2, GOAL.BACK_Z);
    this.group.add(back);

    // Left net
    const left = this.buildNetMesh(GOAL.DEPTH, h, 8, 10, 8, 9);
    left.rotation.y = Math.PI / 2;
    left.position.set(-hw, h / 2, midZ);
    this.group.add(left);

    // Right net
    const right = this.buildNetMesh(GOAL.DEPTH, h, 8, 10, 8, 9);
    right.rotation.y = -Math.PI / 2;
    right.position.set(hw, h / 2, midZ);
    this.group.add(right);

    // Top net
    const top = this.buildNetMesh(GOAL.WIDTH, GOAL.DEPTH, 24, 8, 26, 8);
    top.rotation.x = Math.PI / 2;
    top.position.set(0, h, midZ);
    this.group.add(top);
  }

  setTargets(zones: GoalTargetZone[]): void {
    while (this.targetGroup.children.length > 0) {
      this.targetGroup.remove(this.targetGroup.children[0]);
    }
    this.targets = [];

    for (const zone of zones) {
      const grp = new THREE.Group();
      grp.position.set(zone.x, zone.y, GOAL.LINE_Z - 0.05);

      const ringGeo = new THREE.RingGeometry(zone.radius * 0.72, zone.radius, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd147,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      grp.add(ring);

      const bullseye = new THREE.Mesh(
        new THREE.CircleGeometry(zone.radius * 0.72, 24),
        new THREE.MeshBasicMaterial({
          color: 0xff5a1f,
          transparent: true,
          opacity: 0.2,
          side: THREE.DoubleSide,
        })
      );
      grp.add(bullseye);

      const centerDot = new THREE.Mesh(
        new THREE.CircleGeometry(0.11, 16),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
        })
      );
      grp.add(centerDot);

      this.targetGroup.add(grp);
      this.targets.push({ zone, group: grp, ring, hitFlash: 0 });
    }
  }

  checkTargetHit(x: number, y: number): GoalTargetZone | null {
    for (const t of this.targets) {
      const dist = Math.hypot(x - t.zone.x, y - t.zone.y);
      if (dist <= t.zone.radius + 0.14) {
        t.hitFlash = 1.0;
        return t.zone;
      }
    }
    return null;
  }

  triggerRipple(worldX: number, worldY: number, worldZ: number, speed: number): void {
    this.ripples.push({
      x: worldX,
      y: worldY,
      z: worldZ,
      amp: Math.min(0.45, Math.max(0.08, speed * 0.018)),
      age: 0,
    });
    if (this.ripples.length > 6) {
      this.ripples.shift();
    }
  }

  update(dt: number, elapsed: number): void {
    // Advance and prune net ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      this.ripples[i].age += dt;
      if (this.ripples[i].age > 1.35) {
        this.ripples.splice(i, 1);
      }
    }

    // Deform net vertices from active ripples
    const tmp = new THREE.Vector3();
    for (const net of this.netPlanes) {
      const geo = net.mesh.geometry;
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      const base = net.basePositions;

      if (this.ripples.length === 0) {
        if (net.mesh.userData.rippleDirty) {
          arr.set(base);
          pos.needsUpdate = true;
          net.mesh.userData.rippleDirty = false;
        }
        continue;
      }
      net.mesh.userData.rippleDirty = true;

      net.mesh.updateMatrixWorld();
      for (let i = 0; i < arr.length; i += 3) {
        const bx = base[i];
        const by = base[i + 1];
        const bz = base[i + 2];
        tmp.set(bx, by, bz).applyMatrix4(net.mesh.matrixWorld);

        let dispZ = 0;
        for (const r of this.ripples) {
          const dist = Math.hypot(tmp.x - r.x, tmp.y - r.y, tmp.z - r.z);
          if (dist < 2.9) {
            const falloff = 1 - dist / 2.9;
            const decay = Math.exp(-r.age * 3.1);
            const wave = Math.sin(dist * 4.5 - r.age * 16.0);
            dispZ += -r.amp * falloff * decay * (0.45 + 0.55 * wave);
          }
        }
        arr[i] = bx;
        arr[i + 1] = by;
        arr[i + 2] = bz + dispZ;
      }
      pos.needsUpdate = true;
    }

    // Gentle pulse on corner target rings
    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      const pulse = 1 + Math.sin(elapsed * 3.4 + i) * 0.045;
      if (t.hitFlash > 0) {
        t.hitFlash = Math.max(0, t.hitFlash - dt * 1.8);
        const s = 1 + (1 - t.hitFlash) * 0.35;
        t.group.scale.setScalar(s);
        (t.ring.material as THREE.MeshBasicMaterial).color.setHex(0x32f58d);
      } else {
        t.group.scale.setScalar(pulse);
        (t.ring.material as THREE.MeshBasicMaterial).color.setHex(0xffd147);
      }
    }
  }
}
