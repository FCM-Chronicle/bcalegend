import * as THREE from 'three';
import { COLORS, GOAL, MATCH_PITCH } from '../core/constants';
import {
  createBoardTexture,
  createGrassTexture,
  createNetTexture,
  createRunningTrackTexture,
  createSkyTexture,
} from './textures';

/**
 * Full-size regulation FIFA stadium pitch (105m x 68m) for 11v11 matches:
 * - Two full 7.32m x 2.44m goals (North at -52.5m, South at +52.5m) with dynamic ripple feedback
 * - Complete chalk markings (penalty boxes, 6-yard boxes, arcs, halfway line, center circle, corner arcs)
 * - Enclosed 4-side tiered stadium stands, perimeter LED boards, floodlight towers & golden-hour sky
 */
export class MatchStadium {
  readonly group = new THREE.Group();
  private readonly flags: THREE.Mesh[] = [];
  private readonly netFlashTimers = { north: 0, south: 0 };
  private readonly northBackNet: THREE.Mesh;
  private readonly southBackNet: THREE.Mesh;

  constructor() {
    this.buildSky();
    this.buildTurfAndApron();
    this.buildPitchLines();
    this.buildCornerFlags();
    const { northBack, southBack } = this.buildGoals();
    this.northBackNet = northBack;
    this.southBackNet = southBack;
    this.buildPerimeterBoards();
    this.buildStadiumStands();
    this.buildFloodlights();
  }

