import * as THREE from 'three';
import { BALL, GOAL, MATCH_PITCH, PLAYER } from '../core/constants';
import { HOME_433 } from '../data/formations';
import {
  buildClubFormation,
  getClubById,
  resolveTeamKits,
  type RealClub,
} from '../data/realTeams';
import type { SoccerBall } from '../entities/ball';
import type { PlayerController } from '../entities/player';
import { createTeamKitMats, MatchAIPlayer } from '../entities/matchPlayer';
import { MatchStadium } from '../world/matchPitch';

export interface MatchTickOutcome {
  toast?: { msg: string; tone: 'good' | 'warn' | 'info'; dur?: number };
  goal?: { scoredBy: 'home' | 'away'; scoredByUser?: boolean; speedKmh: number; distanceM: number };
  finished?: boolean;
  kickSound?: { power: number; isPass: boolean };
  whistle?: 'start' | 'goal' | 'complete';
  dribbleTouch?: number;
  dispossessed?: 'tackle' | 'intercept';
  wonBall?: boolean;
  possession?: 'user' | 'home' | 'away' | 'loose';
  threatDist?: number;
}

/**
 * Orchestrates the full-size 105m x 68m 11v11 football match with REAL clubs & players:
 * - Builds both Home & Away 4-3-3 Starting XIs from FC27 dataset (K League 1 + global leagues)
 * - Applies authentic club kits (auto contrast fallback if jerseys clash)
 * - Uses real pace/shooting/passing attributes + crisp floating player nameplates
 * - Exclusive carrier possession, hard player separation, strict dual-goal check
 */
export class MatchModeSystem {
  readonly stadium = new MatchStadium();
  readonly group = new THREE.Group();
  readonly homeAI: MatchAIPlayer[] = [];
  readonly awayAI: MatchAIPlayer[] = [];
  readonly allAI: MatchAIPlayer[] = [];

  active = false;
  isLeagueMatch = false;
  homeScore = 0;
  awayScore = 0;
  userGoals = 0;
  durationSec = 180; // crisp 3-minute playable match
  timeRemainingSec = 180;
  finished = false;
  private lastKickByUser = false;

  homeClub: RealClub = getClubById('K League 1::Ulsan HD FC');
  awayClub: RealClub = getClubById('K League 1::Jeonbuk Hyundai');
  homeColorCss = this.homeClub.kit.jersey;
  awayColorCss = this.awayClub.kit.jersey;

  private callPassTimer = 0;
  private lastPasser: MatchAIPlayer | null = null;
  private kickoffFreezeTimer = 0;
  private kickoffPending = false;
  private kickoffTaker: MatchAIPlayer | null = null;
  private goalKick: {
    side: 'home' | 'away';
    timer: number;
    spotX: number;
    spotZ: number;
    gk: MatchAIPlayer;
  } | null = null;
  private throwIn: {
    side: 'home' | 'away';
    timer: number;
    spotX: number;
    spotZ: number;
    taker: MatchAIPlayer;
  } | null = null;
  private lastTouchTeam: 'home' | 'away' = 'home';
  private setPieceProtectTimer = 0;
  private lastOutCooldown = 0;
  private currentCarrier: MatchAIPlayer | 'user' | null = null;
  private possessionTeam: 'home' | 'away' | null = null;
  private carrierLockTimer = 0;
  private userDispossessCooldown = 0;
  private userPossessGrace = 0;
  private lastUserTouchTimer = 0;
  private lastThreatDist = 99;
  private readonly prevBallPos = new THREE.Vector3();

  private userSlotId = 'h_st';
  private readonly homeGroup = new THREE.Group();
  private readonly awayGroup = new THREE.Group();

  isSetPieceLocked(): boolean {
    return this.goalKick !== null || this.throwIn !== null || this.kickoffPending || this.kickoffFreezeTimer > 0;
  }

  constructor() {
    this.group.add(this.stadium.group);
    this.group.add(this.homeGroup);
    this.group.add(this.awayGroup);

    this.rebuildTeams('h_st', this.homeClub.id, this.awayClub.id);
    this.group.visible = false;
  }

  getPossessionLabel(): 'user' | 'home' | 'away' | 'loose' {
    if (this.currentCarrier === 'user') return 'user';
    if (this.possessionTeam === 'home') return 'home';
    if (this.possessionTeam === 'away') return 'away';
    return 'loose';
  }

  private lastOwnerName: string | null = null;
  private lastOwnerOvr: number | null = null;

  getCarrierInfo(): { name: string | null; ovr: number | null } {
    if (this.currentCarrier && this.currentCarrier !== 'user') {
      this.lastOwnerName = this.currentCarrier.slot.playerName ?? null;
      this.lastOwnerOvr = this.currentCarrier.slot.ovr ?? null;
      return { name: this.lastOwnerName, ovr: this.lastOwnerOvr };
    }
    if (this.currentCarrier === null && this.possessionTeam !== null) {
      return { name: this.lastOwnerName, ovr: this.lastOwnerOvr };
    }
    return { name: null, ovr: null };
  }

  getThreatDist(): number {
    return this.lastThreatDist;
  }

  private numToCss(hex: number): string {
    return '#' + hex.toString(16).padStart(6, '0');
  }

  private rebuildTeams(userSlotId: string, homeClubId: string, awayClubId: string): void {
    this.userSlotId = userSlotId;
    this.homeClub = getClubById(homeClubId);
    this.awayClub = getClubById(awayClubId);

    const kits = resolveTeamKits(this.homeClub, this.awayClub);
    this.homeColorCss = this.numToCss(kits.home.jersey);
    this.awayColorCss = this.numToCss(kits.away.jersey);
    const homeMats = createTeamKitMats(kits.home);
    const awayMats = createTeamKitMats(kits.away);

    const homeSlots = buildClubFormation(this.homeClub, 'home', kits.home);
    const awaySlots = buildClubFormation(this.awayClub, 'away', kits.away);

    while (this.homeGroup.children.length > 0) {
      this.homeGroup.remove(this.homeGroup.children[0]);
    }
    while (this.awayGroup.children.length > 0) {
      this.awayGroup.remove(this.awayGroup.children[0]);
    }
    this.homeAI.length = 0;
    this.awayAI.length = 0;
    this.allAI.length = 0;

    for (const slot of homeSlots) {
      if (slot.id === userSlotId) continue; // human player replaces this slot!
      const p = new MatchAIPlayer(slot, homeMats);
      this.homeAI.push(p);
      this.allAI.push(p);
      this.homeGroup.add(p.group);
    }
    for (const slot of awaySlots) {
      const p = new MatchAIPlayer(slot, awayMats);
      this.awayAI.push(p);
      this.allAI.push(p);
      this.awayGroup.add(p.group);
    }
  }

