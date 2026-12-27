import { BALL, CONE, GOAL, PITCH, PLAYER } from '../core/constants';
import type { EventBus, GameEvents } from '../core/eventBus';
import type { SoccerBall } from '../entities/ball';
import type { PlayerController } from '../entities/player';
import type { ConeCourse } from '../world/cones';
import type { SoccerGoal } from '../world/goal';

/**
 * Pure physics & collision solver for ball, player, cones, goalposts, nets, and pitch bounds.
 */
export class PhysicsSystem {
  private readonly bus: EventBus<GameEvents>;

  constructor(bus: EventBus<GameEvents>) {
    this.bus = bus;
  }

  step(
    dt: number,
    player: PlayerController,
    ball: SoccerBall,
    goal: SoccerGoal,
    cones: ConeCourse,
    dribbleStat: number,
    skillOverridingBall = false
  ): void {
    // 1. Clamp player inside stadium perimeter apron
    const maxPlayerX = PITCH.WIDTH / 2 + 2.2;
    const minPlayerZ = PITCH.MIN_Z + 0.45;
    const maxPlayerZ = PITCH.MAX_Z + 1.5;
    player.pos.x = Math.max(-maxPlayerX, Math.min(maxPlayerX, player.pos.x));
    player.pos.z = Math.max(minPlayerZ, Math.min(maxPlayerZ, player.pos.z));

    // Player vs goalposts
    this.collideCirclePost(player.pos, PLAYER.RADIUS, -GOAL.HALF_WIDTH, GOAL.LINE_Z, GOAL.POST_RADIUS);
    this.collideCirclePost(player.pos, PLAYER.RADIUS, GOAL.HALF_WIDTH, GOAL.LINE_Z, GOAL.POST_RADIUS);

    // 2. First-person rhythmic foot-touch dribble (real push-roll-catch cycle, no puck-sliding glue!)
    if (ball.kickCooldown > 0) {
      ball.kickCooldown = Math.max(0, ball.kickCooldown - dt);
    }
    if (ball.dribbleSoundCooldown > 0) {
      ball.dribbleSoundCooldown = Math.max(0, ball.dribbleSoundCooldown - dt);
    }
    if (ball.dribbleTouchTimer > 0) {
      ball.dribbleTouchTimer = Math.max(0, ball.dribbleTouchTimer - dt);
    }

    const dxToBall = ball.pos.x - player.pos.x;
    const dzToBall = ball.pos.z - player.pos.z;
    const distXZ = Math.hypot(dxToBall, dzToBall);
    ball.inControl = skillOverridingBall || (distXZ <= BALL.CONTROL_RADIUS && ball.pos.y < 1.15);

    if (!skillOverridingBall && ball.kickCooldown <= 0 && ball.pos.y < 1.1) {
      const pSpeed = Math.hypot(player.vel.x, player.vel.z);
      const lookDirX = -Math.sin(player.yaw);
      const lookDirZ = -Math.cos(player.yaw);
      if (distXZ <= BALL.CONTROL_RADIUS) {
        if (pSpeed > 0.35) {
          const moveDirX = player.vel.x / pSpeed;
          const moveDirZ = player.vel.z / pSpeed;
          const forwardDot = moveDirX * lookDirX + moveDirZ * lookDirZ;
          let targetDirX = moveDirX;
          let targetDirZ = moveDirZ;
          if (forwardDot > 0.15) {
            targetDirX = moveDirX * 0.48 + lookDirX * 0.52;
            targetDirZ = moveDirZ * 0.48 + lookDirZ * 0.52;
            const l = Math.hypot(targetDirX, targetDirZ) || 1;
            targetDirX /= l;
            targetDirZ /= l;
          }

          const rightDirX = -targetDirZ;
          const rightDirZ = targetDirX;
          const minLead = player.isSprinting ? 0.58 : 0.46;
          const perpErr = dxToBall * rightDirX + dzToBall * rightDirZ;
          const fwdErr = dxToBall * targetDirX + dzToBall * targetDirZ;
          const touchReach = player.isSprinting ? 1.32 : 1.08;
          const statCadenceBonus = Math.max(0, (dribbleStat - 60) * 0.002);

          // Crisp rhythmic foot push: accounts for friction so the ball ALWAYS stays ahead of your stride!
          if (ball.dribbleTouchTimer <= 0 && (distXZ <= touchReach || fwdErr <= minLead + 0.1)) {
            const side = ball.dribbleFootSide;
            ball.dribbleFootSide = (side === 1 ? -1 : 1) as 1 | -1;
            const extraPush = player.isSprinting ? 2.4 : 1.5;
            const tapSpeed = Math.max(2.6, pSpeed * 1.18 + extraPush);
            const weave = side * (player.isSprinting ? 0.04 : 0.06);
            const dirX = targetDirX + rightDirX * weave;
            const dirZ = targetDirZ + rightDirZ * weave;
            const dl = Math.hypot(dirX, dirZ) || 1;
            ball.vel.x = (dirX / dl) * tapSpeed;
            ball.vel.z = (dirZ / dl) * tapSpeed;
            if (ball.pos.y <= BALL.RADIUS + 0.18 && Math.abs(ball.vel.y) < 1.5) {
              ball.vel.y = player.isSprinting ? 0.12 : 0.04;
            }
            ball.spin.set((dirZ / dl) * 8.0, ball.spin.y * 0.5, -(dirX / dl) * 8.0);
            ball.dribbleTouchTimer = Math.max(0.22, (player.isSprinting ? 0.3 : 0.38) - statCadenceBonus);
            player.triggerDribbleTap(side, player.isSprinting);
            if (ball.dribbleSoundCooldown <= 0 && pSpeed > 1.1) {
              this.bus.emit('dribbleTouch', { speed: pSpeed + extraPush * 0.3 });
              ball.dribbleSoundCooldown = 0.28;
            }
          } else {
            // Between touches: crisp lateral guidance so cuts never drop the ball behind you!
            const steerRate = 9.0 + Math.max(0, dribbleStat - 50) * 0.14;
            if (Math.abs(perpErr) > 0.14) {
              ball.vel.x += -rightDirX * perpErr * steerRate * dt;
              ball.vel.z += -rightDirZ * perpErr * steerRate * dt;
            }
            // Never let the player outrun the ball — match pace immediately when ball approaches front foot!
            if (fwdErr < minLead + 0.12) {
              const targetFwdVel = pSpeed + (minLead + 0.18 - fwdErr) * 9.5;
              const curFwdVel = ball.vel.x * targetDirX + ball.vel.z * targetDirZ;
              if (curFwdVel < targetFwdVel) {
                const boost = (targetFwdVel - curFwdVel) * Math.min(1, dt * 22);
                ball.vel.x += targetDirX * boost;
                ball.vel.z += targetDirZ * boost;
              }
            }
          }

          // Hard front-pocket guard so sprinting at high speed NEVER leaves the ball behind your heels!
          const curFwd = (ball.pos.x - player.pos.x) * targetDirX + (ball.pos.z - player.pos.z) * targetDirZ;
          if (curFwd < minLead * 0.65) {
            const pushFwd = minLead * 0.65 - curFwd;
            ball.pos.x += targetDirX * pushFwd;
            ball.pos.z += targetDirZ * pushFwd;
          }
        } else {
          // Hold & trap ball calmly at feet when standing still / lining up a shot
          const targetX = player.pos.x + lookDirX * BALL.DRIBBLE_LEAD;
          const targetZ = player.pos.z + lookDirZ * BALL.DRIBBLE_LEAD;
          ball.vel.x += ((targetX - ball.pos.x) * 8.5 - ball.vel.x) * Math.min(1, dt * 10);
          ball.vel.z += ((targetZ - ball.pos.z) * 8.5 - ball.vel.z) * Math.min(1, dt * 10);
          ball.vel.y *= Math.max(0, 1 - dt * 8);
        }

        // Generous soft leash ahead so pushed balls roll out nicely without ever escaping control
        const leadMax = player.isSprinting ? BALL.DRIBBLE_LEAD_SPRINT + 0.68 : BALL.DRIBBLE_LEAD + 0.48;
        const ldx = ball.pos.x - player.pos.x;
        const ldz = ball.pos.z - player.pos.z;
        const ld = Math.hypot(ldx, ldz);
        if (ld > leadMax && ld > 0.01) {
          const pull = (ld - leadMax) * 18 * dt;
          ball.vel.x -= (ldx / ld) * pull;
          ball.vel.z -= (ldz / ld) * pull;
          if (ld > leadMax + 0.42) {
            ball.pos.x = player.pos.x + (ldx / ld) * (leadMax + 0.42);
            ball.pos.z = player.pos.z + (ldz / ld) * (leadMax + 0.42);
          }
        }
      } else if (distXZ < PLAYER.RADIUS + BALL.RADIUS + 0.08 && distXZ > 0.001) {
        // Gentle body bump push so the player never clips inside the ball
        const nx = dxToBall / distXZ;
        const nz = dzToBall / distXZ;
        ball.pos.x = player.pos.x + nx * (PLAYER.RADIUS + BALL.RADIUS + 0.08);
        ball.pos.z = player.pos.z + nz * (PLAYER.RADIUS + BALL.RADIUS + 0.08);
        ball.vel.x = player.vel.x * 0.8 + nx * 1.4;
        ball.vel.z = player.vel.z * 0.8 + nz * 1.4;
      }
    }

    // 3. Ball integration (sub-stepped at high speeds to eliminate post/net tunneling!)
    const estSpeed = ball.vel.length();
    const subSteps = !skillOverridingBall && estSpeed > 14 ? Math.min(4, Math.ceil((estSpeed * dt) / 0.14)) : 1;
    const subDt = dt / subSteps;

    for (let stepIdx = 0; stepIdx < subSteps; stepIdx++) {
      const prevX = ball.pos.x;
      const prevY = ball.pos.y;
      const prevZ = ball.pos.z;

      if (!skillOverridingBall) {
        ball.vel.y -= BALL.GRAVITY * subDt;

        // Realistic Magnus side curve (visible on ground curled passes too!)
        if (Math.abs(ball.spin.y) > 0.25) {
          const airBoost = ball.pos.y > BALL.RADIUS + 0.03 ? 1.0 : 0.58;
          const curveAccel = ball.spin.y * 0.028 * airBoost;
          ball.vel.x += ball.vel.z * curveAccel * subDt;
          ball.vel.z += -ball.vel.x * curveAccel * subDt;
          ball.spin.y *= Math.max(0, 1 - subDt * 0.58);
        }

        // Air drag
        const airFactor = Math.max(0, 1 - BALL.AIR_DRAG * subDt);
        ball.vel.x *= airFactor;
        ball.vel.z *= airFactor;

        // Clamp max ball speed
        const speed = ball.vel.length();
        if (speed > BALL.MAX_SPEED) {
          ball.vel.multiplyScalar(BALL.MAX_SPEED / speed);
        }

        ball.pos.addScaledVector(ball.vel, subDt);
      }

      // 4. Ground bounce & rolling friction
      if (ball.pos.y <= BALL.RADIUS) {
        ball.pos.y = BALL.RADIUS;
        if (ball.vel.y < -BALL.MIN_BOUNCE_VEL) {
          ball.vel.y = -ball.vel.y * BALL.RESTITUTION;
        } else {
          ball.vel.y = 0;
        }
        const friction = Math.max(0, 1 - BALL.GROUND_FRICTION * subDt);
        ball.vel.x *= friction;
        ball.vel.z *= friction;
        ball.spin.y *= friction;
      }

      // 5. Goalposts & crossbar cylindrical collisions
      this.collideBallGoalFrame(ball);

      // 6. Goal net collisions (swept back, left, right, top)
      this.collideBallGoalNets(ball, goal, prevX, prevY, prevZ);
    }

    // 7. Outer back-stop fence (matches visual fence width ±18m) & stadium side boards
    const fenceZ = PITCH.MIN_Z - 5.9;
    if (Math.abs(ball.pos.x) <= 18.2 && ball.pos.z < fenceZ + BALL.RADIUS && ball.pos.y < 5.4) {
      ball.pos.z = fenceZ + BALL.RADIUS;
      ball.vel.z = Math.abs(ball.vel.z) * 0.35;
    }
    // Safety deep boundary behind goal/fence so ball never leaves the world
    if (ball.pos.z < PITCH.MIN_Z - 9.8 + BALL.RADIUS) {
      ball.pos.z = PITCH.MIN_Z - 9.8 + BALL.RADIUS;
      ball.vel.z = Math.abs(ball.vel.z) * 0.35;
    }
    const boardX = PITCH.WIDTH / 2 + 3.32;
    if (ball.pos.x < -boardX + BALL.RADIUS) {
      ball.pos.x = -boardX + BALL.RADIUS;
      ball.vel.x = Math.abs(ball.vel.x) * 0.55;
    } else if (ball.pos.x > boardX - BALL.RADIUS) {
      ball.pos.x = boardX - BALL.RADIUS;
      ball.vel.x = -Math.abs(ball.vel.x) * 0.55;
    }
    const backBoardZ = PITCH.MAX_Z + 8.5;
    if (ball.pos.z > backBoardZ - BALL.RADIUS) {
      ball.pos.z = backBoardZ - BALL.RADIUS;
      ball.vel.z = -Math.abs(ball.vel.z) * 0.45;
    }

    // 8. Cone collisions (ball & player)
    for (const c of cones.cones) {
      // Ball hitting cone (matched closely to visual bottom radius)
      if (ball.pos.y < CONE.HEIGHT + BALL.RADIUS + 0.05) {
        const dx = ball.pos.x - c.pos.x;
        const dz = ball.pos.z - c.pos.z;
        const d = Math.hypot(dx, dz);
        const hitDist = BALL.RADIUS + CONE.BOTTOM_RADIUS * (c.knocked ? 0.55 : 1.0);
        if (d < hitDist && d > 0.001) {
          const nx = dx / d;
          const nz = dz / d;
          const ballSpeed = Math.hypot(ball.vel.x, ball.vel.z);
          if (!c.knocked && ballSpeed > 1.0) {
            const first = cones.knockCone(c, -nx, -nz, ballSpeed);
            if (first) {
              this.bus.emit('coneHit', { index: c.index, speed: ballSpeed });
            }
          }
          // Subtle realistic deflection
          ball.pos.x = c.pos.x + nx * hitDist;
          ball.pos.z = c.pos.z + nz * hitDist;
          ball.vel.x = ball.vel.x * 0.72 + nx * 0.9;
          ball.vel.z = ball.vel.z * 0.72 + nz * 0.9;
        }
      }

      // Player stepping into cone
      if (!c.knocked) {
        const pdx = player.pos.x - c.pos.x;
        const pdz = player.pos.z - c.pos.z;
        const pd = Math.hypot(pdx, pdz);
        if (pd < PLAYER.RADIUS + CONE.COLLISION_RADIUS * 0.78 && pd > 0.001) {
          const pSpeed = Math.hypot(player.vel.x, player.vel.z);
          const first = cones.knockCone(c, -pdx, -pdz, Math.max(2.2, pSpeed));
          if (first) {
            this.bus.emit('coneHit', { index: c.index, speed: Math.max(2.2, pSpeed) });
          }
        }
      }
    }
  }

