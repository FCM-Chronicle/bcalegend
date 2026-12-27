import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COLORS, GOAL, MATCH_PITCH } from '../core/constants';
import type { StadiumTier } from '../data/realTeams';
import {
  createBoardTexture,
  createGrassTexture,
  createNetTexture,
  createRunningTrackTexture,
  createSkyTextureForPreset,
  createIncursionEarthTexture,
  type SkyPreset,
} from './textures';

/**
 * Full-size regulation FIFA stadium pitch (105m x 68m) with 3 visual league tiers:
 * - 'low'   : Humble open-air regional/early-career ground (1-tier stands, open corners, trees, short poles)
 * - 'mid'   : Enclosed 2-tier modern pro stadium (4-side bowl, blue/orange LED ribbons, cantilevered roofs)
 * - 'elite' : Allianz Arena-inspired 3-tier mega cathedral (sweeping oval roof + bright sky ring,
 *             radial underside ribs, dual LED ribbons, dense mosaic crowd, magenta pitch-side LEDs,
 *             hanging speaker ring & giant suspended video jumbotrons!)
 */
export class MatchStadium {
  readonly group = new THREE.Group();
  private readonly structureGroup = new THREE.Group();
  private readonly flags: THREE.Mesh[] = [];
  private readonly netFlashTimers = { north: 0, south: 0 };
  private readonly northBackNet: THREE.Mesh;
  private readonly southBackNet: THREE.Mesh;
  private readonly northGoalGroup: THREE.Group;
  private readonly southGoalGroup: THREE.Group;
  private skyMat!: THREE.MeshBasicMaterial;
  private sunDisc!: THREE.Mesh;
  private incursionPlanetGroup = new THREE.Group();
  private incursionPlanetMesh!: THREE.Mesh;
  private currentSkyPreset: SkyPreset = 'day';
  private apronMesh!: THREE.Mesh;
  private trackMat!: THREE.MeshStandardMaterial;
  private eliteApronMat!: THREE.MeshStandardMaterial;
  private turfMat!: THREE.MeshStandardMaterial;
  private homeLedMat = new THREE.MeshBasicMaterial({ color: 0x3d9dff });
  private awayLedMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
  private currentTier: StadiumTier = 'mid';

  constructor(initialTier: StadiumTier = 'low') {
    this.buildSky();
    this.buildTurfAndApron();
    this.buildPitchLines();
    this.buildCornerFlags();
    const { northBack, southBack, northGroup, southGroup } = this.buildGoals();
    this.northBackNet = northBack;
    this.southBackNet = southBack;
    this.northGoalGroup = northGroup;
    this.southGoalGroup = southGroup;
    this.group.add(this.structureGroup);
    this.setTier(initialTier, true);
  }

  getTier(): StadiumTier {
    return this.currentTier;
  }

  setTier(tier: StadiumTier, force = false): void {
    if (!force && this.currentTier === tier) return;
    this.currentTier = tier;

    // Clear previous stadium architecture & dispose geometries to avoid GPU leaks
    this.structureGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
    while (this.structureGroup.children.length > 0) {
      this.structureGroup.remove(this.structureGroup.children[0]);
    }

    // Swap apron: running track for low/mid, lush pro emerald surround for elite
    this.apronMesh.material = tier === 'elite' ? this.eliteApronMat : this.trackMat;

    if (tier === 'low') {
      this.buildLowPerimeterBoards();
      this.buildLowStands();
      this.buildLowFloodlights();
      this.buildDugouts(false);
    } else if (tier === 'mid') {
      this.buildMidPerimeterBoards();
      this.buildMidStands();
      this.buildMidFloodlights();
      this.buildDugouts(false);
    } else {
      this.buildElitePerimeterBoards();
      this.buildEliteMegaArena();
      this.buildDugouts(true);
    }

    // Merge static meshes sharing the same material to slash draw calls (~450 -> ~20)
    this.batchStructureGroup();
  }