  startMatch(
    player: PlayerController,
    ball: SoccerBall,
    userSlotId = 'h_st',
    homeClubId = this.homeClub.id,
    awayClubId = this.awayClub.id,
    isLeagueMatch = false
  ): void {
    this.rebuildTeams(userSlotId, homeClubId, awayClubId);
    this.active = true;
    this.isLeagueMatch = isLeagueMatch;
    this.group.visible = true;
    this.homeScore = 0;
    this.awayScore = 0;
    this.userGoals = 0;
    this.lastKickByUser = false;
    this.timeRemainingSec = this.durationSec;
    this.finished = false;
    this.callPassTimer = 0;
    this.lastOutCooldown = 0;
    this.resetKickoff(player, ball);
  }

  stopMatch(): void {
    this.active = false;
    this.group.visible = false;
  }

  resetKickoff(player: PlayerController, ball: SoccerBall): void {
    for (const ai of this.allAI) {
      ai.reset();
    }
    const mySlot = HOME_433.find((s) => s.id === this.userSlotId) ?? HOME_433[9];
    // Pick a Home outfield kickoff taker to ALWAYS start play with a clean ground pass!
    const taker =
      this.homeAI.find((p) => p.slot.role === 'FW') ??
      this.homeAI.find((p) => p.slot.role === 'MF') ??
      this.homeAI[0] ??
      null;
    if (taker) {
      taker.pos.set(0, 0, 0.95);
      taker.vel.set(0, 0, 0);
      taker.group.position.copy(taker.pos);
    }

    // User starts slightly back/side ready to receive the kickoff pass cleanly!
    if (mySlot.id === 'h_st') {
      player.reset(2.4, 3.6, 0.35, -0.18);
    } else {
      player.reset(mySlot.x * 0.72, Math.max(3.2, mySlot.z), 0, -0.18);
    }

    // Keep all Away players strictly on their own half before kickoff pass
    for (const opp of this.awayAI) {
      if (opp.pos.z > -1.5) {
        opp.pos.z = -1.5;
        opp.group.position.copy(opp.pos);
      }
    }

    ball.reset(0, 0);
    this.prevBallPos.copy(ball.pos);
    this.kickoffFreezeTimer = 0.55;
    this.kickoffPending = taker !== null;
    this.kickoffTaker = taker;
    this.goalKick = null;
    this.throwIn = null;
    this.lastTouchTeam = 'home';
    this.setPieceProtectTimer = 0;
    this.currentCarrier = null;
    this.possessionTeam = null;
    this.lastOwnerName = null;
    this.lastOwnerOvr = null;
    this.lastKickByUser = false;
    this.carrierLockTimer = 0;
    this.userDispossessCooldown = 0;
    this.userPossessGrace = 0;
    this.lastUserTouchTimer = 0;
    this.lastThreatDist = 99;
  }

  callForPass(): void {
    this.callPassTimer = 4.0;
  }

  notifyUserKick(): void {
    if (this.currentCarrier === 'user') {
      this.currentCarrier = null;
    }
    this.lastKickByUser = true;
    this.lastTouchTeam = 'home';
    this.lastUserTouchTimer = 2.6;
    this.userDispossessCooldown = Math.max(this.userDispossessCooldown, 0.2);
  }

  /** Stuns nearby Away opponents when user performs a skill move */
  notifyUserSkillMove(playerX: number, playerZ: number): number {
    this.userPossessGrace = Math.max(this.userPossessGrace, 0.85);
    let fooled = 0;
    for (const opp of this.awayAI) {
      if (opp.slot.role === 'GK') continue;
      if (Math.hypot(opp.pos.x - playerX, opp.pos.z - playerZ) <= 5.4 && !opp.isStunned) {
        opp.stun(1.25);
        fooled += 1;
      }
    }
    return fooled;
  }

  getRadarPlayers(): Array<{ x: number; z: number; team: 'home' | 'away'; isGk: boolean }> {
    return this.allAI.map((p) => ({
      x: p.pos.x,
      z: p.pos.z,
      team: p.slot.team,
      isGk: p.slot.role === 'GK',
    }));
  }

  update(
    dt: number,
    elapsed: number,
    player: PlayerController,
    ball: SoccerBall,
    dribbleStat: number,
    skillOverridingBall: boolean
  ): MatchTickOutcome {
    const out: MatchTickOutcome = {};
    this.stadium.update(dt, elapsed);

    if (!this.active || this.finished) return out;

    if (this.callPassTimer > 0) this.callPassTimer = Math.max(0, this.callPassTimer - dt);
    if (this.kickoffFreezeTimer > 0) this.kickoffFreezeTimer = Math.max(0, this.kickoffFreezeTimer - dt);
    if (this.setPieceProtectTimer > 0) this.setPieceProtectTimer = Math.max(0, this.setPieceProtectTimer - dt);
    if (this.lastOutCooldown > 0) this.lastOutCooldown = Math.max(0, this.lastOutCooldown - dt);
    if (this.carrierLockTimer > 0) this.carrierLockTimer = Math.max(0, this.carrierLockTimer - dt);
    if (this.userDispossessCooldown > 0) this.userDispossessCooldown = Math.max(0, this.userDispossessCooldown - dt);
    if (this.userPossessGrace > 0) this.userPossessGrace = Math.max(0, this.userPossessGrace - dt);
    if (this.lastUserTouchTimer > 0) this.lastUserTouchTimer = Math.max(0, this.lastUserTouchTimer - dt);

    // Match clock
    this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt);
    if (this.timeRemainingSec === 0) {
      this.finished = true;
      out.finished = true;
      out.whistle = 'complete';
      return out;
    }

    // Clamp human player inside full 105x68m pitch + apron
    player.pos.x = Math.max(-MATCH_PITCH.HALF_WIDTH - 2, Math.min(MATCH_PITCH.HALF_WIDTH + 2, player.pos.x));
    player.pos.z = Math.max(-MATCH_PITCH.HALF_LENGTH - 2, Math.min(MATCH_PITCH.HALF_LENGTH + 2, player.pos.z));

    this.prevBallPos.copy(ball.pos);

    if (ball.kickCooldown > 0) ball.kickCooldown = Math.max(0, ball.kickCooldown - dt);
    if (ball.dribbleSoundCooldown > 0) ball.dribbleSoundCooldown = Math.max(0, ball.dribbleSoundCooldown - dt);