  private collideCirclePost(
    pos: { x: number; z: number },
    entityRadius: number,
    px: number,
    pz: number,
    postRadius: number
  ): void {
    const dx = pos.x - px;
    const dz = pos.z - pz;
    const d = Math.hypot(dx, dz);
    const minD = entityRadius + postRadius;
    if (d < minD && d > 0.0001) {
      const nx = dx / d;
      const nz = dz / d;
      pos.x = px + nx * minD;
      pos.z = pz + nz * minD;
    }
  }

  private collideBallGoalFrame(ball: SoccerBall): void {
    const postR = GOAL.POST_RADIUS;
    const minDist = BALL.RADIUS + postR;
    const hw = GOAL.HALF_WIDTH;
    const lineZ = GOAL.LINE_Z;

    // Left & right vertical posts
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
            ball.vel.x -= 1.72 * vn * nx;
            ball.vel.z -= 1.72 * vn * nz;
            this.bus.emit('postHit', { speed: Math.abs(vn) });
          }
        }
      }
    }

    // Horizontal crossbar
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
          ball.vel.y -= 1.72 * vn * ny;
          ball.vel.z -= 1.72 * vn * nz;
          this.bus.emit('postHit', { speed: Math.abs(vn) });
        }
      }
    }
  }

  private collideBallGoalNets(
    ball: SoccerBall,
    goal: SoccerGoal,
    prevX: number,
    prevY: number,
    prevZ: number
  ): void {
    const insideGoalX = Math.abs(ball.pos.x) < GOAL.HALF_WIDTH + 0.05;
    const insideGoalY = ball.pos.y < GOAL.HEIGHT + 0.05;
    const insideGoalZ = ball.pos.z < GOAL.LINE_Z && ball.pos.z > GOAL.BACK_Z - 0.5;

    // Back net (swept)
    if (insideGoalX && insideGoalY && ball.pos.z < GOAL.BACK_Z + BALL.RADIUS && prevZ >= GOAL.BACK_Z - 0.4) {
      const impact = Math.abs(ball.vel.z);
      ball.pos.z = GOAL.BACK_Z + BALL.RADIUS;
      ball.vel.z = Math.abs(ball.vel.z) * 0.14;
      ball.vel.x *= 0.45;
      ball.vel.y *= 0.4;
      if (impact > 1.0) {
        goal.triggerRipple(ball.pos.x, ball.pos.y, GOAL.BACK_Z, impact);
        this.bus.emit('netHit', { speed: impact, localX: ball.pos.x, localY: ball.pos.y });
      }
    }

    // Side nets (swept from inside so high-speed shots cannot tunnel out!)
    if (insideGoalZ && insideGoalY) {
      const innerLeft = -GOAL.HALF_WIDTH + BALL.RADIUS;
      const innerRight = GOAL.HALF_WIDTH - BALL.RADIUS;
      if (ball.pos.x < innerLeft && prevX >= -GOAL.HALF_WIDTH - BALL.RADIUS * 0.35 && ball.vel.x < 0) {
        const impact = Math.abs(ball.vel.x);
        ball.pos.x = innerLeft;
        ball.vel.x = Math.abs(ball.vel.x) * 0.18;
        ball.vel.z *= 0.52;
        if (impact > 1.0) {
          goal.triggerRipple(-GOAL.HALF_WIDTH, ball.pos.y, ball.pos.z, impact);
          this.bus.emit('netHit', { speed: impact, localX: ball.pos.x, localY: ball.pos.y });
        }
      } else if (ball.pos.x > innerRight && prevX <= GOAL.HALF_WIDTH + BALL.RADIUS * 0.35 && ball.vel.x > 0) {
        const impact = Math.abs(ball.vel.x);
        ball.pos.x = innerRight;
        ball.vel.x = -Math.abs(ball.vel.x) * 0.18;
        ball.vel.z *= 0.52;
        if (impact > 1.0) {
          goal.triggerRipple(GOAL.HALF_WIDTH, ball.pos.y, ball.pos.z, impact);
          this.bus.emit('netHit', { speed: impact, localX: ball.pos.x, localY: ball.pos.y });
        }
      }
    }

    // Top net (swept)
    if (
      insideGoalX &&
      insideGoalZ &&
      ball.pos.y > GOAL.HEIGHT - BALL.RADIUS &&
      prevY <= GOAL.HEIGHT + BALL.RADIUS * 0.45 &&
      ball.vel.y > 0
    ) {
      const impact = Math.abs(ball.vel.y);
      ball.pos.y = GOAL.HEIGHT - BALL.RADIUS;
      ball.vel.y = -Math.abs(ball.vel.y) * 0.16;
      ball.vel.z *= 0.55;
      if (impact > 0.8) {
        goal.triggerRipple(ball.pos.x, GOAL.HEIGHT, ball.pos.z, impact);
        this.bus.emit('netHit', { speed: impact, localX: ball.pos.x, localY: ball.pos.y });
      }
    }
  }
}
