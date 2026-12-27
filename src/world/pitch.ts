import * as THREE from 'three';
import { COLORS, PITCH } from '../core/constants';
import {
  createBoardTexture,
  createGrassTexture,
  createIncursionEarthTexture,
  createRunningTrackTexture,
  createSkyTextureForPreset,
  type SkyPreset,
} from './textures';

/**
 * Builds the 3D sunlit football academy training ground:
 * mowed turf, regulation chalk lines, corner flags, perimeter boards,
 * catch netting behind the goal, floodlights, trees, and bleachers.
 */
export class PitchEnvironment {
  readonly group = new THREE.Group();
  private readonly flags: THREE.Mesh[] = [];
  private skyMat!: THREE.MeshBasicMaterial;
  private sunDisc!: THREE.Mesh;
  private incursionPlanetGroup = new THREE.Group();
  private incursionPlanetMesh!: THREE.Mesh;
  private currentSkyPreset: SkyPreset = 'day';

  constructor() {
    this.buildSky();
    this.buildTurfAndSurround();
    this.buildPitchLines();
    this.buildCornerFlags();
    this.buildPerimeterBoards();
    this.buildBackNetFence();
    this.buildFloodlights();
    this.buildBleachers();
    this.buildTrees();
  }

  private buildSky(): void {
    const skyGeo = new THREE.SphereGeometry(210, 32, 20);
    this.skyMat = new THREE.MeshBasicMaterial({
      map: createSkyTextureForPreset('day'),
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    const sky = new THREE.Mesh(skyGeo, this.skyMat);
    this.group.add(sky);

    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(7.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff5d8, fog: false })
    );
    this.sunDisc.position.set(110, 128, 75);
    this.sunDisc.lookAt(0, 0, 0);
    this.group.add(this.sunDisc);

    // Settings-only Incursion alternate Earth looming semi-transparently behind the goal
    const earthTex = createIncursionEarthTexture();
    this.incursionPlanetMesh = new THREE.Mesh(
      new THREE.SphereGeometry(34, 34, 24),
      new THREE.MeshBasicMaterial({
        map: earthTex,
        transparent: true,
        opacity: 0.46,
        fog: false,
        depthWrite: false,
      })
    );
    this.incursionPlanetGroup.add(this.incursionPlanetMesh);

    const earthHalo = new THREE.Mesh(
      new THREE.SphereGeometry(38.5, 30, 22),
      new THREE.MeshBasicMaterial({
        color: 0x9bb7d9,
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        fog: false,
        depthWrite: false,
      })
    );
    this.incursionPlanetGroup.add(earthHalo);

    const riftRing = new THREE.Mesh(
      new THREE.TorusGeometry(44, 0.7, 8, 64),
      new THREE.MeshBasicMaterial({
        color: 0xd98066,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        fog: false,
        depthWrite: false,
      })
    );
    riftRing.rotation.x = 0.42;
    riftRing.rotation.y = 0.28;
    this.incursionPlanetGroup.add(riftRing);

    this.incursionPlanetGroup.position.set(-20, 58, -142);
    this.incursionPlanetGroup.visible = false;
    this.group.add(this.incursionPlanetGroup);
  }

  setSkyPreset(preset: SkyPreset): void {
    if (this.currentSkyPreset === preset) return;
    this.currentSkyPreset = preset;
    if (this.skyMat.map) this.skyMat.map.dispose();
    this.skyMat.map = createSkyTextureForPreset(preset);
    this.skyMat.needsUpdate = true;

    const sunMat = this.sunDisc.material as THREE.MeshBasicMaterial;
    if (preset === 'day') {
      this.sunDisc.visible = true;
      sunMat.color.setHex(0xfff5d8);
      this.sunDisc.position.set(110, 128, 75);
      this.incursionPlanetGroup.visible = false;
    } else if (preset === 'sunset') {
      this.sunDisc.visible = true;
      sunMat.color.setHex(0xff8e42);
      this.sunDisc.position.set(50, 22, -162);
      this.incursionPlanetGroup.visible = false;
    } else if (preset === 'night') {
      this.sunDisc.visible = true;
      sunMat.color.setHex(0xe8eefc);
      this.sunDisc.position.set(-64, 96, -132);
      this.incursionPlanetGroup.visible = false;
    } else {
      this.sunDisc.visible = false;
      this.incursionPlanetGroup.visible = true;
    }
    this.sunDisc.lookAt(0, 0, 0);
  }

  private buildTurfAndSurround(): void {
    // Distant ground skirt
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 340),
      new THREE.MeshStandardMaterial({ color: 0x3b6935, roughness: 0.98 })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.04;
    outerGround.receiveShadow = true;
    this.group.add(outerGround);