    // === 1. ACTIVE GOAL KICK PROTECTION (no stealing before GK takes it!) ===
    if (this.goalKick) {
      const gk = this.goalKick;
      gk.timer -= dt;
      ball.inControl = false;
      ball.pos.set(gk.spotX, BALL.RADIUS, gk.spotZ);
      ball.vel.set(0, 0, 0);
      ball.spin.set(0, 0, 0);
      this.currentCarrier = null;
      this.possessionTeam = gk.side;
      this.lastThreatDist = 99;

      const isNorth = gk.side === 'away';
      const boxEdgeZ = isNorth
        ? MATCH_PITCH.MIN_Z + MATCH_PITCH.PENALTY_BOX_DEPTH + 1.2
        : MATCH_PITCH.MAX_Z - MATCH_PITCH.PENALTY_BOX_DEPTH - 1.2;
      const gkStandZ = isNorth ? gk.spotZ - 0.9 : gk.spotZ + 0.9;
      gk.gk.pos.set(gk.spotX, 0, gkStandZ);
      gk.gk.vel.set(0, 0, 0);
      gk.gk.group.position.copy(gk.gk.pos);
      gk.gk.group.rotation.y = isNorth ? 0 : Math.PI;

      // Keep human user strictly outside the penalty box during an opponent's goal kick!
      if (isNorth && player.pos.z < boxEdgeZ && Math.abs(player.pos.x) < MATCH_PITCH.PENALTY_BOX_WIDTH * 0.5 + 1) {
        player.pos.z = boxEdgeZ;
        player.vel.z = Math.max(0, player.vel.z);
      } else if (!isNorth && player.pos.z > boxEdgeZ && Math.abs(player.pos.x) < MATCH_PITCH.PENALTY_BOX_WIDTH * 0.5 + 1) {
        player.pos.z = boxEdgeZ;
        player.vel.z = Math.min(0, player.vel.z);
      }

      // Also push opposing AI players cleanly outside the penalty box
      const opps = isNorth ? this.homeAI : this.awayAI;
      for (const op of opps) {
        if (op.slot.role === 'GK') continue;
        if (Math.abs(op.pos.x) < MATCH_PITCH.PENALTY_BOX_WIDTH * 0.5 + 1) {
          if (isNorth && op.pos.z < boxEdgeZ) op.pos.z = boxEdgeZ;
          if (!isNorth && op.pos.z > boxEdgeZ) op.pos.z = boxEdgeZ;
          op.group.position.copy(op.pos);
        }
      }

      if (gk.timer <= 0) {
        const mates = (isNorth ? this.awayAI : this.homeAI).filter(
          (p) => p.slot.role === 'MF' || p.slot.role === 'DF'
        );
        const wideTarget =
          mates.sort((a, b) => Math.abs(b.pos.x) - Math.abs(a.pos.x))[Math.random() < 0.5 ? 0 : Math.min(1, mates.length - 1)] ?? null;
        const outward = isNorth ? 1 : -1;
        let dirX = (Math.random() - 0.5) * 0.55;
        let dirZ = outward;
        let power = 24.5;
        let lift = 7.8;
        if (wideTarget) {
          const dx = wideTarget.pos.x - gk.spotX;
          const dz = wideTarget.pos.z - gk.spotZ;
          const d = Math.hypot(dx, dz) || 1;
          dirX = dx / d;
          dirZ = dz / d;
          power = Math.max(19.5, Math.min(26.5, d * 0.85));
          lift = d > 22 ? 5.6 : 3.9;
        }
        ball.kick(dirX, dirZ, power, lift, ball.pos, false, elapsed, 0);
        gk.gk.setActionCooldown(0.65);
        this.lastTouchTeam = gk.side;
        this.setPieceProtectTimer = 0.45;
        this.goalKick = null;
        this.lastOutCooldown = 1.0;
        out.kickSound = { power: 0.72, isPass: false };
        out.toast = {
          msg: isNorth ? '상대 골킥!' : '우리 팀 골킥!',
          tone: 'info',
          dur: 1.0,
        };
      }
      out.possession = this.getPossessionLabel();
      out.threatDist = this.lastThreatDist;
      return out;
    }

    // === 1B. ACTIVE THROW-IN PROTECTION (overhead hold -> real two-handed throw-in!) ===
    if (this.throwIn) {
      const ti = this.throwIn;
      ti.timer -= dt;
      ball.inControl = false;
      ball.vel.set(0, 0, 0);
      ball.spin.set(0, 0, 0);
      this.currentCarrier = null;
      this.possessionTeam = ti.side;
      this.lastThreatDist = 99;

      const sideSign = Math.sign(ti.spotX) || 1;
      const inwardX = -sideSign;
      ti.taker.pos.set(ti.spotX, 0, ti.spotZ);
      ti.taker.vel.set(0, 0, 0);
      ti.taker.group.position.copy(ti.taker.pos);
      ti.taker.group.rotation.y = Math.atan2(inwardX, 0);
      // Hold ball visibly overhead before throwing!
      ball.pos.set(ti.spotX + inwardX * 0.25, 2.02, ti.spotZ);

      // Keep opposing players back (~4.5m) from the touchline thrower
      const opps = ti.side === 'home' ? this.awayAI : this.homeAI;
      for (const op of opps) {
        if (op.slot.role === 'GK') continue;
        const dx = op.pos.x - ti.spotX;
        const dz = op.pos.z - ti.spotZ;
        const d = Math.hypot(dx, dz);
        if (d < 4.5) {
          const push = 4.5 - d;
          const nx = d > 0.01 ? dx / d : inwardX;
          const nz = d > 0.01 ? dz / d : 0;
          op.pos.x += nx * push;
          op.pos.z += nz * push;
          op.group.position.copy(op.pos);
        }
      }
      if (ti.side === 'away') {
        const dx = player.pos.x - ti.spotX;
        const dz = player.pos.z - ti.spotZ;
        const d = Math.hypot(dx, dz);
        if (d < 4.2) {
          const push = 4.2 - d;
          const nx = d > 0.01 ? dx / d : inwardX;
          const nz = d > 0.01 ? dz / d : 0;
          player.pos.x += nx * push;
          player.pos.z += nz * push;
        }
      }

      if (ti.timer <= 0) {
        // Pick an open nearby teammate (prefer human user if close & on Home team!)
        const mates = (ti.side === 'home' ? this.homeAI : this.awayAI).filter(
          (p) => p !== ti.taker && p.slot.role !== 'GK'
        );
        let targetX = ti.spotX + inwardX * 10;
        let targetZ = ti.spotZ;
        const userDist = Math.hypot(player.pos.x - ti.spotX, player.pos.z - ti.spotZ);
        if (ti.side === 'home' && userDist >= 3.5 && userDist <= 18) {
          targetX = player.pos.x;
          targetZ = player.pos.z;
        } else if (mates.length > 0) {
          const nearestMate = mates.sort(
            (a, b) =>
              Math.hypot(a.pos.x - ti.spotX, a.pos.z - ti.spotZ) -
              Math.hypot(b.pos.x - ti.spotX, b.pos.z - ti.spotZ)
          )[0];
          targetX = nearestMate.pos.x;
          targetZ = nearestMate.pos.z;
        }

        const dx = targetX - ball.pos.x;
        const dz = targetZ - ball.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        const throwSpeed = Math.max(12.5, Math.min(16.8, d * 1.15));
        const throwLift = 3.2;
        ball.kick(dx / d, dz / d, throwSpeed, throwLift, ball.pos, false, elapsed, 0);
        ti.taker.setActionCooldown(0.65);
        this.lastTouchTeam = ti.side;
        this.lastPasser = ti.taker;
        this.setPieceProtectTimer = 0.28;
        this.throwIn = null;
        this.lastOutCooldown = 0.9;
        out.kickSound = { power: 0.25, isPass: true };
        out.toast = {
          msg: ti.side === 'home' ? '우리 팀 스로인!' : '상대 스로인!',
          tone: ti.side === 'home' ? 'good' : 'info',
          dur: 1.0,
        };
      }
      out.possession = this.getPossessionLabel();
      out.threatDist = this.lastThreatDist;
      return out;
    }

