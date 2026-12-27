import * as THREE from 'three';
import { COLORS, CONE } from '../core/constants';
import type { ConePlacement } from '../core/types';

export interface ConeEntity {
  config: ConePlacement;
  index: number;
  root: THREE.Group;
  model: THREE.Group;
  ring: THREE.Mesh;
  sideArrow: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  knocked: boolean;
  passed: boolean;
  tiltAngle: number;
  tiltSpeed: number;
  tiltAxis: THREE.Vector3;
}

/**
 * Manages training cones with knock-over physics, active next-cone beacon ring,
 * floating directional chevron, and slalom side cue arrow on the turf.
 */
export class ConeCourse {
  readonly group = new THREE.Group();
  cones: ConeEntity[] = [];
  private readonly beacon: THREE.Mesh;
  private readonly baseGeo: THREE.BoxGeometry;
  private readonly bodyGeo: THREE.CylinderGeometry;
  private readonly stripeGeo: THREE.CylinderGeometry;
  private readonly baseMat: THREE.MeshStandardMaterial;
  private readonly stripeMat: THREE.MeshStandardMaterial;

  constructor() {
    this.baseGeo = new THREE.BoxGeometry(CONE.BASE_HALF * 2, 0.04, CONE.BASE_HALF * 2);
    this.bodyGeo = new THREE.CylinderGeometry(
      CONE.TOP_RADIUS,
      CONE.BOTTOM_RADIUS,
      CONE.HEIGHT,
      18
    );
    this.stripeGeo = new THREE.CylinderGeometry(
      CONE.TOP_RADIUS + (CONE.BOTTOM_RADIUS - CONE.TOP_RADIUS) * 0.34,
      CONE.TOP_RADIUS + (CONE.BOTTOM_RADIUS - CONE.TOP_RADIUS) * 0.56,
      CONE.HEIGHT * 0.22,
      18
    );
    this.baseMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.9 });
    this.stripeMat = new THREE.MeshStandardMaterial({
      color: 0xf7f9f7,
      roughness: 0.35,
      emissive: 0xffffff,
      emissiveIntensity: 0.08,
    });

    // Floating downward pyramid beacon above active cone
    this.beacon = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.32, 4),
      new THREE.MeshStandardMaterial({
        color: 0xffe042,
        emissive: 0xffb300,
        emissiveIntensity: 0.75,
        roughness: 0.25,
      })
    );
    this.beacon.rotation.x = Math.PI; // point down
    this.beacon.visible = false;
    this.group.add(this.beacon);
  }

  load(placements: ConePlacement[]): void {
    // Clear existing cone groups
    for (const c of this.cones) {
      this.group.remove(c.root);
    }
    this.cones = [];

    placements.forEach((cfg, index) => {
      const root = new THREE.Group();
      root.position.set(cfg.x, 0, cfg.z);

      const model = new THREE.Group();
      const colorHex =
        cfg.color === 'yellow'
          ? COLORS.CONE_YELLOW
          : cfg.color === 'blue'
            ? COLORS.CONE_BLUE
            : COLORS.CONE_ORANGE;
      const bodyMat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.36,
        metalness: 0.05,
      });

      const base = new THREE.Mesh(this.baseGeo, this.baseMat);
      base.position.y = 0.02;
      base.castShadow = true;
      base.receiveShadow = true;
      model.add(base);

      const body = new THREE.Mesh(this.bodyGeo, bodyMat);
      body.position.y = 0.04 + CONE.HEIGHT / 2;
      body.castShadow = true;
      body.receiveShadow = true;
      model.add(body);

      const stripe = new THREE.Mesh(this.stripeGeo, this.stripeMat);
      stripe.position.y = 0.04 + CONE.HEIGHT * 0.56;
      model.add(stripe);

      root.add(model);

      // Ground halo ring indicating state (next = gold pulse, passed = green, knocked = red)
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.32, 0.44, 28),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.022;
      root.add(ring);

      // Ground chevron showing preferred slalom side ('left' or 'right')
      const arrowShape = new THREE.Shape();
      arrowShape.moveTo(0, 0.32);
      arrowShape.lineTo(0.24, 0.04);
      arrowShape.lineTo(0.11, 0.04);
      arrowShape.lineTo(0.11, -0.22);
      arrowShape.lineTo(-0.11, -0.22);
      arrowShape.lineTo(-0.11, 0.04);
      arrowShape.lineTo(-0.24, 0.04);
      arrowShape.closePath();

      const sideArrow = new THREE.Mesh(
        new THREE.ShapeGeometry(arrowShape),
        new THREE.MeshBasicMaterial({
          color: 0xffe042,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      sideArrow.rotation.x = -Math.PI / 2;
      if (cfg.passSide === 'right') {
        sideArrow.position.set(1.0, 0.025, 0);
      } else if (cfg.passSide === 'left') {
        sideArrow.position.set(-1.0, 0.025, 0);
      } else {
        sideArrow.position.set(0, 0.025, -0.9);
      }
      root.add(sideArrow);

      this.group.add(root);

      this.cones.push({
        config: cfg,
        index,
        root,
        model,
        ring,
        sideArrow,
        pos: new THREE.Vector3(cfg.x, 0, cfg.z),
        vel: new THREE.Vector3(),
        knocked: false,
        passed: false,
        tiltAngle: 0,
        tiltSpeed: 0,
        tiltAxis: new THREE.Vector3(1, 0, 0),
      });
    });
  }

  resetStates(): void {
    for (const c of this.cones) {
      c.pos.set(c.config.x, 0, c.config.z);
      c.root.position.copy(c.pos);
      c.vel.set(0, 0, 0);
      c.knocked = false;
      c.passed = false;
      c.tiltAngle = 0;
      c.tiltSpeed = 0;
      c.model.quaternion.identity();
      c.model.position.set(0, 0, 0);
    }
  }

  knockCone(cone: ConeEntity, dirX: number, dirZ: number, speed: number): boolean {
    const firstKnock = !cone.knocked;
    cone.knocked = true;
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;
    const impulse = Math.min(6.2, Math.max(1.8, speed * 0.48));
    cone.vel.x += nx * impulse;
    cone.vel.z += nz * impulse;
    // Tipping axis perpendicular to push direction on XZ plane
    cone.tiltAxis.set(nz, 0, -nx).normalize();
    cone.tiltSpeed = Math.max(cone.tiltSpeed, 5.2);
    return firstKnock;
  }

  update(dt: number, elapsed: number, nextGateIndex: number): void {
    let beaconShown = false;

    for (const c of this.cones) {
      // Slide physics for knocked cones
      if (c.vel.lengthSq() > 0.0005) {
        c.pos.x += c.vel.x * dt;
        c.pos.z += c.vel.z * dt;
        c.vel.multiplyScalar(Math.max(0, 1 - dt * 5.2));
        c.root.position.copy(c.pos);
      }

      // Tipping animation down to lying on its side (~76 deg) without clipping the turf
      if (c.knocked && c.tiltAngle < 1.34) {
        c.tiltAngle = Math.min(1.34, c.tiltAngle + c.tiltSpeed * dt);
        c.model.quaternion.setFromAxisAngle(c.tiltAxis, c.tiltAngle);
        c.model.position.y = Math.sin(c.tiltAngle) * CONE.BASE_HALF + 0.008;
      }

      // Visual state rings & arrows
      const ringMat = c.ring.material as THREE.MeshBasicMaterial;
      const arrowMat = c.sideArrow.material as THREE.MeshBasicMaterial;
      const isNext = c.config.isGate && c.index === nextGateIndex && !c.passed;

      if (c.knocked) {
        ringMat.color.setHex(0xff4757);
        ringMat.opacity = 0.52;
        c.ring.scale.setScalar(1.0);
        arrowMat.opacity = 0;
      } else if (c.passed) {
        ringMat.color.setHex(0x2ed573);
        ringMat.opacity = 0.55;
        c.ring.scale.setScalar(1.0);
        arrowMat.opacity = 0;
      } else if (isNext) {
        const pulse = 0.55 + Math.sin(elapsed * 6) * 0.25;
        ringMat.color.setHex(0xffe042);
        ringMat.opacity = pulse;
        const s = 1.0 + Math.sin(elapsed * 6) * 0.18;
        c.ring.scale.setScalar(s);
        arrowMat.opacity = 0.48 + Math.sin(elapsed * 6) * 0.25;

        this.beacon.visible = true;
        this.beacon.position.set(
          c.pos.x,
          1.12 + Math.sin(elapsed * 4.5) * 0.12,
          c.pos.z
        );
        this.beacon.rotation.y = elapsed * 2.2;
        beaconShown = true;
      } else {
        ringMat.opacity = 0;
        arrowMat.opacity = 0;
      }
    }

    if (!beaconShown) {
      this.beacon.visible = false;
    }
  }
}