  private buildSky(): void {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(240, 32, 20),
      new THREE.MeshBasicMaterial({
        map: createSkyTexture(),
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
      })
    );
    this.group.add(sky);

    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(8.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff5d8, fog: false })
    );
    sunDisc.position.set(120, 130, 80);
    sunDisc.lookAt(0, 0, 0);
    this.group.add(sunDisc);
  }

  private buildTurfAndApron(): void {
    const outer = new THREE.Mesh(
      new THREE.PlaneGeometry(380, 380),
      new THREE.MeshStandardMaterial({ color: 0x2a4f26, roughness: 0.98 })
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.05;
    this.group.add(outer);

    const apronW = MATCH_PITCH.WIDTH + MATCH_PITCH.APRON_MARGIN * 2;
    const apronL = MATCH_PITCH.LENGTH + MATCH_PITCH.APRON_MARGIN * 2;
    const apron = new THREE.Mesh(
      new THREE.PlaneGeometry(apronW, apronL),
      new THREE.MeshStandardMaterial({
        map: createRunningTrackTexture(),
        roughness: 0.92,
      })
    );
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.02;
    apron.receiveShadow = true;
    this.group.add(apron);

    const grassTex = createGrassTexture();
    grassTex.repeat.set(2, 3);
    const turf = new THREE.Mesh(
      new THREE.PlaneGeometry(MATCH_PITCH.WIDTH + 5, MATCH_PITCH.LENGTH + 6),
      new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.9 })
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

    // Outer boundary
    this.addLine(0, -hl, MATCH_PITCH.WIDTH + lw, lw, mat);
    this.addLine(0, hl, MATCH_PITCH.WIDTH + lw, lw, mat);
    this.addLine(-hw, 0, lw, MATCH_PITCH.LENGTH + lw, mat);
    this.addLine(hw, 0, lw, MATCH_PITCH.LENGTH + lw, mat);

    // Halfway line & center circle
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

    // Build both ends (north = -1, south = +1)
    for (const end of [-1, 1] as const) {
      const goalZ = end * hl;
      const inward = -end;

      // Penalty box (40.32 x 16.5m)
      const pbHalfW = MATCH_PITCH.PENALTY_BOX_WIDTH / 2;
      const pbDepth = MATCH_PITCH.PENALTY_BOX_DEPTH;
      const pbFrontZ = goalZ + inward * pbDepth;
      this.addLine(0, pbFrontZ, MATCH_PITCH.PENALTY_BOX_WIDTH + lw, lw, mat);
      this.addLine(-pbHalfW, goalZ + inward * (pbDepth / 2), lw, pbDepth, mat);
      this.addLine(pbHalfW, goalZ + inward * (pbDepth / 2), lw, pbDepth, mat);

      // 6-yard goal area (18.32 x 5.5m)
      const gaHalfW = MATCH_PITCH.GOAL_AREA_WIDTH / 2;
      const gaDepth = MATCH_PITCH.GOAL_AREA_DEPTH;
      this.addLine(0, goalZ + inward * gaDepth, MATCH_PITCH.GOAL_AREA_WIDTH + lw, lw, mat);
      this.addLine(-gaHalfW, goalZ + inward * (gaDepth / 2), lw, gaDepth, mat);
      this.addLine(gaHalfW, goalZ + inward * (gaDepth / 2), lw, gaDepth, mat);

      // Penalty spot
      const spotZ = goalZ + inward * MATCH_PITCH.PENALTY_SPOT_DIST;
      const spot = new THREE.Mesh(new THREE.CircleGeometry(0.2, 18), mat);
      spot.rotation.x = -Math.PI / 2;
      spot.position.set(0, 0.016, spotZ);
      this.group.add(spot);

      // Penalty arc outside the box
      const arcR = MATCH_PITCH.PENALTY_ARC_RADIUS;
      const halfA = Math.acos((pbDepth - MATCH_PITCH.PENALTY_SPOT_DIST) / arcR);
      const startAngle = end === -1 ? Math.PI / 2 - halfA : -Math.PI / 2 - halfA;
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

    // Front posts & crossbar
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

    // Nets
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

  private buildGoals(): { northBack: THREE.Mesh; southBack: THREE.Mesh } {
    const north = this.createGoalRig(MATCH_PITCH.MIN_Z, 1);
    const south = this.createGoalRig(MATCH_PITCH.MAX_Z, -1);
    this.group.add(north.group, south.group);
    return { northBack: north.backNet, southBack: south.backNet };
  }

  flashGoalNet(end: 'north' | 'south'): void {
    this.netFlashTimers[end] = 0.7;
  }

  private buildPerimeterBoards(): void {
    const labels = [
      { text: 'STRIKER LEAGUE 11v11', bg: '#112c20', accent: '#ffd147' },
      { text: 'HOME FC · SEOUL ARENA', bg: '#10264a', accent: '#3d9dff' },
      { text: 'FULL PITCH 105 × 68M', bg: '#18242e', accent: '#ff5a1f' },
      { text: 'MATCHDAY LIVE', bg: '#153a28', accent: '#2ed573' },
    ];
    const textures = labels.map((l) => createBoardTexture(l.text, l.bg, l.accent));
    const boardH = 1.05;
    const xOff = MATCH_PITCH.HALF_WIDTH + 4.8;
    const zOff = MATCH_PITCH.HALF_LENGTH + 5.2;

    const placeLine = (
      count: number,
      span: number,
      posFn: (i: number) => [number, number],
      rotY: number
    ) => {
      const segW = span / count;
      for (let i = 0; i < count; i++) {
        const [x, z] = posFn(i);
        const board = new THREE.Mesh(
          new THREE.BoxGeometry(segW - 0.12, boardH, 0.2),
          new THREE.MeshStandardMaterial({ map: textures[i % textures.length], roughness: 0.65 })
        );
        board.position.set(x, boardH / 2, z);
        board.rotation.y = rotY;
        this.group.add(board);
      }
    };

    placeLine(10, xOff * 2, (i) => [-xOff + ((xOff * 2) / 10) * (i + 0.5), -zOff], 0);
    placeLine(10, xOff * 2, (i) => [-xOff + ((xOff * 2) / 10) * (i + 0.5), zOff], Math.PI);
    placeLine(14, zOff * 2, (i) => [-xOff, -zOff + ((zOff * 2) / 14) * (i + 0.5)], Math.PI / 2);
    placeLine(14, zOff * 2, (i) => [xOff, -zOff + ((zOff * 2) / 14) * (i + 0.5)], -Math.PI / 2);
  }

  private createCrowdTexture(primaryHex: string, accentHex: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    // Base concrete & dark seat rows
    ctx.fillStyle = '#1b242c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const palette = [primaryHex, primaryHex, accentHex, '#f2f4f8', '#222b36', '#ffd147', '#cfd6df'];
    for (let y = 0; y < canvas.height; y += 8) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(0, y, canvas.width, 1);
      for (let x = 0; x < canvas.width; x += 6) {
        // Periodic concrete aisle steps
        if (x % 64 < 6) {
          ctx.fillStyle = '#7c8791';
          ctx.fillRect(x, y + 1, 6, 7);
          continue;
        }
        const pick = palette[Math.floor(Math.random() * palette.length)];
        ctx.fillStyle = pick;
        ctx.fillRect(x + 1, y + 2, 4, 5);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3, 1);
    return tex;
  }

  private createScoreboardTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 512, 128);
    grad.addColorStop(0, '#0a1628');
    grad.addColorStop(0.5, '#112c38');
    grad.addColorStop(1, '#0a1628');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#ffd147';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 504, 120);
    ctx.fillStyle = '#ffd147';
    ctx.font = 'bold 24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STRIKER 1ST MEGA ARENA', 256, 48);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText('LIVE MATCH · 11 vs 11', 256, 96);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }

  private buildStadiumStands(): void {
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x8f9aa3, roughness: 0.9 });
    const facadeMat = new THREE.MeshStandardMaterial({ color: 0x1b2530, roughness: 0.72, metalness: 0.25 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x3a4652, roughness: 0.42, metalness: 0.6 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x161f28, roughness: 0.48, metalness: 0.42 });
    const ledGlowMat = new THREE.MeshBasicMaterial({ color: 0x3d9dff });
    const awayLedMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
    const roofLightMat = new THREE.MeshBasicMaterial({ color: 0xfff3cf });

    const homeCrowdTex = this.createCrowdTexture('#1f6fe5', '#e8f1ff');
    const awayCrowdTex = this.createCrowdTexture('#d63031', '#ffe8e8');
    const homeCrowdMat = new THREE.MeshStandardMaterial({ map: homeCrowdTex, roughness: 0.85 });
    const awayCrowdMat = new THREE.MeshStandardMaterial({ map: awayCrowdTex, roughness: 0.85 });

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

      // LOWER TIER (9 stepped rows)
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

      // GLOWING LED RIBBON FASCIA BETWEEN TIERS
      const midY = lowerRows * 0.9 + 1.0;
      const midZ = -lowerRows * 1.35 + 1.1;
      const fasciaBacking = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, 1.35, 1.2), facadeMat);
      fasciaBacking.position.set(0, midY, midZ);
      stand.add(fasciaBacking);

      const ledRibbon = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.4, 0.72), fasciaMat);
      ledRibbon.position.set(0, midY, midZ + 0.63);
      stand.add(ledRibbon);

      // UPPER TIER (9 taller, steeper overhanging rows!)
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

      // MASSIVE OUTER FACADE WALL & STEEL RIBS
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

      // CANTILEVERED MEGA ROOF CANOPY + GLOWING UNDERSIDE RING
      const roofDepth = 22.5;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(width + 3.2, 0.85, roofDepth), roofMat);
      roof.position.set(0, topY + 4.2, backZ + roofDepth * 0.48);
      roof.rotation.x = 0.06;
      stand.add(roof);

      const roofGlow = new THREE.Mesh(new THREE.PlaneGeometry(width - 2, 0.65), roofLightMat);
      roofGlow.rotation.x = Math.PI / 2 + 0.06;
      roofGlow.position.set(0, topY + 3.68, backZ + roofDepth - 2.2);
      stand.add(roofGlow);

      // OPTIONAL GIANT HANGING SCOREBOARD
      if (withScoreboard) {
        const sbTex = this.createScoreboardTexture();
        const sbFrame = new THREE.Mesh(new THREE.BoxGeometry(18, 4.8, 0.9), facadeMat);
        sbFrame.position.set(0, topY + 1.1, backZ + roofDepth - 1.4);
        stand.add(sbFrame);

        const sbScreen = new THREE.Mesh(
          new THREE.PlaneGeometry(17.1, 4.1),
          new THREE.MeshBasicMaterial({ map: sbTex })
        );
        sbScreen.position.set(0, topY + 1.1, backZ + roofDepth - 0.92);
        stand.add(sbScreen);
      }

      this.group.add(stand);
    };

    const sideX = MATCH_PITCH.HALF_WIDTH + 9.2;
    const endZ = MATCH_PITCH.HALF_LENGTH + 9.5;
    buildTwoTierStand(-sideX, 0, Math.PI / 2, 112, homeCrowdMat, ledGlowMat, false);
    buildTwoTierStand(sideX, 0, -Math.PI / 2, 112, homeCrowdMat, ledGlowMat, false);
    buildTwoTierStand(0, -endZ, 0, 76, awayCrowdMat, awayLedMat, true);
    buildTwoTierStand(0, endZ, Math.PI, 76, homeCrowdMat, ledGlowMat, true);

    // ENCLOSED 4 CORNER BOWL GRANDSTANDS (eliminates empty corner gaps!)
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

    // TECHNICAL AREA TEAM DUGOUTS (West touchline)
    const dugoutGlass = new THREE.MeshStandardMaterial({
      color: 0xaad8ff,
      transparent: true,
      opacity: 0.42,
      roughness: 0.15,
    });
    const benchMat = new THREE.MeshStandardMaterial({ color: 0xff5a1f, roughness: 0.55 });
    for (const dz of [-12, 12]) {
      const dug = new THREE.Group();
      dug.position.set(-MATCH_PITCH.HALF_WIDTH - 4.2, 0, dz);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 9.5), roofMat);
      canopy.position.set(0, 2.15, 0);
      dug.add(canopy);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.15, 9.5), dugoutGlass);
      back.position.set(-1.05, 1.07, 0);
      dug.add(back);
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.48, 8.6), benchMat);
      bench.position.set(-0.35, 0.35, 0);
      dug.add(bench);
      this.group.add(dug);
    }
  }

  private buildFloodlights(): void {
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2f3842, roughness: 0.45, metalness: 0.6 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfffaf0,
      emissive: 0xffe6ad,
      emissiveIntensity: 1.15,
      roughness: 0.18,
    });
    const x = MATCH_PITCH.HALF_WIDTH + 17.5;
    const z = MATCH_PITCH.HALF_LENGTH + 18.0;
    for (const [px, pz] of [
      [-x, -z],
      [x, -z],
      [-x, z],
      [x, z],
    ]) {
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

      this.group.add(grp);
    }
  }

  update(dt: number, elapsed: number): void {
    for (let i = 0; i < this.flags.length; i++) {
      this.flags[i].rotation.y = Math.sin(elapsed * 3.1 + i * 1.4) * 0.22;
    }

    // Subtle celebratory net bulge pulse when a goal hits
    const pulseNet = (key: 'north' | 'south', mesh: THREE.Mesh, dir: number) => {
      if (this.netFlashTimers[key] > 0) {
        this.netFlashTimers[key] = Math.max(0, this.netFlashTimers[key] - dt);
        const s = Math.sin(this.netFlashTimers[key] * 18) * 0.28 * (this.netFlashTimers[key] / 0.7);
        mesh.position.z =
          (key === 'north' ? MATCH_PITCH.MIN_Z - GOAL.DEPTH : MATCH_PITCH.MAX_Z + GOAL.DEPTH) +
          dir * Math.abs(s);
      } else {
        mesh.position.z = key === 'north' ? MATCH_PITCH.MIN_Z - GOAL.DEPTH : MATCH_PITCH.MAX_Z + GOAL.DEPTH;
      }
    };
    pulseNet('north', this.northBackNet, -1);
    pulseNet('south', this.southBackNet, 1);
  }
}