    // === 2. MANDATORY KICKOFF PASS (always opens play with a crisp ground pass!) ===
    if (this.kickoffPending) {
      ball.inControl = false;
      ball.pos.set(0, BALL.RADIUS, 0);
      ball.vel.set(0, 0, 0);
      this.currentCarrier = null;
      this.possessionTeam = 'home';

      // Keep everyone onside/out of center circle steal range before kickoff pass
      for (const opp of this.awayAI) {
        if (opp.pos.z > -1.5) {
          opp.pos.z = -1.5;
          opp.group.position.copy(opp.pos);
        }
      }
      if (player.pos.z < 1.8) {
        player.pos.z = 1.8;
      }

      if (this.kickoffFreezeTimer <= 0 && this.kickoffTaker) {
        const taker = this.kickoffTaker;
        const mySlot = HOME_433.find((s) => s.id === this.userSlotId) ?? HOME_433[9];
        const passToUser = mySlot.role === 'FW' || mySlot.role === 'MF';
        const fallbackMate =
          this.homeAI.find((p) => p !== taker && p.slot.role === 'MF') ??
          this.homeAI.find((p) => p !== taker && p.slot.role !== 'GK') ??
          null;
        const tx = passToUser || !fallbackMate ? player.pos.x + player.vel.x * 0.15 : fallbackMate.pos.x;
        const tz = passToUser || !fallbackMate ? player.pos.z + player.vel.z * 0.15 : fallbackMate.pos.z;
        const dx = tx - ball.pos.x;
        const dz = tz - ball.pos.z;
        const d = Math.hypot(dx, dz) || 1;
        const speed = Math.min(24.0, Math.max(18.5, d * 2.5));
        ball.kick(dx / d, dz / d, speed, 0.22, ball.pos, false, elapsed, 0);
        taker.setActionCooldown(0.65);
        this.kickoffPending = false;
        this.kickoffTaker = null;
        this.setPieceProtectTimer = 0.25;
        this.lastKickByUser = false;
        out.kickSound = { power: 0.42, isPass: true };
        out.toast = { msg: '킥오프 패스!', tone: 'good', dur: 0.95 };
      }
      out.possession = this.getPossessionLabel();
      out.threatDist = 99;
      return out;
    }

    const dxToBall = ball.pos.x - player.pos.x;
    const dzToBall = ball.pos.z - player.pos.z;
    const distXZ = Math.hypot(dxToBall, dzToBall);

    // Clear stale carrier if ball flew away, bounced high, or carrier just kicked/stunned
    if (this.currentCarrier && this.currentCarrier !== 'user') {
      const c = this.currentCarrier;
      const cd = Math.hypot(c.pos.x - ball.pos.x, c.pos.z - ball.pos.z);
      if (c.isStunned || c.hasActionCooldown || cd > 2.4 || ball.pos.y > 1.35 || ball.kickCooldown > 0.08) {
        this.currentCarrier = null;
      }
    } else if (this.currentCarrier === 'user') {
      if (distXZ > 2.65 || ball.pos.y > 1.35 || ball.kickCooldown > 0.08) {
        this.currentCarrier = null;
      }
    }

    // Track closest active Away defender threatening the ball
    let closestAwayThreat: MatchAIPlayer | null = null;
    let closestAwayThreatDist = 99;
    for (const opp of this.awayAI) {
      if (opp.slot.role === 'GK' || opp.isStunned) continue;
      const d = Math.hypot(opp.pos.x - ball.pos.x, opp.pos.z - ball.pos.z);
      if (d < closestAwayThreatDist) {
        closestAwayThreatDist = d;
        closestAwayThreat = opp;
      }
    }
    this.lastThreatDist = closestAwayThreatDist;

    // Responsive first-person dribble magnet for user (NEVER runs during dispossess cooldown or while opponent owns ball!)
    const userCanMagnet =
      this.userDispossessCooldown <= 0 &&
      (this.currentCarrier === 'user' || this.currentCarrier === null);
    ball.inControl =
      skillOverridingBall ||
      (userCanMagnet && distXZ <= BALL.CONTROL_RADIUS && ball.pos.y < 1.25);