  private batchStructureGroup(): void {
    this.structureGroup.updateMatrixWorld(true);
    const invGroup = new THREE.Matrix4().copy(this.structureGroup.matrixWorld).invert();
    const relMat = new THREE.Matrix4();

    const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[]; originals: THREE.Mesh[] }>();
    const allMeshes: THREE.Mesh[] = [];
    this.structureGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !Array.isArray(obj.material)) {
        allMeshes.push(obj);
      }
    });

    for (const mesh of allMeshes) {
      const src = mesh.geometry;
      const pos = src.getAttribute('position');
      if (!pos) continue;
      const hasNormal = Boolean(src.getAttribute('normal'));
      const hasUv = Boolean(src.getAttribute('uv'));
      const mat = mesh.material as THREE.Material;
      const key = `${mat.uuid}|${hasNormal ? 1 : 0}|${hasUv ? 1 : 0}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { mat, geos: [], originals: [] };
        buckets.set(key, bucket);
      }
      const g = src.index ? src.toNonIndexed() : src.clone();
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          g.deleteAttribute(attrName);
        }
      }
      relMat.multiplyMatrices(invGroup, mesh.matrixWorld);
      g.applyMatrix4(relMat);
      bucket.geos.push(g);
      bucket.originals.push(mesh);
    }

    // Clear original hierarchy and rebuild strictly as batched flat meshes
    while (this.structureGroup.children.length > 0) {
      this.structureGroup.remove(this.structureGroup.children[0]);
    }

    for (const bucket of buckets.values()) {
      if (bucket.geos.length === 1) {
        const single = new THREE.Mesh(bucket.geos[0], bucket.mat);
        single.matrixAutoUpdate = false;
        single.updateMatrix();
        this.structureGroup.add(single);
        bucket.originals[0].geometry.dispose();
        continue;
      }
      const merged = mergeGeometries(bucket.geos, false);
      for (const g of bucket.geos) g.dispose();
      if (merged) {
        const mesh = new THREE.Mesh(merged, bucket.mat);
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        this.structureGroup.add(mesh);
        for (const orig of bucket.originals) orig.geometry.dispose();
      } else {
        for (const orig of bucket.originals) {
          this.structureGroup.add(orig);
        }
      }
    }
  }

  private buildSky(): void {
    this.skyMat = new THREE.MeshBasicMaterial({
      map: createSkyTextureForPreset('day'),
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(240, 32, 20), this.skyMat);
    this.group.add(sky);

    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(8.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff5d8, fog: false })
    );
    this.sunDisc.position.set(120, 130, 80);
    this.sunDisc.lookAt(0, 0, 0);
    this.group.add(this.sunDisc);

    // Semi-transparent alternate Earth looming in the sky during Incursion mode
    const earthTex = createIncursionEarthTexture();
    this.incursionPlanetMesh = new THREE.Mesh(
      new THREE.SphereGeometry(38, 36, 28),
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
      new THREE.SphereGeometry(42.5, 32, 24),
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
      new THREE.TorusGeometry(49, 0.75, 8, 64),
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

    this.incursionPlanetGroup.position.set(-22, 66, -158);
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
      this.sunDisc.position.set(120, 130, 80);
      this.incursionPlanetGroup.visible = false;
    } else if (preset === 'sunset') {
      this.sunDisc.visible = true;
      sunMat.color.setHex(0xff8e42);
      this.sunDisc.position.set(60, 26, -180);
      this.incursionPlanetGroup.visible = false;
    } else if (preset === 'night') {
      this.sunDisc.visible = true;
      sunMat.color.setHex(0xe8eefc);
      this.sunDisc.position.set(-70, 108, -145);
      this.incursionPlanetGroup.visible = false;
    } else {
      // 'incursion'
      this.sunDisc.visible = false;
      this.incursionPlanetGroup.visible = true;
    }
    this.sunDisc.lookAt(0, 0, 0);
  }

  private buildTurfAndApron(): void {
    const outer = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshStandardMaterial({ color: 0x264823, roughness: 0.98 })
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.05;
    this.group.add(outer);

    const apronW = MATCH_PITCH.WIDTH + MATCH_PITCH.APRON_MARGIN * 2;
    const apronL = MATCH_PITCH.LENGTH + MATCH_PITCH.APRON_MARGIN * 2;
    this.trackMat = new THREE.MeshStandardMaterial({
      map: createRunningTrackTexture(),
      roughness: 0.92,
    });
    this.eliteApronMat = new THREE.MeshStandardMaterial({
      color: 0x1e4d26,
      roughness: 0.88,
    });
    this.apronMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(apronW + 10, apronL + 10),
      this.trackMat
    );
    this.apronMesh.rotation.x = -Math.PI / 2;
    this.apronMesh.position.y = -0.02;
    this.apronMesh.receiveShadow = true;
    this.group.add(this.apronMesh);

    const grassTex = createGrassTexture();
    grassTex.repeat.set(2, 3);
    this.turfMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.9 });
    const turf = new THREE.Mesh(
      new THREE.PlaneGeometry(MATCH_PITCH.WIDTH + 5, MATCH_PITCH.LENGTH + 6),
      this.turfMat
    );
    turf.rotation.x = -Math.PI / 2;
    turf.receiveShadow = true;
    this.group.add(turf);
  }

  private addLine(x: number, z: number, w: number, l: number, mat: THREE.Material): void {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.014, z);
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildPitchLines(): void {
    const mat = new THREE.MeshStandardMaterial({ color: COLORS.CHALK, roughness: 0.95 });
    const lw = 0.14;
    const hw = MATCH_PITCH.HALF_WIDTH;
    const hl = MATCH_PITCH.HALF_LENGTH;

    this.addLine(0, -hl, MATCH_PITCH.WIDTH + lw, lw, mat);
    this.addLine(0, hl, MATCH_PITCH.WIDTH + lw, lw, mat);
    this.addLine(-hw, 0, lw, MATCH_PITCH.LENGTH + lw, mat);
    this.addLine(hw, 0, lw, MATCH_PITCH.LENGTH + lw, mat);

    this.addLine(0, 0, MATCH_PITCH.WIDTH, lw, mat);
    const cCircle = new THREE.Mesh(
      new THREE.RingGeometry(
        MATCH_PITCH.CENTER_CIRCLE_RADIUS - lw / 2,
        MATCH_PITCH.CENTER_CIRCLE_RADIUS + lw / 2,
        64
      ),
      mat
    );
    cCircle.rotation.x = -Math.PI / 2;
    cCircle.position.set(0, 0.014, 0);
    this.group.add(cCircle);

    const cSpot = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), mat);
    cSpot.rotation.x = -Math.PI / 2;
    cSpot.position.set(0, 0.016, 0);
    this.group.add(cSpot);

    for (const end of [-1, 1] as const) {
      const goalZ = end * hl;
      const inward = -end;

      const pbHalfW = MATCH_PITCH.PENALTY_BOX_WIDTH / 2;
      const pbDepth = MATCH_PITCH.PENALTY_BOX_DEPTH;
      const pbFrontZ = goalZ + inward * pbDepth;
      this.addLine(0, pbFrontZ, MATCH_PITCH.PENALTY_BOX_WIDTH + lw, lw, mat);
      this.addLine(-pbHalfW, goalZ + inward * (pbDepth / 2), lw, pbDepth, mat);
      this.addLine(pbHalfW, goalZ + inward * (pbDepth / 2), lw, pbDepth, mat);

      const gaHalfW = MATCH_PITCH.GOAL_AREA_WIDTH / 2;
      const gaDepth = MATCH_PITCH.GOAL_AREA_DEPTH;
      this.addLine(0, goalZ + inward * gaDepth, MATCH_PITCH.GOAL_AREA_WIDTH + lw, lw, mat);
      this.addLine(-gaHalfW, goalZ + inward * (gaDepth / 2), lw, gaDepth, mat);
      this.addLine(gaHalfW, goalZ + inward * (gaDepth / 2), lw, gaDepth, mat);

      const spotZ = goalZ + inward * MATCH_PITCH.PENALTY_SPOT_DIST;
      const spot = new THREE.Mesh(new THREE.CircleGeometry(0.2, 18), mat);
      spot.rotation.x = -Math.PI / 2;
      spot.position.set(0, 0.016, spotZ);
      this.group.add(spot);

      const arcR = MATCH_PITCH.PENALTY_ARC_RADIUS;
      const halfA = Math.acos((pbDepth - MATCH_PITCH.PENALTY_SPOT_DIST) / arcR);
      // After rotation.x = -PI/2, local +Y (angle +PI/2) maps to world -Z (north) and local -Y (-PI/2) maps to world +Z (south).
      // So north goal (end=-1) bulges toward +Z (-PI/2) and south goal (end=+1) bulges toward -Z (+PI/2)!
      const startAngle = end === -1 ? -Math.PI / 2 - halfA : Math.PI / 2 - halfA;
      const arc = new THREE.Mesh(
        new THREE.RingGeometry(arcR - lw / 2, arcR + lw / 2, 42, 1, startAngle, halfA * 2),
        mat
      );
      arc.rotation.x = -Math.PI / 2;
      arc.position.set(0, 0.014, spotZ);
      this.group.add(arc);
    }
  }

  private buildCornerFlags(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.4 });
    const flagMat = new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      roughness: 0.7,
      side: THREE.DoubleSide,
    });
    const hw = MATCH_PITCH.HALF_WIDTH;
    const hl = MATCH_PITCH.HALF_LENGTH;
    for (const [x, z] of [
      [-hw, -hl],
      [hw, -hl],
      [-hw, hl],
      [hw, hl],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.55, 8), poleMat);
      pole.position.set(x, 0.775, z);
      this.group.add(pole);

      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.3), flagMat);
      flag.position.set(x + 0.22, 1.36, z);
      this.group.add(flag);
      this.flags.push(flag);
    }
  }

  private createGoalRig(zLine: number, faceDir: 1 | -1): { group: THREE.Group; backNet: THREE.Mesh } {
    const g = new THREE.Group();
    const postMat = new THREE.MeshStandardMaterial({
      color: COLORS.GOAL_POST,
      roughness: 0.28,
      metalness: 0.45,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xcbd2d6,
      roughness: 0.45,
      metalness: 0.55,
    });
    const hw = GOAL.HALF_WIDTH;
    const h = GOAL.HEIGHT;
    const r = GOAL.POST_RADIUS;
    const sr = 0.036;
    const backZ = zLine - faceDir * GOAL.DEPTH;
    const midZ = (zLine + backZ) / 2;

    const postGeo = new THREE.CylinderGeometry(r, r, h, 14);
    for (const sx of [-hw, hw]) {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(sx, h / 2, zLine);
      post.castShadow = true;
      g.add(post);

      const rear = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, h, 8), steelMat);
      rear.position.set(sx, h / 2, backZ);
      g.add(rear);

      const topSide = new THREE.Mesh(new THREE.CylinderGeometry(sr, sr, GOAL.DEPTH, 8), steelMat);
      topSide.rotation.x = Math.PI / 2;
      topSide.position.set(sx, h, midZ);
      g.add(topSide);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(r, r, GOAL.WIDTH + r * 2, 14), postMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, h, zLine);
    bar.castShadow = true;
    g.add(bar);

    const makeNet = (w: number, ht: number, rx: number, ry: number) => {
      const tex = createNetTexture();
      tex.repeat.set(rx, ry);
      return new THREE.Mesh(
        new THREE.PlaneGeometry(w, ht),
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.08,
          side: THREE.DoubleSide,
          opacity: 0.88,
          depthWrite: false,
        })
      );
    };

    const backNet = makeNet(GOAL.WIDTH, h, 26, 9);
    backNet.position.set(0, h / 2, backZ);
    g.add(backNet);

    const leftNet = makeNet(GOAL.DEPTH, h, 8, 9);
    leftNet.rotation.y = Math.PI / 2;
    leftNet.position.set(-hw, h / 2, midZ);
    g.add(leftNet);

    const rightNet = makeNet(GOAL.DEPTH, h, 8, 9);
    rightNet.rotation.y = -Math.PI / 2;
    rightNet.position.set(hw, h / 2, midZ);
    g.add(rightNet);

    const topNet = makeNet(GOAL.WIDTH, GOAL.DEPTH, 26, 8);
    topNet.rotation.x = Math.PI / 2;
    topNet.position.set(0, h, midZ);
    g.add(topNet);

    return { group: g, backNet };
  }

  private buildGoals(): { northBack: THREE.Mesh; southBack: THREE.Mesh; northGroup: THREE.Group; southGroup: THREE.Group } {
    const north = this.createGoalRig(MATCH_PITCH.MIN_Z, 1);
    const south = this.createGoalRig(MATCH_PITCH.MAX_Z, -1);
    this.group.add(north.group, south.group);
    return { northBack: north.backNet, southBack: south.backNet, northGroup: north.group, southGroup: south.group };
  }

  flashGoalNet(end: 'north' | 'south'): void {
    this.netFlashTimers[end] = 0.85;
  }

  private createCrowdTexture(
    primaryHex: string,
    accentHex: string,
    density: 'sparse' | 'normal' | 'dense' = 'normal',
    mosaicBadge = false
  ): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    // Base concrete / seat rows
    ctx.fillStyle = density === 'sparse' ? '#68737d' : density === 'dense' ? '#171922' : '#1b242c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const palette =
      density === 'dense'
        ? [primaryHex, primaryHex, '#d92638', '#f5f6fa', '#212633', '#ffcf48', accentHex, '#b5172e']
        : [primaryHex, primaryHex, accentHex, '#f2f4f8', '#222b36', '#ffd147', '#cfd6df'];

    const fillChance = density === 'sparse' ? 0.36 : density === 'dense' ? 0.96 : 0.82;

    for (let y = 0; y < canvas.height; y += density === 'dense' ? 6 : 8) {
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      ctx.fillRect(0, y, canvas.width, 1);
      for (let x = 0; x < canvas.width; x += density === 'dense' ? 5 : 6) {
        if (x % 64 < (density === 'dense' ? 4 : 6)) {
          ctx.fillStyle = density === 'dense' ? '#3d414d' : '#7c8791';
          ctx.fillRect(x, y + 1, density === 'dense' ? 4 : 6, density === 'dense' ? 5 : 7);
          continue;
        }
        if (Math.random() > fillChance) {
          ctx.fillStyle = density === 'sparse' ? '#495461' : '#1e2430';
          ctx.fillRect(x + 1, y + 2, 4, 4);
          continue;
        }
        ctx.fillStyle = palette[Math.floor(Math.random() * palette.length)];
        ctx.fillRect(x + 1, y + 1, density === 'dense' ? 4 : 4, density === 'dense' ? 4 : 5);
      }
    }

    // Subtle crisp white mosaic emblem on elite stands (echoes the uploaded photo's "T" stand pattern!)
    if (mosaicBadge) {
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillRect(228, 30, 56, 12);
      ctx.fillRect(248, 30, 16, 62);
      ctx.fillRect(216, 56, 8, 8);
      ctx.fillRect(288, 56, 8, 8);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(density === 'dense' ? 4 : 3, 1);
    return tex;
  }

  private createScoreboardTexture(title: string, subtitle: string, borderHex = '#ffd147', bgA = '#0a1628', bgB = '#112c38'): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 512, 128);
    grad.addColorStop(0, bgA);
    grad.addColorStop(0.5, bgB);
    grad.addColorStop(1, bgA);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 504, 120);
    ctx.fillStyle = borderHex;
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, 256, 48);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 38px sans-serif';
    ctx.fillText(subtitle, 256, 96);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  private placeBoardRing(
    textures: THREE.CanvasTexture[],
    boardH: number,
    emissiveBoost = false,
    xOff = MATCH_PITCH.HALF_WIDTH + 4.8,
    zOff = MATCH_PITCH.HALF_LENGTH + 5.2,
    countX = 10,
    countZ = 14
  ): void {
    const boardMats = textures.map((tex) =>
      emissiveBoost
        ? new THREE.MeshBasicMaterial({ map: tex })
        : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 })
    );
    const placeLine = (
      count: number,
      span: number,
      posFn: (i: number) => [number, number],
      rotY: number
    ) => {
      const segW = span / count;
      for (let i = 0; i < count; i++) {
        const [x, z] = posFn(i);
        const mat = boardMats[i % boardMats.length];
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(segW - (emissiveBoost ? 0.02 : 0.12), boardH, 0.2),
          mat
        );
        board.position.set(x, boardH / 2, z);
        board.rotation.y = rotY;
        this.structureGroup.add(board);
      }
    };

    placeLine(countX, xOff * 2, (i) => [-xOff + ((xOff * 2) / countX) * (i + 0.5), -zOff], 0);
    placeLine(countX, xOff * 2, (i) => [-xOff + ((xOff * 2) / countX) * (i + 0.5), zOff], Math.PI);
    placeLine(countZ, zOff * 2, (i) => [-xOff, -zOff + ((zOff * 2) / countZ) * (i + 0.5)], Math.PI / 2);
    placeLine(countZ, zOff * 2, (i) => [xOff, -zOff + ((zOff * 2) / countZ) * (i + 0.5)], -Math.PI / 2);
  }

  private buildDugouts(elite: boolean): void {
    const roofMat = new THREE.MeshStandardMaterial({
      color: elite ? 0x0e131b : 0x161f28,
      roughness: 0.42,
      metalness: 0.45,
    });
    const dugoutGlass = new THREE.MeshStandardMaterial({
      color: elite ? 0x9bd2ff : 0xaad8ff,
      transparent: true,
      opacity: 0.44,
      roughness: 0.15,
    });
    const benchMat = new THREE.MeshStandardMaterial({
      color: elite ? 0xd91a3c : 0xff5a1f,
      roughness: 0.5,
    });
    for (const dz of [-12, 12]) {
      const dug = new THREE.Group();
      dug.position.set(-MATCH_PITCH.HALF_WIDTH - 4.2, 0, dz);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, elite ? 11.2 : 9.5), roofMat);
      canopy.position.set(0, 2.15, 0);
      dug.add(canopy);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.15, elite ? 11.2 : 9.5), dugoutGlass);
      back.position.set(-1.05, 1.07, 0);
      dug.add(back);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.48, elite ? 10.2 : 8.6), benchMat);
      bench.position.set(-0.35, 0.35, 0);
      dug.add(bench);
      this.structureGroup.add(dug);
    }
  }

  // ==================== TIER 1: LOW (EARLY CAREER / REGIONAL GROUND) ====================
  private buildLowPerimeterBoards(): void {
    const labels = [
      { text: 'LOCAL LEAGUE FC', bg: '#203126', accent: '#cbd5cb' },
      { text: 'COMMUNITY STADIUM', bg: '#2a333c', accent: '#f7c623' },
      { text: 'FAIR PLAY', bg: '#1d3625', accent: '#2ed573' },
    ];
    const textures = labels.map((l) => createBoardTexture(l.text, l.bg, l.accent));
    this.placeBoardRing(textures, 0.9, false, MATCH_PITCH.HALF_WIDTH + 5.2, MATCH_PITCH.HALF_LENGTH + 5.5, 6, 8);
  }

  private buildLowStands(): void {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9aa3aa, roughness: 0.95 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x455059, roughness: 0.6 });
    const awningMat = new THREE.MeshStandardMaterial({ color: 0x3b4d5c, roughness: 0.58, metalness: 0.35 });
    const sparseCrowdMat = new THREE.MeshStandardMaterial({
      map: this.createCrowdTexture('#2c6fcb', '#dce6f2', 'sparse'),
      roughness: 0.9,
    });

    const buildSmallStand = (x: number, z: number, rotY: number, width: number, rows: number, withAwning: boolean) => {
      const stand = new THREE.Group();
      stand.position.set(x, 0, z);
      stand.rotation.y = rotY;
      for (let t = 0; t < rows; t++) {
        const y = 0.45 + t * 0.68;
        const dz = -t * 1.2;
        const step = new THREE.Mesh(new THREE.BoxGeometry(width, 0.68, 1.3), concreteMat);
        step.position.set(0, y, dz);
        stand.add(step);

        const crowd = new THREE.Mesh(new THREE.BoxGeometry(width - 1.2, 0.34, 0.95), sparseCrowdMat);
        crowd.position.set(0, y + 0.4, dz + 0.1);
        stand.add(crowd);
      }
      const topY = 0.45 + rows * 0.68;
      const backZ = -(rows - 1) * 1.2 - 0.85;
      const fence = new THREE.Mesh(new THREE.BoxGeometry(width, 1.1, 0.18), railMat);
      fence.position.set(0, topY + 0.4, backZ);
      stand.add(fence);

      if (withAwning) {
        const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 1, 0.25, rows * 1.15 + 2.5), awningMat);
        roof.position.set(0, topY + 3.2, backZ + (rows * 1.15) * 0.42);
        roof.rotation.x = 0.08;
        stand.add(roof);
        for (const px of [-width * 0.42, 0, width * 0.42]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, topY + 3.2, 8), railMat);
          post.position.set(px, (topY + 3.2) / 2, backZ + 0.1);
          stand.add(post);
        }
      }
      this.structureGroup.add(stand);
    };

    const sideX = MATCH_PITCH.HALF_WIDTH + 9.8;
    const endZ = MATCH_PITCH.HALF_LENGTH + 10.2;
    buildSmallStand(-sideX, 0, Math.PI / 2, 74, 6, true);  // modest main stand w/ small roof
    buildSmallStand(sideX, 0, -Math.PI / 2, 68, 5, false); // open-air opposite bleachers
    buildSmallStand(0, -endZ, 0, 42, 3, false);             // tiny end terrace
    buildSmallStand(0, endZ, Math.PI, 42, 3, false);

    // Simple small electronic scoreboard on North end
    const sbTex = this.createScoreboardTexture('REGIONAL GROUND', 'HOME · AWAY', '#c4ff2c', '#182420', '#233329');
    const sbPostMat = new THREE.MeshStandardMaterial({ color: 0x3b444c, roughness: 0.6 });
    const sbPost = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 8.5, 8), sbPostMat);
    sbPost.position.set(18, 4.25, -endZ - 5.5);
    this.structureGroup.add(sbPost);
    const sbFrame = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.0, 0.5), sbPostMat);
    sbFrame.position.set(18, 9.2, -endZ - 5.5);
    this.structureGroup.add(sbFrame);
    const sbFace = new THREE.Mesh(new THREE.PlaneGeometry(9.9, 2.5), new THREE.MeshBasicMaterial({ map: sbTex }));
    sbFace.position.set(18, 9.2, -endZ - 5.22);
    this.structureGroup.add(sbFace);

    // Surrounding pine/park trees outside the open corners (gives authentic low-tier atmosphere!)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4f3b28, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2c6630, roughness: 0.92 });
    const treePositions: Array<[number, number, number]> = [
      [-52, -62, 1.1], [-44, -68, 1.3], [-58, -50, 1.0], [52, -62, 1.2], [44, -70, 1.0], [60, -52, 1.25],
      [-52, 62, 1.15], [-42, 70, 1.0], [-60, 50, 1.2], [52, 62, 1.1], [44, 68, 1.3], [58, 52, 1.0],
      [62, -16, 1.15], [64, 18, 1.25], [-64, -18, 1.1], [-62, 20, 1.2],
    ];
    for (const [tx, tz, scale] of treePositions) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45 * scale, 0.65 * scale, 5.5 * scale, 6), trunkMat);
      trunk.position.set(tx, 2.75 * scale, tz);
      this.structureGroup.add(trunk);
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(3.8 * scale, 0), leafMat);
      crown.position.set(tx, 7.2 * scale, tz);
      this.structureGroup.add(crown);
    }
  }

  private buildLowFloodlights(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x525d66, roughness: 0.55, metalness: 0.45 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff8e2,
      emissive: 0xffe6ad,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    });
    const x = MATCH_PITCH.HALF_WIDTH + 14;
    const z = MATCH_PITCH.HALF_LENGTH + 14;
    for (const [px, pz] of [[-x, -z], [x, -z], [-x, z], [x, z]]) {
      const grp = new THREE.Group();
      grp.position.set(px, 0, pz);
      grp.lookAt(0, 0, 0);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 26, 8), poleMat);
      mast.position.y = 13;
      grp.add(mast);
      const head = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.8, 0.6), poleMat);
      head.position.set(0, 26.2, 0.2);
      head.rotation.x = 0.28;
      grp.add(head);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 1.4), lampMat);
      glow.position.set(0, 26.1, 0.52);
      glow.rotation.x = 0.28;
      grp.add(glow);
      this.structureGroup.add(grp);
    }
  }

  // ==================== TIER 2: MID (CURRENT 2-TIER ENCLOSED STADIUM) ====================
  private buildMidPerimeterBoards(): void {
    const labels = [
      { text: 'STRIKER LEAGUE 11v11', bg: '#112c20', accent: '#ffd147' },
      { text: 'PRO STADIUM · MATCHDAY', bg: '#10264a', accent: '#3d9dff' },
      { text: 'FULL PITCH 105 × 68M', bg: '#18242e', accent: '#ff5a1f' },
      { text: 'LIVE BROADCAST', bg: '#153a28', accent: '#2ed573' },
    ];
    const textures = labels.map((l) => createBoardTexture(l.text, l.bg, l.accent));
    this.placeBoardRing(textures, 1.05, false);
  }

  /** Applies per-match turf hue & club-colored stadium LED fascia glow for unique matchday atmosphere! */
  applyMatchTheme(grassTint: number, homeAccentHex: number, awayAccentHex: number): void {
    if (this.turfMat) {
      this.turfMat.color.setHex(grassTint);
    }
    this.homeLedMat.color.setHex(homeAccentHex);
    this.awayLedMat.color.setHex(awayAccentHex);
  }

  private buildMidStands(): void {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x8f9aa3, roughness: 0.9 });
    const facadeMat = new THREE.MeshStandardMaterial({ color: 0x1b2530, roughness: 0.72, metalness: 0.25 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3a4652, roughness: 0.42, metalness: 0.6 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x161f28, roughness: 0.48, metalness: 0.42 });
    const ledGlowMat = this.homeLedMat;
    const awayLedMat = this.awayLedMat;
    const roofLightMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf });

    const homeCrowdMat = new THREE.MeshStandardMaterial({
      map: this.createCrowdTexture('#1f6fe5', '#e8f1ff', 'normal'),
      roughness: 0.85,
    });
    const awayCrowdMat = new THREE.MeshStandardMaterial({
      map: this.createCrowdTexture('#d63031', '#ffe8e8', 'normal'),
      roughness: 0.85,
    });

    const buildTwoTierStand = (
      x: number,
      z: number,
      rotY: number,
      width: number,
      crowdMat: THREE.Material,
      fasciaMat: THREE.Material,
      withScoreboard: boolean
    ) => {
      const stand = new THREE.Group();
      stand.position.set(x, 0, z);
      stand.rotation.y = rotY;

      const lowerRows = 9;
      for (let t = 0; t < lowerRows; t++) {
        const y = 0.55 + t * 0.9;
        const dz = -t * 1.35;
        const step = new THREE.Mesh(new THREE.BoxGeometry(width, 0.9, 1.5), concreteMat);
        step.position.set(0, y, dz);
        stand.add(step);

        const crowd = new THREE.Mesh(new THREE.BoxGeometry(width - 0.8, 0.42, 1.1), crowdMat);
        crowd.position.set(0, y + 0.52, dz + 0.14);
        stand.add(crowd);
      }

      const midY = lowerRows * 0.9 + 1.0;
      const midZ = -lowerRows * 1.35 + 1.1;
      const fasciaBacking = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, 1.35, 1.2), facadeMat);
      fasciaBacking.position.set(0, midY, midZ);
      stand.add(fasciaBacking);

      const ledRibbon = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.4, 0.72), fasciaMat);
      ledRibbon.position.set(0, midY, midZ + 0.63);
      stand.add(ledRibbon);

      const upperRows = 9;
      for (let t = 0; t < upperRows; t++) {
        const y = midY + 1.1 + t * 1.15;
        const dz = midZ - 0.6 - t * 1.32;
        const step = new THREE.Mesh(new THREE.BoxGeometry(width, 1.15, 1.5), concreteMat);
        step.position.set(0, y, dz);
        stand.add(step);

        const crowd = new THREE.Mesh(new THREE.BoxGeometry(width - 0.8, 0.52, 1.1), crowdMat);
        crowd.position.set(0, y + 0.65, dz + 0.12);
        stand.add(crowd);
      }

      const topY = midY + 1.1 + upperRows * 1.15;
      const backZ = midZ - 0.6 - upperRows * 1.32 - 0.8;

      const outerWall = new THREE.Mesh(new THREE.BoxGeometry(width + 1.2, topY + 2.8, 1.4), facadeMat);
      outerWall.position.set(0, (topY + 2.8) / 2, backZ);
      stand.add(outerWall);

      const pillarCount = Math.max(4, Math.floor(width / 18));
      for (let i = 0; i <= pillarCount; i++) {
        const px = -width / 2 + (width / pillarCount) * i;
        const rib = new THREE.Mesh(new THREE.BoxGeometry(1.1, topY + 4.8, 1.6), steelMat);
        rib.position.set(px, (topY + 4.8) / 2, backZ - 0.9);
        stand.add(rib);
      }

      const roofDepth = 22.5;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 3.2, 0.85, roofDepth), roofMat);
      roof.position.set(0, topY + 4.2, backZ + roofDepth * 0.48);
      roof.rotation.x = 0.06;
      stand.add(roof);

      const roofGlow = new THREE.Mesh(new THREE.PlaneGeometry(width - 2, 0.65), roofLightMat);
      roofGlow.rotation.x = Math.PI / 2 + 0.06;
      roofGlow.position.set(0, topY + 3.68, backZ + roofDepth - 2.2);
      stand.add(roofGlow);

      if (withScoreboard) {
        const sbTex = this.createScoreboardTexture('STRIKER PRO STADIUM', 'LIVE MATCH · 11 vs 11');
        const sbFrame = new THREE.Mesh(new THREE.BoxGeometry(18, 4.8, 0.9), facadeMat);
        sbFrame.position.set(0, topY + 1.1, backZ + roofDepth - 1.4);
        stand.add(sbFrame);

        const sbScreen = new THREE.Mesh(new THREE.PlaneGeometry(17.1, 4.1), new THREE.MeshBasicMaterial({ map: sbTex }));
        sbScreen.position.set(0, topY + 1.1, backZ + roofDepth - 0.92);
        stand.add(sbScreen);
      }

      this.structureGroup.add(stand);
    };

    const sideX = MATCH_PITCH.HALF_WIDTH + 9.2;
    const endZ = MATCH_PITCH.HALF_LENGTH + 9.5;
    buildTwoTierStand(-sideX, 0, Math.PI / 2, 112, homeCrowdMat, ledGlowMat, false);
    buildTwoTierStand(sideX, 0, -Math.PI / 2, 112, homeCrowdMat, ledGlowMat, false);
    buildTwoTierStand(0, -endZ, 0, 76, awayCrowdMat, awayLedMat, true);
    buildTwoTierStand(0, endZ, Math.PI, 76, homeCrowdMat, ledGlowMat, true);

    const cornerX = sideX - 1.2;
    const cornerZ = endZ - 1.2;
    const corners: Array<[number, number, number, THREE.Material, THREE.Material]> = [
      [-cornerX, -cornerZ, Math.PI * 0.25, awayCrowdMat, awayLedMat],
      [cornerX, -cornerZ, -Math.PI * 0.25, awayCrowdMat, awayLedMat],
      [-cornerX, cornerZ, Math.PI * 0.75, homeCrowdMat, ledGlowMat],
      [cornerX, cornerZ, -Math.PI * 0.75, homeCrowdMat, ledGlowMat],
    ];
    for (const [cx, cz, ry, cMat, lMat] of corners) {
      buildTwoTierStand(cx, cz, ry, 28, cMat, lMat, false);
    }
  }

  private buildMidFloodlights(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2f3842, roughness: 0.45, metalness: 0.6 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      emissive: 0xffe6ad,
      emissiveIntensity: 1.15,
      roughness: 0.18,
    });
    const x = MATCH_PITCH.HALF_WIDTH + 17.5;
    const z = MATCH_PITCH.HALF_LENGTH + 18.0;
    for (const [px, pz] of [[-x, -z], [x, -z], [-x, z], [x, z]]) {
      const grp = new THREE.Group();
      grp.position.set(px, 0, pz);
      grp.lookAt(0, 0, 0);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 42, 10), poleMat);
      mast.position.y = 21;
      grp.add(mast);
      const head = new THREE.Mesh(new THREE.BoxGeometry(10.5, 3.4, 0.9), poleMat);
      head.position.set(0, 42.6, 0.35);
      head.rotation.x = 0.34;
      grp.add(head);
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.7), lampMat);
      glow.position.set(0, 42.4, 0.85);
      glow.rotation.x = 0.34;
      grp.add(glow);
      this.structureGroup.add(grp);
    }
  }

  // ==================== TIER 3: ELITE MEGA ARENA (ALLIANZ ARENA PHOTO STYLE) ====================
  private buildElitePerimeterBoards(): void {
    // Sleek glowing magenta/white LED pitch-side perimeter ribbon matching the uploaded reference photo!
    const labels = [
      { text: '· T · EUROPEAN ARENA LIVE ·', bg: '#e20074', accent: '#ffffff' },
      { text: 'CHAMPIONS MATCHDAY · 11 vs 11', bg: '#c90066', accent: '#ffe6f3' },
      { text: 'STRIKER 1ST · ELITE LEAGUE', bg: '#e20074', accent: '#ffd8ef' },
    ];
    const textures = labels.map((l) => createBoardTexture(l.text, l.bg, l.accent));
    this.placeBoardRing(textures, 1.15, true, MATCH_PITCH.HALF_WIDTH + 4.4, MATCH_PITCH.HALF_LENGTH + 4.8, 12, 16);
  }

  private buildEliteMegaArena(): void {
    const bowlWallMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.72, metalness: 0.35 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x262b35, roughness: 0.88 });
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x2f3540, roughness: 0.45, metalness: 0.65 });
    const canopyOuterMat = new THREE.MeshStandardMaterial({
      color: 0xe7edf5,
      emissive: 0x99b6d6,
      emissiveIntensity: 0.14,
      roughness: 0.32,
      metalness: 0.15,
      side: THREE.DoubleSide,
    });
    const canopyUnderMat = new THREE.MeshStandardMaterial({
      color: 0x262c34,
      roughness: 0.55,
      metalness: 0.45,
      side: THREE.DoubleSide,
    });
    const innerSkyGlowMat = new THREE.MeshBasicMaterial({
      color: 0xf4f9ff,
      side: THREE.DoubleSide,
    });
    const ledMagentaMat = new THREE.MeshBasicMaterial({ color: 0xe81e7c });
    const ledCyanMat = new THREE.MeshBasicMaterial({ color: 0x2cb5ff });
    const warmRingLightMat = new THREE.MeshBasicMaterial({ color: 0xfff0c9 });
    const speakerMat = new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.5, metalness: 0.6 });

    const denseHomeMat = new THREE.MeshStandardMaterial({
      map: this.createCrowdTexture('#cf2030', '#f7f8fc', 'dense', false),
      roughness: 0.84,
    });
    const denseMosaicMat = new THREE.MeshStandardMaterial({
      map: this.createCrowdTexture('#b91e2e', '#ffffff', 'dense', true),
      roughness: 0.82,
    });
    const denseUpperMat = new THREE.MeshStandardMaterial({
      map: this.createCrowdTexture('#d92c3c', '#ffd147', 'dense', false),
      roughness: 0.82,
    });

    const buildThreeTierStand = (
      x: number,
      z: number,
      rotY: number,
      width: number,
      lowerMat: THREE.Material,
      upperMat: THREE.Material,
      ribbonA: THREE.Material,
      ribbonB: THREE.Material
    ) => {
      const stand = new THREE.Group();
      stand.position.set(x, 0, z);
      stand.rotation.y = rotY;

      // TIER 1 (Lower bowl — close to pitch!)
      const rows1 = 8;
      for (let t = 0; t < rows1; t++) {
        const y = 0.6 + t * 0.88;
        const dz = -t * 1.25;
        const step = new THREE.Mesh(new THREE.BoxGeometry(width, 0.9, 1.4), concreteMat);
        step.position.set(0, y, dz);
        stand.add(step);
        const crowd = new THREE.Mesh(new THREE.BoxGeometry(width - 0.5, 0.55, 1.15), lowerMat);
        crowd.position.set(0, y + 0.52, dz + 0.1);
        stand.add(crowd);
      }

      // LED RIBBON 1 (between Tier 1 & Tier 2)
      const r1Y = rows1 * 0.88 + 1.05;
      const r1Z = -rows1 * 1.25 + 0.9;
      const r1Wall = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 1.25, 1.1), bowlWallMat);
      r1Wall.position.set(0, r1Y, r1Z);
      stand.add(r1Wall);
      const r1Led = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.2, 0.68), ribbonA);
      r1Led.position.set(0, r1Y, r1Z + 0.58);
      stand.add(r1Led);

      // TIER 2 (Middle club/executive bowl)
      const rows2 = 8;
      for (let t = 0; t < rows2; t++) {
        const y = r1Y + 1.15 + t * 1.08;
        const dz = r1Z - 0.55 - t * 1.22;
        const step = new THREE.Mesh(new THREE.BoxGeometry(width, 1.1, 1.4), concreteMat);
        step.position.set(0, y, dz);
        stand.add(step);
        const crowd = new THREE.Mesh(new THREE.BoxGeometry(width - 0.5, 0.62, 1.12), lowerMat);
        crowd.position.set(0, y + 0.6, dz + 0.1);
        stand.add(crowd);
      }

      // LED RIBBON 2 (between Tier 2 & steep Tier 3)
      const r2Y = r1Y + 1.15 + rows2 * 1.08 + 0.8;
      const r2Z = r1Z - 0.55 - rows2 * 1.22 + 0.85;
      const r2Wall = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 1.35, 1.15), bowlWallMat);
      r2Wall.position.set(0, r2Y, r2Z);
      stand.add(r2Wall);
      const r2Led = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.2, 0.72), ribbonB);
      r2Led.position.set(0, r2Y, r2Z + 0.6);
      stand.add(r2Led);

      // TIER 3 (Steep upper cathedral bowl bathed in golden roof light!)
      const rows3 = 8;
      for (let t = 0; t < rows3; t++) {
        const y = r2Y + 1.25 + t * 1.28;
        const dz = r2Z - 0.45 - t * 1.18;
        const step = new THREE.Mesh(new THREE.BoxGeometry(width, 1.3, 1.36), concreteMat);
        step.position.set(0, y, dz);
        stand.add(step);
        const crowd = new THREE.Mesh(new THREE.BoxGeometry(width - 0.5, 0.72, 1.12), upperMat);
        crowd.position.set(0, y + 0.7, dz + 0.1);
        stand.add(crowd);
      }

      const topY = r2Y + 1.25 + rows3 * 1.28;
      const backZ = r2Z - 0.45 - rows3 * 1.18 - 0.7;

      // Towering closed back bowl wall
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(width + 2, topY + 6, 1.5), bowlWallMat);
      backWall.position.set(0, (topY + 6) / 2, backZ);
      stand.add(backWall);

      this.structureGroup.add(stand);
    };

    const sideX = MATCH_PITCH.HALF_WIDTH + 8.6;
    const endZ = MATCH_PITCH.HALF_LENGTH + 8.9;
    buildThreeTierStand(-sideX, 0, Math.PI / 2, 114, denseMosaicMat, denseUpperMat, ledCyanMat, ledMagentaMat);
    buildThreeTierStand(sideX, 0, -Math.PI / 2, 114, denseHomeMat, denseUpperMat, ledMagentaMat, ledCyanMat);
    buildThreeTierStand(0, -endZ, 0, 78, denseHomeMat, denseUpperMat, ledMagentaMat, ledCyanMat);
    buildThreeTierStand(0, endZ, Math.PI, 78, denseHomeMat, denseUpperMat, ledCyanMat, ledMagentaMat);

    // Tightly enclosed 4 corner 3-tier stands
    const cornerX = sideX - 1.4;
    const cornerZ = endZ - 1.4;
    const corners: Array<[number, number, number]> = [
      [-cornerX, -cornerZ, Math.PI * 0.25],
      [cornerX, -cornerZ, -Math.PI * 0.25],
      [-cornerX, cornerZ, Math.PI * 0.75],
      [cornerX, cornerZ, -Math.PI * 0.75],
    ];
    for (const [cx, cz, ry] of corners) {
      buildThreeTierStand(cx, cz, ry, 34, denseHomeMat, denseUpperMat, ledMagentaMat, ledCyanMat);
    }

    // === ICONIC SWEEPING OVAL CANOPY ROOF (straight from the Allianz Arena photo!) ===
    const roofY = 36.2;
    const roofScaleX = 1.0;
    const roofScaleZ = 1.24;

    // Outer dark underside ring roof with giant oval skylight opening
    const outerRingShape = new THREE.RingGeometry(44, 88, 64, 1);
    const roofUnder = new THREE.Mesh(outerRingShape, canopyUnderMat);
    roofUnder.rotation.x = Math.PI / 2;
    roofUnder.position.y = roofY;
    roofUnder.scale.set(roofScaleX, roofScaleZ, 1);
    this.structureGroup.add(roofUnder);

    // Bright translucent white/silver outer sky halo ring around the oval opening!
    const skylightHalo = new THREE.Mesh(new THREE.RingGeometry(39.5, 45.2, 64, 1), innerSkyGlowMat);
    skylightHalo.rotation.x = Math.PI / 2;
    skylightHalo.position.y = roofY + 0.12;
    skylightHalo.scale.set(roofScaleX, roofScaleZ, 1);
    this.structureGroup.add(skylightHalo);

    // Subtle domed translucent upper canopy lip above the opening
    const upperCanopy = new THREE.Mesh(new THREE.RingGeometry(42, 86, 64, 1), canopyOuterMat);
    upperCanopy.rotation.x = Math.PI / 2;
    upperCanopy.position.y = roofY + 1.4;
    upperCanopy.scale.set(roofScaleX, roofScaleZ, 1);
    this.structureGroup.add(upperCanopy);

    // Warm golden floodlight ring strip bathing the top bowl tier!
    const lightRing = new THREE.Mesh(new THREE.RingGeometry(46.2, 47.4, 64, 1), warmRingLightMat);
    lightRing.rotation.x = Math.PI / 2;
    lightRing.position.y = roofY - 0.18;
    lightRing.scale.set(roofScaleX, roofScaleZ, 1);
    this.structureGroup.add(lightRing);

    // Radial dark steel truss ribs beneath the canopy (signature architectural rhythm in photo!)
    const ribCount = 32;
    for (let i = 0; i < ribCount; i++) {
      const ang = (i / ribCount) * Math.PI * 2;
      const rMid = 64;
      const rx = Math.cos(ang) * rMid * roofScaleX;
      const rz = Math.sin(ang) * rMid * roofScaleZ;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.35, 44), ribMat);
      rib.position.set(rx, roofY - 0.55, rz);
      rib.rotation.y = Math.atan2(rx, rz);
      this.structureGroup.add(rib);
    }

    // Suspended black oval PA speaker ring + hanging speaker pods (visible in the uploaded photo!)
    const trussRing = new THREE.Mesh(new THREE.TorusGeometry(43, 0.45, 8, 64), speakerMat);
    trussRing.rotation.x = Math.PI / 2;
    trussRing.position.y = roofY - 2.6;
    trussRing.scale.set(roofScaleX, roofScaleZ, 1);
    this.structureGroup.add(trussRing);

    const podCount = 12;
    for (let i = 0; i < podCount; i++) {
      const ang = (i / podCount) * Math.PI * 2;
      const px = Math.cos(ang) * 43 * roofScaleX;
      const pz = Math.sin(ang) * 43 * roofScaleZ;
      const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 2.8, 6), speakerMat);
      hanger.position.set(px, roofY - 1.3, pz);
      this.structureGroup.add(hanger);
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.4, 1.35), speakerMat);
      pod.position.set(px, roofY - 3.6, pz);
      pod.lookAt(0, 8, 0);
      this.structureGroup.add(pod);
    }

    // 2 Giant suspended glowing HD Video Jumbotrons at North & South roof ends!
    const sbTex = this.createScoreboardTexture(
      'ALLIANZ MEGA ARENA',
      'LIVE · CHAMPIONS NIGHT',
      '#ff2d8b',
      '#130a24',
      '#24143e'
    );
    for (const end of [-1, 1] as const) {
      const jb = new THREE.Group();
      const jz = end * (MATCH_PITCH.HALF_LENGTH + 4.5);
      jb.position.set(0, roofY - 6.8, jz);
      if (end === 1) jb.rotation.y = Math.PI;

      const frame = new THREE.Mesh(new THREE.BoxGeometry(19.5, 6.2, 1.2), speakerMat);
      jb.add(frame);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(18.4, 5.2), new THREE.MeshBasicMaterial({ map: sbTex }));
      screen.position.z = 0.63;
      jb.add(screen);

      // Steel suspension cables up to the canopy
      for (const cx of [-7.5, 7.5]) {
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 6.8, 6), ribMat);
        cable.position.set(cx, 6.4, 0);
        jb.add(cable);
      }
      this.structureGroup.add(jb);
    }
  }

  update(dt: number, elapsed: number): void {
    for (let i = 0; i < this.flags.length; i++) {
      this.flags[i].rotation.y = Math.sin(elapsed * 3.1 + i * 1.4) * 0.22;
    }
    if (this.incursionPlanetGroup.visible) {
      this.incursionPlanetMesh.rotation.y = elapsed * 0.03;
    }

    const pulseNet = (key: 'north' | 'south', mesh: THREE.Mesh, grp: THREE.Group, dir: number) => {
      const baseZ = key === 'north' ? MATCH_PITCH.MIN_Z - GOAL.DEPTH : MATCH_PITCH.MAX_Z + GOAL.DEPTH;
      if (this.netFlashTimers[key] > 0) {
        this.netFlashTimers[key] = Math.max(0, this.netFlashTimers[key] - dt);
        const decay = this.netFlashTimers[key] / 0.85;
        const s = Math.sin(this.netFlashTimers[key] * 22) * 0.44 * decay;
        mesh.position.z = baseZ + dir * Math.abs(s);
        grp.scale.set(1 + Math.abs(s) * 0.016, 1 + Math.abs(s) * 0.012, 1);
      } else {
        mesh.position.z = baseZ;
        grp.scale.set(1, 1, 1);
      }
    };
    pulseNet('north', this.northBackNet, this.northGoalGroup, -1);
    pulseNet('south', this.southBackNet, this.southGoalGroup, 1);
  }
}