    // Asphalt/synthetic dark surround apron around pitch
    const totalW = PITCH.WIDTH + PITCH.APRON_MARGIN * 2;
    const totalL = PITCH.MAX_Z - PITCH.MIN_Z + PITCH.APRON_MARGIN * 2;
    const centerZ = (PITCH.MIN_Z + PITCH.MAX_Z) / 2;

    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(totalW, totalL),
      new THREE.MeshStandardMaterial({
        map: createRunningTrackTexture(),
        roughness: 0.92,
      })
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(0, -0.015, centerZ);
    apron.receiveShadow = true;
    this.group.add(apron);

    // Playable mowed turf with slight grass margin outside touchlines
    const turfW = PITCH.WIDTH + 4;
    const turfL = PITCH.MAX_Z - PITCH.MIN_Z + 8;
    const grassTex = createGrassTexture();
    const turf = new THREE.Mesh(
      new THREE.PlaneGeometry(turfW, turfL),
      new THREE.MeshStandardMaterial({
        map: grassTex,
        roughness: 0.9,
        metalness: 0.0,
      })
    );
    turf.rotation.x = -Math.PI / 2;
    turf.position.set(0, 0, centerZ - 1);
    turf.receiveShadow = true;
    this.group.add(turf);
  }

  private addLine(x: number, z: number, w: number, l: number, mat: THREE.Material): void {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.012, z);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildPitchLines(): void {
    const lineMat = new THREE.MeshStandardMaterial({
      color: COLORS.CHALK,
      roughness: 0.95,
      metalness: 0,
    });
    const lw = 0.13; // realistic crisp chalk width
    const halfW = PITCH.WIDTH / 2;
    const minZ = PITCH.MIN_Z;
    const maxZ = PITCH.MAX_Z;
    const len = maxZ - minZ;
    const midZ = (minZ + maxZ) / 2;

    // Outer boundary rectangle
    this.addLine(0, minZ, PITCH.WIDTH + lw, lw, lineMat); // Goal line
    this.addLine(0, maxZ, PITCH.WIDTH + lw, lw, lineMat); // Back line
    this.addLine(-halfW, midZ, lw, len, lineMat);         // Left touchline
    this.addLine(halfW, midZ, lw, len, lineMat);          // Right touchline

    // Penalty box (40.32 x 16.5m)
    const pbHalfW = Math.min(PITCH.PENALTY_BOX_WIDTH / 2, halfW - 0.5);
    const pbDepth = PITCH.PENALTY_BOX_DEPTH;
    const pbFrontZ = minZ + pbDepth;
    this.addLine(0, pbFrontZ, pbHalfW * 2 + lw, lw, lineMat);
    this.addLine(-pbHalfW, minZ + pbDepth / 2, lw, pbDepth, lineMat);
    this.addLine(pbHalfW, minZ + pbDepth / 2, lw, pbDepth, lineMat);

    // 6-yard goal area (18.32 x 5.5m)
    const gaHalfW = PITCH.GOAL_AREA_WIDTH / 2;
    const gaDepth = PITCH.GOAL_AREA_DEPTH;
    this.addLine(0, minZ + gaDepth, gaHalfW * 2 + lw, lw, lineMat);
    this.addLine(-gaHalfW, minZ + gaDepth / 2, lw, gaDepth, lineMat);
    this.addLine(gaHalfW, minZ + gaDepth / 2, lw, gaDepth, lineMat);

    // Penalty spot
    const spotZ = minZ + PITCH.PENALTY_SPOT_DIST;
    const spot = new THREE.Mesh(new THREE.CircleGeometry(0.18, 20), lineMat);
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(0, 0.014, spotZ);
    this.group.add(spot);

    // Penalty arc (the portion outside the penalty box, bulging toward +Z after rotation.x = -PI/2)
    const arcRadius = PITCH.PENALTY_ARC_RADIUS;
    const dy = pbFrontZ - spotZ; // 5.5m
    const halfAngle = Math.acos(Math.max(-1, Math.min(1, dy / arcRadius)));
    const arcGeo = new THREE.RingGeometry(arcRadius - lw / 2, arcRadius + lw / 2, 48, 1, -Math.PI / 2 - halfAngle, halfAngle * 2);
    const arc = new THREE.Mesh(arcGeo, lineMat);
    arc.rotation.x = -Math.PI / 2;
    arc.position.set(0, 0.012, spotZ);
    this.group.add(arc);

    // Center line & half center circle at the training start end
    const centerLineZ = 22;
    this.addLine(0, centerLineZ, PITCH.WIDTH, lw, lineMat);
    const cCircle = new THREE.Mesh(new THREE.RingGeometry(7.0 - lw / 2, 7.0 + lw / 2, 56), lineMat);
    cCircle.rotation.x = -Math.PI / 2;
    cCircle.position.set(0, 0.012, centerLineZ);
    this.group.add(cCircle);
    const cSpot = new THREE.Mesh(new THREE.CircleGeometry(0.18, 20), lineMat);
    cSpot.rotation.x = -Math.PI / 2;
    cSpot.position.set(0, 0.014, centerLineZ);
    this.group.add(cSpot);
  }

  private buildCornerFlags(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.4 });
    const flagMat = new THREE.MeshStandardMaterial({
      color: 0xff4a1c,
      roughness: 0.7,
      side: THREE.DoubleSide,
    });
    const halfW = PITCH.WIDTH / 2;
    const corners = [
      [-halfW, PITCH.MIN_Z],
      [halfW, PITCH.MIN_Z],
      [-halfW, PITCH.MAX_Z],
      [halfW, PITCH.MAX_Z],
    ];

    for (const [x, z] of corners) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 8), poleMat);
      pole.position.set(x, 0.75, z);
      pole.castShadow = true;
      this.group.add(pole);

      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.28), flagMat);
      flag.position.set(x + 0.21, 1.32, z);
      this.group.add(flag);
      this.flags.push(flag);
    }
  }

  private buildPerimeterBoards(): void {
    const labels = [
      { text: 'ACADEMY TRAINING', bg: '#153a28', accent: '#f7c623' },
      { text: 'FIRST TOUCH LAB', bg: '#18242e', accent: '#ff5a1f' },
      { text: 'STRIKER MODE', bg: '#153a28', accent: '#ffffff' },
      { text: 'PITCH 01 · SEOUL', bg: '#1d2730', accent: '#28c76f' },
    ];
    const textures = labels.map((l) => createBoardTexture(l.text, l.bg, l.accent));
    const boardH = 0.92;
    const boardD = 0.16;
    const backZ = PITCH.MIN_Z - 5.2;
    const sideX = PITCH.WIDTH / 2 + 3.4;

    const placeRow = (
      count: number,
      widthEach: number,
      xFn: (i: number) => number,
      zFn: (i: number) => number,
      rotY: number
    ) => {
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshStandardMaterial({
          map: textures[i % textures.length],
          roughness: 0.65,
        });
        const board = new THREE.Mesh(new THREE.BoxGeometry(widthEach - 0.08, boardH, boardD), mat);
        board.position.set(xFn(i), boardH / 2, zFn(i));
        board.rotation.y = rotY;
        board.castShadow = true;
        board.receiveShadow = true;
        this.group.add(board);
      }
    };

    // Behind goal
    const backCount = 9;
    const backW = (sideX * 2) / backCount;
    placeRow(backCount, backW, (i) => -sideX + backW * (i + 0.5), () => backZ, 0);

    // Sides
    const sideLen = PITCH.MAX_Z - backZ + 4;
    const sideCount = 10;
    const sideW = sideLen / sideCount;
    placeRow(sideCount, sideW, () => -sideX, (i) => backZ + sideW * (i + 0.5), Math.PI / 2);
    placeRow(sideCount, sideW, () => sideX, (i) => backZ + sideW * (i + 0.5), -Math.PI / 2);
  }

  private buildBackNetFence(): void {
    // Tall ball-stop fence behind the goal for authentic training ground silhouette
    const fenceZ = PITCH.MIN_Z - 6.0;
    const fenceH = 5.4;
    const postMat = new THREE.MeshStandardMaterial({ color: 0x263238, roughness: 0.6, metalness: 0.4 });
    const meshMat = new THREE.MeshBasicMaterial({
      color: 0x1e282d,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      wireframe: false,
    });

    const netSpan = 36;
    const netPlane = new THREE.Mesh(new THREE.PlaneGeometry(netSpan, fenceH), meshMat);
    netPlane.position.set(0, fenceH / 2, fenceZ);
    this.group.add(netPlane);

    for (let x = -netSpan / 2; x <= netSpan / 2; x += 6) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, fenceH + 0.2, 8), postMat);
      post.position.set(x, fenceH / 2, fenceZ);
      post.castShadow = true;
      this.group.add(post);
    }
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, netSpan, 8), postMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.set(0, fenceH, fenceZ);
    this.group.add(topBar);
  }

  private buildFloodlights(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b444d, roughness: 0.5, metalness: 0.5 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e6,
      emissive: 0xffe4aa,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });

    const positions: Array<[number, number]> = [
      [-PITCH.WIDTH / 2 - 5.2, PITCH.MIN_Z - 6.8],
      [PITCH.WIDTH / 2 + 5.2, PITCH.MIN_Z - 6.8],
      [-PITCH.WIDTH / 2 - 5.2, PITCH.MAX_Z + 5],
      [PITCH.WIDTH / 2 + 5.2, PITCH.MAX_Z + 5],
    ];

    for (const [x, z] of positions) {
      const grp = new THREE.Group();
      grp.position.set(x, 0, z);
      grp.lookAt(0, 0, 0);

      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 18, 10), poleMat);
      mast.position.y = 9;
      mast.castShadow = true;
      grp.add(mast);

      const head = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.25, 0.45), poleMat);
      head.position.set(0, 18.1, 0.2);
      head.rotation.x = 0.28;
      grp.add(head);

      const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.9), lampMat);
      glow.position.set(0, 18.02, 0.45);
      glow.rotation.x = 0.28;
      grp.add(glow);

      this.group.add(grp);
    }
  }

  private buildBleachers(): void {
    // Low academy covered spectator stand on the left & right flanks
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0xbac1c4, roughness: 0.9 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x194c33, roughness: 0.7 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x26323a, roughness: 0.5, metalness: 0.3 });

    const buildStand = (side: -1 | 1) => {
      const stand = new THREE.Group();
      stand.position.set(side * (PITCH.WIDTH / 2 + 9.2), 0, -4);
      stand.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;

      for (let tier = 0; tier < 4; tier++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(28, 0.55, 1.15), concreteMat);
        step.position.set(0, 0.275 + tier * 0.55, -tier * 1.0);
        step.receiveShadow = true;
        step.castShadow = true;
        stand.add(step);

        const bench = new THREE.Mesh(new THREE.BoxGeometry(27.2, 0.14, 0.52), seatMat);
        bench.position.set(0, 0.62 + tier * 0.55, -tier * 1.0 + 0.12);
        stand.add(bench);
      }

      const roof = new THREE.Mesh(new THREE.BoxGeometry(29.5, 0.28, 6.2), roofMat);
      roof.position.set(0, 5.2, -1.8);
      roof.rotation.x = 0.12;
      roof.castShadow = true;
      stand.add(roof);

      for (const px of [-13.5, 0, 13.5]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 5.1, 8), roofMat);
        pillar.position.set(px, 2.55, -4.1);
        stand.add(pillar);
      }

      this.group.add(stand);
    };

    buildStand(-1);
    buildStand(1);
  }

  private buildTrees(): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.95 });
    const leafMats = [
      new THREE.MeshStandardMaterial({ color: 0x2f6b2e, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: 0x3b7d32, roughness: 0.9 }),
      new THREE.MeshStandardMaterial({ color: 0x4f8a36, roughness: 0.9 }),
    ];

    const positions: Array<[number, number, number]> = [
      [-26, -37, 1.2], [-18, -40, 1.4], [-9, -39, 1.0], [10, -40, 1.35],
      [20, -39, 1.15], [29, -37, 1.3], [-36, -24, 1.25], [36, -22, 1.2],
      [-37, 26, 1.3], [37, 28, 1.1], [-22, 44, 1.4], [0, 46, 1.3], [22, 44, 1.25],
    ];

    positions.forEach(([x, z, scale], idx) => {
      const tree = new THREE.Group();
      tree.position.set(x, 0, z);
      tree.scale.setScalar(scale);

      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 3.2, 8), trunkMat);
      trunk.position.y = 1.6;
      trunk.castShadow = true;
      tree.add(trunk);

      const crown = new THREE.Mesh(
        new THREE.DodecahedronGeometry(2.4, 1),
        leafMats[idx % leafMats.length]
      );
      crown.position.set(0, 4.4, 0);
      crown.castShadow = true;
      tree.add(crown);

      const crown2 = new THREE.Mesh(
        new THREE.DodecahedronGeometry(1.6, 1),
        leafMats[(idx + 1) % leafMats.length]
      );
      crown2.position.set(1.1, 3.9, 0.6);
      tree.add(crown2);

      this.group.add(tree);
    });
  }

  update(elapsed: number): void {
    // Gentle breeze ripple on corner flags
    for (let i = 0; i < this.flags.length; i++) {
      this.flags[i].rotation.y = Math.sin(elapsed * 3.1 + i * 1.4) * 0.22;
    }
    if (this.incursionPlanetGroup.visible) {
      this.incursionPlanetMesh.rotation.y = elapsed * 0.03;
    }
  }
}