    if (!skillOverridingBall && userCanMagnet && ball.kickCooldown <= 0 && ball.pos.y < 1.15) {
      const pSpeed = Math.hypot(player.vel.x, player.vel.z);
      if (distXZ <= BALL.CONTROL_RADIUS && pSpeed > 0.25) {
        const moveDirX = player.vel.x / pSpeed;
        const moveDirZ = player.vel.z / pSpeed;
        const lookDirX = -Math.sin(player.yaw);
        const lookDirZ = -Math.cos(player.yaw);
        let tX = moveDirX;
        let tZ = moveDirZ;
        if (moveDirX * lookDirX + moveDirZ * lookDirZ > 0.25) {
          tX = moveDirX * 0.65 + lookDirX * 0.35;
          tZ = moveDirZ * 0.65 + lookDirZ * 0.35;
          const l = Math.hypot(tX, tZ) || 1;
          tX /= l;
          tZ /= l;
        }
        const lead = player.isSprinting ? BALL.DRIBBLE_LEAD_SPRINT : BALL.DRIBBLE_LEAD;
        // Tangible dribble growth: 60 = 9.4, 80 = 13.6, 95 = 16.8!
        const tightness = 7.4 + Math.max(0, dribbleStat - 50) * 0.21;
        ball.vel.x += (player.vel.x * 0.98 + (player.pos.x + tX * lead - ball.pos.x) * tightness - ball.vel.x) * Math.min(1, dt * 13);
        ball.vel.z += (player.vel.z * 0.98 + (player.pos.z + tZ * lead - ball.pos.z) * tightness - ball.vel.z) * Math.min(1, dt * 13);
        this.lastUserTouchTimer = 2.6;
        if (ball.dribbleSoundCooldown <= 0 && pSpeed > 1.2) {
          out.dribbleTouch = pSpeed;
          ball.dribbleSoundCooldown = player.isSprinting ? 0.3 : 0.42;
        }
      } else if (distXZ < PLAYER.RADIUS + BALL.RADIUS + 0.08 && distXZ > 0.001) {
        const nx = dxToBall / distXZ;
        const nz = dzToBall / distXZ;
        ball.pos.x = player.pos.x + nx * (PLAYER.RADIUS + BALL.RADIUS + 0.08);
        ball.pos.z = player.pos.z + nz * (PLAYER.RADIUS + BALL.RADIUS + 0.08);
        ball.vel.x = Math.max(ball.vel.x, player.vel.x) * 0.82 + nx * 1.4;
        ball.vel.z = Math.max(ball.vel.z, player.vel.z) * 0.82 + nz * 1.4;
      }
    }

    // Ball integration (gravity, realistic Magnus curve, drag, bounce)
    if (!skillOverridingBall) {
      ball.vel.y -= BALL.GRAVITY * dt;
      if (Math.abs(ball.spin.y) > 0.25) {
        const airBoost = ball.pos.y > BALL.RADIUS + 0.03 ? 1.0 : 0.28;
        const curveAccel = ball.spin.y * 0.028 * airBoost;
        ball.vel.x += ball.vel.z * curveAccel * dt;
        ball.vel.z += -ball.vel.x * curveAccel * dt;
        ball.spin.y *= Math.max(0, 1 - dt * 0.58);
      }
      const airFactor = Math.max(0, 1 - BALL.AIR_DRAG * dt);
      ball.vel.x *= airFactor;
      ball.vel.z *= airFactor;
      const spd = ball.vel.length();
      if (spd > BALL.MAX_SPEED) ball.vel.multiplyScalar(BALL.MAX_SPEED / spd);
      ball.pos.addScaledVector(ball.vel, dt);
    }

    if (ball.pos.y <= BALL.RADIUS) {
      ball.pos.y = BALL.RADIUS;
      ball.vel.y = ball.vel.y < -BALL.MIN_BOUNCE_VEL ? -ball.vel.y * BALL.RESTITUTION : 0;
      const fr = Math.max(0, 1 - BALL.GROUND_FRICTION * dt);
      ball.vel.x *= fr;
      ball.vel.z *= fr;
      ball.spin.y *= fr;
    }

    // Both goal frames collision
    this.collideGoalFrame(ball, MATCH_PITCH.MIN_Z);
    this.collideGoalFrame(ball, MATCH_PITCH.MAX_Z);

    // === EXCLUSIVE POSSESSION & TACKLE RESOLUTION (zero ping-pong loops!) ===
    const postDistXZ = Math.hypot(ball.pos.x - player.pos.x, ball.pos.z - player.pos.z);

    let closestAI: MatchAIPlayer | null = null;
    let closestAIDist = 999;
    for (const ai of this.allAI) {
      if (ai.slot.role === 'GK' || !ai.canTackle) continue;
      const d = Math.hypot(ai.pos.x - ball.pos.x, ai.pos.z - ball.pos.z);
      if (d < closestAIDist) {
        closestAIDist = d;
        closestAI = ai;
      }
    }

    // A. Claim loose ball if nobody owns it right now (user gets chest/foot receive up to 2.55m!)
    if (this.currentCarrier === null && ball.kickCooldown <= 0 && this.setPieceProtectTimer <= 0) {
      if (this.userDispossessCooldown <= 0 && postDistXZ < 2.6 && ball.pos.y < 2.55) {
        const isAerialTrap = ball.pos.y >= 1.25;
        this.currentCarrier = 'user';
        this.possessionTeam = 'home';
        this.lastTouchTeam = 'home';
        this.userPossessGrace = 0.8;
        this.lastUserTouchTimer = 2.8;
        if (isAerialTrap) {
          const lookX = -Math.sin(player.yaw);
          const lookZ = -Math.cos(player.yaw);
          ball.pos.x = player.pos.x + lookX * 0.95;
          ball.pos.z = player.pos.z + lookZ * 0.95;
          ball.pos.y = Math.min(ball.pos.y, 1.35);
          ball.vel.set(player.vel.x * 0.72 + lookX * 1.4, -1.8, player.vel.z * 0.72 + lookZ * 1.4);
          ball.spin.set(0, 0, 0);
          out.toast = { msg: '가슴 트래핑!', tone: 'good', dur: 0.9 };
        }
      } else if (closestAI && closestAIDist < 1.55 && ball.pos.y < 1.15) {
        const wasUserPass = this.lastUserTouchTimer > 0 && closestAI.slot.team === 'away';
        this.currentCarrier = closestAI;
        this.possessionTeam = closestAI.slot.team;
        this.lastTouchTeam = closestAI.slot.team;
        this.carrierLockTimer = 0.72;
        closestAI.onWonTackle(0.18);
        if (wasUserPass) {
          this.lastUserTouchTimer = 0;
          out.dispossessed = 'intercept';
        }
      }
    } else if (this.currentCarrier === 'user') {
      // B. User currently carries the ball: dribble stat visibly shields against tackles!
      // 60 DRI = 0.85m, 80 DRI = 0.67m, 95 DRI = 0.54m!
      const dribbleShield = Math.max(0, (dribbleStat - 60) * 0.009);
      const tackleReach = Math.max(
        0.52,
        Math.min(0.88, 0.85 - dribbleShield - (player.isSprinting ? 0.04 : 0))
      );
      if (
        !skillOverridingBall &&
        this.userPossessGrace <= 0 &&
        ball.kickCooldown <= 0 &&
        ball.pos.y < 1.05 &&
        closestAwayThreat &&
        closestAwayThreat.canTackle &&
        closestAwayThreatDist < tackleReach
      ) {
        // Opponent cleanly wins the ball from user!
        this.currentCarrier = closestAwayThreat;
        this.possessionTeam = 'away';
        this.carrierLockTimer = 0.95;
        this.userDispossessCooldown = 0.95;
        this.lastUserTouchTimer = 0;
        closestAwayThreat.onWonTackle(0.28);

        // Knock the ball slightly toward Away's attack direction (+Z) and push tackler clear
        const awayDirX = closestAwayThreat.pos.x - player.pos.x;
        const awayDirZ = Math.max(0.4, closestAwayThreat.pos.z - player.pos.z);
        const al = Math.hypot(awayDirX, awayDirZ) || 1;
        ball.pos.x = closestAwayThreat.pos.x + (awayDirX / al) * 0.75;
        ball.pos.z = closestAwayThreat.pos.z + 0.85;
        ball.vel.set((awayDirX / al) * 3.8, 0.35, 5.2);
        ball.kickCooldown = 0.14;
        out.dispossessed = 'tackle';
      } else {
        this.lastUserTouchTimer = 2.6;
      }
    } else if (this.currentCarrier !== null) {
      const carrier = this.currentCarrier;
      // C. Human user takes over smoothly from a Home teammate OR tackles an Away carrier (respecting lock timer!)
      const canStealAway =
        carrier.slot.team === 'away' && this.carrierLockTimer <= 0 && postDistXZ < 1.28;
      const canTakeTeammate =
        carrier.slot.team === 'home' && postDistXZ < 1.35;
      if (
        this.userDispossessCooldown <= 0 &&
        ball.kickCooldown <= 0 &&
        ball.pos.y < 1.2 &&
        (canTakeTeammate || canStealAway)
      ) {
        const stoleFromAway = carrier.slot.team === 'away';
        carrier.onDispossessed(player.pos.x, player.pos.z, stoleFromAway ? 1.25 : 0.7);
        this.currentCarrier = 'user';
        this.possessionTeam = 'home';
        this.userPossessGrace = 0.8;
        this.lastUserTouchTimer = 2.8;
        if (stoleFromAway) {
          out.wonBall = true;
        }
      } else if (this.carrierLockTimer <= 0 && ball.kickCooldown <= 0 && ball.pos.y < 1.15) {
        // D. AI vs AI clean tackle: reachable past the 1.08m body separation while cooldowns prevent any loop-steal!
        const oppTeam = carrier.slot.team === 'home' ? this.awayAI : this.homeAI;
        const isHomeStealing = carrier.slot.team === 'away';
        let tackler: MatchAIPlayer | null = null;
        let tacklerDist = isHomeStealing ? 1.38 : 1.18;
        for (const opp of oppTeam) {
          if (opp.slot.role === 'GK' || !opp.canTackle) continue;
          const d = Math.hypot(opp.pos.x - ball.pos.x, opp.pos.z - ball.pos.z);
          if (d < tacklerDist) {
            tacklerDist = d;
            tackler = opp;
          }
        }
        if (tackler) {
          const attackDir = tackler.slot.team === 'home' ? -1 : 1;
          carrier.onDispossessed(tackler.pos.x, tackler.pos.z, 1.35);
          tackler.onWonTackle(0.32);
          this.currentCarrier = tackler;
          this.possessionTeam = tackler.slot.team;
          this.carrierLockTimer = 0.95;
          // Nudge ball cleanly ahead of tackler so possession resolves decisively!
          ball.pos.x = tackler.pos.x;
          ball.pos.z = tackler.pos.z + attackDir * 0.85;
          ball.vel.set(tackler.vel.x * 0.35, 0.2, attackDir * 4.2);
          ball.kickCooldown = 0.14;
          if (isHomeStealing) {
            out.wonBall = true;
            const who = tackler.slot.playerName ? `${tackler.slot.playerName} ` : '우리 팀 ';
            out.toast = { msg: `${who}볼 탈취!`, tone: 'good', dur: 1.2 };
          }
        }
      }
    }

    const userHasBall = this.currentCarrier === 'user';
    const ballCarrier = this.currentCarrier;
    const possession = this.currentCarrier
      ? this.currentCarrier === 'user'
        ? 'home'
        : this.currentCarrier.slot.team
      : null;

    // Update 21 AI players with structured Press / Cover / Shape roles (preferring players off tackle cooldown!)
    if (this.kickoffFreezeTimer <= 0) {
      const sortByBall = (arr: MatchAIPlayer[]) =>
        arr
          .filter((p) => p.slot.role !== 'GK' && !p.isStunned)
          .sort((a, b) => Math.hypot(a.pos.x - ball.pos.x, a.pos.z - ball.pos.z) - Math.hypot(b.pos.x - ball.pos.x, b.pos.z - ball.pos.z));
      const homeSorted = sortByBall(this.homeAI);
      const awaySorted = sortByBall(this.awayAI);
      const homeReady = homeSorted.filter((p) => p.canTackle);
      const awayReady = awaySorted.filter((p) => p.canTackle);

      const homePresser = possession === 'home' ? null : (homeReady[0] ?? homeSorted[0] ?? null);
      const homeCover =
        possession === 'home'
          ? null
          : (homeReady.find((p) => p !== homePresser) ?? homeSorted.find((p) => p !== homePresser) ?? null);
      const awayPresser = awayReady[0] ?? awaySorted[0] ?? null;
      const awayCover =
        awayReady.find((p) => p !== awayPresser) ?? awaySorted.find((p) => p !== awayPresser) ?? null;

      // Pick dangerous attacker to mark for cover defender
      const homeMarkTarget =
        awaySorted[0] && awaySorted[0].pos.z > 0
          ? { x: awaySorted[0].pos.x, z: awaySorted[0].pos.z }
          : null;
      const awayMarkTarget = userHasBall
        ? { x: homeSorted[0]?.pos.x ?? -10, z: homeSorted[0]?.pos.z ?? 0 }
        : { x: player.pos.x, z: player.pos.z }; // shadow YOU tightly!

      for (const ai of this.allAI) {
        let role: 'press' | 'cover' | 'shape' = 'shape';
        let markTarget: { x: number; z: number } | null = null;

        if (ai.slot.team === 'home') {
          if (ai === homePresser && !userHasBall) role = 'press';
          else if (ai === homeCover) {
            role = 'cover';
            markTarget = homeMarkTarget;
          }
        } else {
          if (ai === awayPresser) role = 'press';
          else if (ai === awayCover) {
            role = 'cover';
            markTarget = awayMarkTarget;
          }
        }

        const ev = ai.update(dt, elapsed, ball, {
          possession,
          ballCarrier,
          userPos: player.pos,
          userVel: player.vel,
          userHasBall,
          homePlayers: this.homeAI,
          awayPlayers: this.awayAI,
          allPlayers: this.allAI,
          role,
          markTarget,
          userCalledPass: this.callPassTimer > 0,
          lastPasser: this.lastPasser,
          elapsedTotal: elapsed,
        });

        if (ev) {
          this.lastTouchTeam = ev.team;
          if (ev.kind === 'pass') {
            this.lastKickByUser = false;
            this.lastPasser = ai;
            if (this.currentCarrier === ai) this.currentCarrier = null;
            if (ev.team === 'home') {
              const passer = ai.slot.playerName ? `${ai.slot.playerName} ` : '동료 ';
              if (this.callPassTimer > 0) {
                this.callPassTimer = 0;
                out.toast = { msg: `${passer}${ev.isThrough ? '킬러 스루패스!' : '패스 연결!'}`, tone: 'good', dur: 1.2 };
              } else if (ev.isThrough && ev.toUser) {
                out.toast = { msg: `${passer}스루패스!`, tone: 'good', dur: 1.05 };
              }
            }
            out.kickSound = { power: 0.36, isPass: true };
          } else if (ev.kind === 'shot') {
            this.lastKickByUser = false;
            if (this.currentCarrier === ai) this.currentCarrier = null;
            out.kickSound = { power: 0.78, isPass: false };
          } else if (ev.kind === 'save') {
            this.lastKickByUser = false;
            this.currentCarrier = null;
            out.kickSound = { power: 0.7, isPass: false };
            const gkName = ai.slot.playerName ? `${ai.slot.playerName} ` : '';
            out.toast = {
              msg:
                ev.team === 'home'
                  ? `${gkName}슈퍼 세이브!`
                  : `${gkName}선방!`,
              tone: ev.team === 'home' ? 'good' : 'warn',
              dur: 1.35,
            };
          }
        }
      }

      // Hard physical body separation so NO two players ever overlap!
      this.resolvePlayerCollisions(player);
    }

    out.possession = this.getPossessionLabel();
    out.threatDist = this.lastThreatDist;

    // Strict dual-goal detection (NEVER triggers outside posts!)
    const scored = this.checkGoals(ball);
    if (scored) {
      const speedKmh = Math.max(18, Math.round((ball.lastKickSpeed || ball.vel.length()) * 3.6));
      const goalZ = scored === 'home' ? MATCH_PITCH.MIN_Z : MATCH_PITCH.MAX_Z;
      const distanceM = Math.max(
        1,
        Math.round(Math.hypot(goalZ - ball.lastKickOrigin.z, ball.pos.x - ball.lastKickOrigin.x) * 10) / 10
      );

      if (scored === 'home') {
        this.homeScore += 1;
        if (this.lastKickByUser) {
          this.userGoals += 1;
        }
        this.stadium.flashGoalNet('north');
      } else {
        this.awayScore += 1;
        this.stadium.flashGoalNet('south');
      }

      out.goal = {
        scoredBy: scored,
        scoredByUser: scored === 'home' && this.lastKickByUser,
        speedKmh,
        distanceM,
      };
      out.whistle = 'goal';
      this.resetKickoff(player, ball);
      return out;
    }

    // Out-of-bounds quick restart (touchlines & goal lines outside the posts!)
    if (this.lastOutCooldown <= 0) {
      const outX = Math.abs(ball.pos.x) > MATCH_PITCH.HALF_WIDTH + 0.6;
      const outZ = Math.abs(ball.pos.z) > MATCH_PITCH.HALF_LENGTH + 0.8;
      if (outX || outZ) {
        this.lastOutCooldown = 1.0;
        this.currentCarrier = null;
        this.possessionTeam = null;
        if (outX) {
          // Real protected throw-in awarded to the team that did NOT touch the ball last!
          const side: 'home' | 'away' = this.lastTouchTeam === 'home' ? 'away' : 'home';
          const sideSign = Math.sign(ball.pos.x) || 1;
          const spotX = sideSign * (MATCH_PITCH.HALF_WIDTH - 0.15);
          const spotZ = Math.max(-MATCH_PITCH.HALF_LENGTH + 3.0, Math.min(MATCH_PITCH.HALF_LENGTH - 3.0, ball.pos.z));
          const pool = (side === 'home' ? this.homeAI : this.awayAI).filter((p) => p.slot.role !== 'GK');
          const taker = pool.sort(
            (a, b) =>
              Math.hypot(a.pos.x - spotX, a.pos.z - spotZ) -
              Math.hypot(b.pos.x - spotX, b.pos.z - spotZ)
          )[0];
          if (taker) {
            this.throwIn = { side, timer: 0.95, spotX, spotZ, taker };
            this.possessionTeam = side;
            ball.pos.set(spotX - sideSign * 0.25, 2.02, spotZ);
            ball.vel.set(0, 0, 0);
            out.toast = {
              msg: side === 'home' ? '라인 아웃! 우리 팀 스로인 준비' : '라인 아웃! 상대 스로인 준비',
              tone: 'info',
              dur: 1.05,
            };
          } else {
            ball.pos.x = sideSign * (MATCH_PITCH.HALF_WIDTH - 2.2);
            ball.vel.set(0, 0, 0);
          }
        } else {
          // Protected goal kick setup (strictly NOT a goal, cannot be stolen before GK kicks!)
          const isNorth = ball.pos.z < 0;
          const side: 'home' | 'away' = isNorth ? 'away' : 'home';
          const gkList = isNorth ? this.awayAI : this.homeAI;
          const gk = gkList.find((p) => p.slot.role === 'GK') ?? gkList[0];
          const spotZ = isNorth ? MATCH_PITCH.MIN_Z + 5.5 : MATCH_PITCH.MAX_Z - 5.5;
          ball.reset(0, spotZ);
          if (gk) {
            this.goalKick = { side, timer: 1.05, spotX: 0, spotZ, gk };
            this.possessionTeam = side;
          }
          out.toast = {
            msg: isNorth ? '골라인 아웃! 상대 골킥 준비' : '골라인 아웃! 우리 팀 골킥 준비',
            tone: 'info',
            dur: 1.15,
          };
        }
        this.prevBallPos.copy(ball.pos);
      }
    }

    return out;
  }

  /** Hard circle collision solver so AI-AI and AI-User bodies NEVER overlap inside each other! */
  private resolvePlayerCollisions(player: PlayerController): void {
    const minDistAI = 1.08;
    const n = this.allAI.length;
    for (let i = 0; i < n; i++) {
      const a = this.allAI[i];
      for (let j = i + 1; j < n; j++) {
        const b = this.allAI[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        if (d < minDistAI) {
          const overlap = minDistAI - d;
          const nx = d > 0.001 ? dx / d : Math.cos(i * 1.7 + j);
          const nz = d > 0.001 ? dz / d : Math.sin(i * 1.7 + j);
          // Give the current ball carrier solid footing (pushes non-carrier out more!)
          const aIsCarrier = this.currentCarrier === a;
          const bIsCarrier = this.currentCarrier === b;
          const aShare = aIsCarrier ? 0.2 : bIsCarrier ? 0.8 : 0.5;
          const bShare = 1 - aShare;
          a.pos.x -= nx * overlap * aShare;
          a.pos.z -= nz * overlap * aShare;
          b.pos.x += nx * overlap * bShare;
          b.pos.z += nz * overlap * bShare;
        }
      }
    }

    // Separate every AI from the human user camera so defenders never clip inside your view
    const minDistUser = 1.04;
    for (const ai of this.allAI) {
      const dx = ai.pos.x - player.pos.x;
      const dz = ai.pos.z - player.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < minDistUser) {
        const overlap = minDistUser - d;
        const nx = d > 0.001 ? dx / d : 0;
        const nz = d > 0.001 ? dz / d : -1;
        ai.pos.x += nx * overlap * 0.88;
        ai.pos.z += nz * overlap * 0.88;
        player.pos.x -= nx * overlap * 0.12;
        player.pos.z -= nz * overlap * 0.12;
      }
    }

    // Keep all AIs inside the playable pitch after pushing apart & sync meshes immediately
    for (const ai of this.allAI) {
      ai.pos.x = Math.max(-MATCH_PITCH.HALF_WIDTH + 1.0, Math.min(MATCH_PITCH.HALF_WIDTH - 1.0, ai.pos.x));
      ai.pos.z = Math.max(-MATCH_PITCH.HALF_LENGTH + 1.0, Math.min(MATCH_PITCH.HALF_LENGTH - 1.0, ai.pos.z));
      ai.group.position.copy(ai.pos);
    }
  }

  private collideGoalFrame(ball: SoccerBall, lineZ: number): void {
    const minDist = BALL.RADIUS + GOAL.POST_RADIUS;
    const hw = GOAL.HALF_WIDTH;

    if (ball.pos.y <= GOAL.HEIGHT + BALL.RADIUS) {
      for (const px of [-hw, hw]) {
        const dx = ball.pos.x - px;
        const dz = ball.pos.z - lineZ;
        const d = Math.hypot(dx, dz);
        if (d < minDist && d > 0.0001) {
          const nx = dx / d;
          const nz = dz / d;
          ball.pos.x = px + nx * minDist;
          ball.pos.z = lineZ + nz * minDist;
          const vn = ball.vel.x * nx + ball.vel.z * nz;
          if (vn < 0) {
            ball.vel.x -= 1.7 * vn * nx;
            ball.vel.z -= 1.7 * vn * nz;
          }
        }
      }
    }

    if (Math.abs(ball.pos.x) <= hw + BALL.RADIUS) {
      const dy = ball.pos.y - GOAL.HEIGHT;
      const dz = ball.pos.z - lineZ;
      const d = Math.hypot(dy, dz);
      if (d < minDist && d > 0.0001) {
        const ny = dy / d;
        const nz = dz / d;
        ball.pos.y = GOAL.HEIGHT + ny * minDist;
        ball.pos.z = lineZ + nz * minDist;
        const vn = ball.vel.y * ny + ball.vel.z * nz;
        if (vn < 0) {
          ball.vel.y -= 1.7 * vn * ny;
          ball.vel.z -= 1.7 * vn * nz;
        }
      }
    }
  }

  /** Strict FIFA ray-plane check on BOTH goals: returns 'home' (scored north) or 'away' (scored south) or null */
  private checkGoals(ball: SoccerBall): 'home' | 'away' | null {
    const maxInnerX = GOAL.HALF_WIDTH - GOAL.POST_RADIUS - BALL.RADIUS * 0.72;
    const maxInnerY = GOAL.HEIGHT - GOAL.POST_RADIUS - BALL.RADIUS * 0.72;

    // 1. North Goal (-52.5m) -> Home scores!
    const nCross = MATCH_PITCH.MIN_Z - BALL.RADIUS * 0.75;
    if (this.prevBallPos.z >= nCross && ball.pos.z < nCross && ball.vel.z < -0.35) {
      const dz = this.prevBallPos.z - ball.pos.z;
      const t = dz > 0.0001 ? Math.max(0, Math.min(1, (this.prevBallPos.z - nCross) / dz)) : 1;
      const hitX = this.prevBallPos.x + (ball.pos.x - this.prevBallPos.x) * t;
      const hitY = this.prevBallPos.y + (ball.pos.y - this.prevBallPos.y) * t;
      if (Math.abs(hitX) <= maxInnerX && hitY >= 0 && hitY <= maxInnerY) {
        return 'home';
      }
    }

    // 2. South Goal (+52.5m) -> Away scores!
    const sCross = MATCH_PITCH.MAX_Z + BALL.RADIUS * 0.75;
    if (this.prevBallPos.z <= sCross && ball.pos.z > sCross && ball.vel.z > 0.35) {
      const dz = ball.pos.z - this.prevBallPos.z;
      const t = dz > 0.0001 ? Math.max(0, Math.min(1, (sCross - this.prevBallPos.z) / dz)) : 1;
      const hitX = this.prevBallPos.x + (ball.pos.x - this.prevBallPos.x) * t;
      const hitY = this.prevBallPos.y + (ball.pos.y - this.prevBallPos.y) * t;
      if (Math.abs(hitX) <= maxInnerX && hitY >= 0 && hitY <= maxInnerY) {
        return 'away';
      }
    }

    return null;
  }
}
