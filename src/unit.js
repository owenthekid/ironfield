// Unit data, soldier AI, melee and ranged attacks, damage and procedural animation.
import * as THREE from 'three';

export const ARENA_RADIUS = 148;
const PI2 = Math.PI * 2;
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function wrapAngle(a) {
  a = (a + Math.PI) % PI2;
  if (a < 0) a += PI2;
  return a - Math.PI;
}

export const STATS = {
  player: { hp: 100, maxSpeed: 14.5, reach: 3.1, damage: 38, attackDur: 0.42, hitAt: 0.13, cooldown: 0.5, radius: 0.9 },
  allyFoot: { hp: 66, speed: 4.3, reach: 2.05, damage: 11.5, attackDur: 0.62, hitAt: 0.34, cooldown: 1.72, radius: 0.42 },
  allyRider: { hp: 92, speed: 8.6, reach: 2.85, damage: 14.5, attackDur: 0.55, hitAt: 0.26, cooldown: 2.15, radius: 0.95 },
  // Archers fight with a dagger when a foe gets too close: short reach, quick light cuts.
  allyArcher: {
    hp: 54, speed: 4.1, reach: 1.55, damage: 7, attackDur: 0.46, hitAt: 0.22, cooldown: 1.15, radius: 0.42,
    rangedDamage: 17, range: 40, rangedDur: 1.05, rangedHitAt: 0.78, rangedCooldown: 2.5,
  },
  enemyFoot: { hp: 72, speed: 4.3, reach: 2.05, damage: 11, attackDur: 0.62, hitAt: 0.34, cooldown: 1.68, radius: 0.42 },
  enemyRider: { hp: 96, speed: 8.8, reach: 2.85, damage: 16, attackDur: 0.55, hitAt: 0.26, cooldown: 2.12, radius: 0.95 },
  enemyArcher: {
    hp: 58, speed: 4.1, reach: 1.55, damage: 7.5, attackDur: 0.46, hitAt: 0.22, cooldown: 1.12, radius: 0.42,
    rangedDamage: 15, range: 40, rangedDur: 1.05, rangedHitAt: 0.78, rangedCooldown: 2.4,
  },
  // The Cinder Host's captain: a tougher mounted leader. When he falls, the host breaks.
  enemyCaptain: { hp: 170, speed: 9.0, reach: 3.0, damage: 21, attackDur: 0.52, hitAt: 0.25, cooldown: 1.95, radius: 1.0 },
};

export class Unit {
  constructor(opts, model) {
    this.team = opts.team;
    // The player always rides, even though spawn data marks them as 'player'.
    this.kind = opts.kind === 'player' ? 'rider' : opts.kind;
    this.isPlayer = !!opts.isPlayer;
    this.isCaptain = !!opts.isCaptain;
    // A wall archer stands on the castle battlements: ground troops cannot reach him in melee,
    // and he never walks away from his place on the wall.
    this.onWall = !!opts.onWall;
    // A rider keeps his original kind when he is knocked off his horse: orders and the
    // battle report still count him with the riders.
    this.originKind = this.kind;
    this.isMounted = this.kind === 'rider';
    this.horseMaxHp = this.isMounted ? (this.isPlayer ? 120 : this.isCaptain ? 95 : 75) : 0;
    this.horseHp = this.horseMaxHp;
    this.isArcher = this.kind === 'archer';
    // What the player carries into battle: 'sword' | 'axe' | 'hammer' | 'bow'.
    this.weaponLook = opts.weaponLook || null;
    this.isBow = !!opts.isBow;
    this.stats = opts.stats;
    this.radius = this.stats.radius;

    this.model = model;
    this.root = model.root;
    this.tilt = model.tilt;
    this.shadow = model.shadow;
    this.pos = this.root.position;
    this.pos.set(opts.x, opts.y || 0, opts.z);
    this.yaw = opts.yaw || 0;
    this.root.rotation.y = this.yaw;

    this.hp = this.stats.hp;
    this.maxHp = this.stats.hp;
    this.alive = true;

    // Movement
    this.speed = 0; // rider forward speed
    this.moveSpeed = 0; // current speed used for animation
    this.jumpY = 0;
    this.vy = 0;

    // Combat
    this.target = null;
    this.retargetTimer = Math.random() * 0.4;
    this.attackT = -1;
    this.attackKind = 'melee'; // 'melee' | 'ranged'
    this.swingSide = 1; // 1 = front sweep, -1 = back swing (left side of the horse)
    this.attackCooldown = Math.random() * 0.8;
    this.pendingStrike = null; // the foe and spot the player tapped to strike
    this.hitDone = false;
    this.blocking = false;
    this.blockT = 0;
    this.kb = new THREE.Vector3();
    this.trampleCd = 0;

    // Formation slot for ordered allies (local right/back offsets).
    this.slot = null;

    // Routing: a broken soldier runs for the edge of the field and leaves the battle.
    this.fleeing = false;
    this.routed = false;
    this.fleePos = { x: 0, z: 0 };

    // Visual state
    this.phase = Math.random() * PI2;

    // Death
    this.deathT = 0;
    this.deadTime = 0;
    this.fallDir = Math.random() < 0.5 ? 1 : -1;
    this.removed = false;
  }

  startAttack(kind = 'melee', side = 1) {
    this.attackKind = kind;
    this.swingSide = side;
    this.attackT = 0;
    this.hitDone = false;
  }

  tickAttack(dt, onHit) {
    if (this.attackT < 0) return;
    const ranged = this.attackKind === 'ranged';
    const hitAt = ranged ? this.stats.rangedHitAt : this.stats.hitAt;
    const dur = ranged ? this.stats.rangedDur : this.stats.attackDur;
    this.attackT += dt;
    if (!this.hitDone && this.attackT >= hitAt) {
      this.hitDone = true;
      onHit();
    }
    if (this.attackT >= dur) {
      this.attackT = -1;
      const cd = ranged ? this.stats.rangedCooldown : this.stats.cooldown;
      this.attackCooldown = cd * (0.85 + Math.random() * 0.3);
    }
  }

  // ---------------------------------------------------------------- AI
  updateAI(dt, ctx) {
    if (!this.alive) return;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.trampleCd = Math.max(0, this.trampleCd - dt);

    if (this.fleeing) {
      this.updateFlee(dt, ctx);
      this.applyKnockback(dt);
      return;
    }

    this.retargetTimer -= dt;

    let t = this.target;
    if (!t || !t.alive || this.retargetTimer <= 0) {
      this.target = t = ctx.findTarget(this);
      this.retargetTimer = 0.45 + Math.random() * 0.5;
    }

    const order = ctx.getOrder ? ctx.getOrder(this) : null;
    if (this.onWall) {
      this.updateWallArcher(dt, ctx, t);
    } else if (order) {
      this.updateOrdered(dt, ctx, t, order);
    } else if (this.isArcher) {
      this.updateArcher(dt, ctx, t);
    } else if (this.isMounted) {
      this.updateRiderCharge(dt, ctx, t);
    } else {
      this.updateFootCharge(dt, ctx, t);
    }

    this.applyKnockback(dt);
  }

  // Knockback from hits (a soldier on the wall holds his place)
  applyKnockback(dt) {
    if (this.onWall) {
      this.kb.set(0, 0, 0);
      return;
    }
    if (this.kb.x !== 0 || this.kb.z !== 0) {
      this.pos.x += this.kb.x * dt;
      this.pos.z += this.kb.z * dt;
      const decay = Math.exp(-7 * dt);
      this.kb.x *= decay;
      this.kb.z *= decay;
      if (Math.abs(this.kb.x) < 0.02) this.kb.x = 0;
      if (Math.abs(this.kb.z) < 0.02) this.kb.z = 0;
    }
  }

  // Break and run: pick a point on the arena edge away from the nearest enemy.
  startFlee(ctx) {
    if (!this.alive || this.fleeing || this.isPlayer || this.onWall) return false;
    this.fleeing = true;
    this.attackT = -1;
    this.target = null;
    this.blocking = false;
    // A castle can hold a soldier back: inside the walls there is no way out.
    let ft = null;
    if (ctx.fleeTarget) {
      ft = ctx.fleeTarget(this);
      if (ft === false) {
        this.fleeing = false;
        return false;
      }
    }
    if (ft) {
      this.fleePos.x = ft.x;
      this.fleePos.z = ft.z;
      return true;
    }
    let ax = 0;
    let az = -1; // pull toward the Cinder Host's own side of the field
    const enemy = ctx.findTarget(this);
    if (enemy) {
      const ex = this.pos.x - enemy.pos.x;
      const ez = this.pos.z - enemy.pos.z;
      const el = Math.hypot(ex, ez) || 1;
      ax += ex / el;
      az += ez / el;
    }
    const al = Math.hypot(ax, az) || 1;
    const R = ARENA_RADIUS - 2.5;
    let tx = this.pos.x + (ax / al) * 120;
    let tz = this.pos.z + (az / al) * 120;
    const tr = Math.hypot(tx, tz) || 1;
    if (tr > R) {
      tx *= R / tr;
      tz *= R / tr;
    }
    this.fleePos.x = tx;
    this.fleePos.z = tz;
    return true;
  }

  // Runs for the edge of the field with his back to the fight. Leaves the battle at the edge.
  updateFlee(dt, ctx) {
    this.attackT = -1;
    this.target = null;
    const dx = this.fleePos.x - this.pos.x;
    const dz = this.fleePos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 2.4) {
      this.alive = false;
      this.routed = true;
      this.hp = 0;
      this.speed = 0;
      this.moveSpeed = 0;
      this.kb.set(0, 0, 0);
      this.shadow.visible = false;
      this.root.visible = false;
      this.removed = true;
      ctx.onUnitRouted(this);
      return;
    }
    const dirYaw = Math.atan2(dx, dz);
    const diff = wrapAngle(dirYaw - this.yaw);
    const turn = this.isMounted ? 3.2 : 9;
    this.yaw += clamp(diff, -turn * dt, turn * dt);
    if (this.isMounted) {
      this.speed += clamp(this.stats.speed - this.speed, -12 * dt, 7.5 * dt);
      this.moveSpeed = this.speed;
      this.pos.x += Math.sin(this.yaw) * this.speed * dt;
      this.pos.z += Math.cos(this.yaw) * this.speed * dt;
    } else {
      this.speed = 0;
      const spd = this.stats.speed * 1.12;
      this.moveSpeed = spd;
      this.pos.x += Math.sin(this.yaw) * spd * dt;
      this.pos.z += Math.cos(this.yaw) * spd * dt;
    }
  }

  updateRiderCharge(dt, ctx, t) {
    if (!t) {
      this.speed += clamp(0 - this.speed, -10 * dt, 6 * dt);
      this.moveSpeed = this.speed;
      this.pos.x += Math.sin(this.yaw) * this.speed * dt;
      this.pos.z += Math.cos(this.yaw) * this.speed * dt;
      return;
    }
    const dx = t.pos.x - this.pos.x;
    const dz = t.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const dirYaw = Math.atan2(dx, dz);
    const diff = wrapAngle(dirYaw - this.yaw);
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const facing = (dx * fx + dz * fz) / dist;

    // Riders charge in, then wheel around for another pass.
    const turn = 2.55;
    this.yaw += clamp(diff, -turn * dt, turn * dt);
    const maxSpeed = this.stats.speed;
    const desired = Math.abs(diff) > 1.85 ? maxSpeed * 0.72 : maxSpeed;
    this.speed += clamp(desired - this.speed, -12 * dt, 7.5 * dt);
    this.moveSpeed = this.speed;
    const inRange = dist <= this.stats.reach + t.radius * 0.6 && (facing > 0.2 || dist < 1.6);
    if (inRange && this.attackT < 0 && this.attackCooldown <= 0) {
      this.startAttack();
      ctx.onSwing(this);
    }
    this.pos.x += Math.sin(this.yaw) * this.speed * dt;
    this.pos.z += Math.cos(this.yaw) * this.speed * dt;
  }

  updateFootCharge(dt, ctx, t) {
    this.speed = 0;
    if (!t) {
      this.moveSpeed = 0;
      return;
    }
    const dx = t.pos.x - this.pos.x;
    const dz = t.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const dirYaw = Math.atan2(dx, dz);
    const diff = wrapAngle(dirYaw - this.yaw);
    const facing = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / dist;

    // Foot soldiers close in and stand to fight.
    let wantMove = 0;
    const stopDist = this.stats.reach * 0.8 + t.radius * 0.55;
    if (dist > stopDist) {
      this.yaw += clamp(diff, -7 * dt, 7 * dt);
      wantMove = this.stats.speed * (dist > 5 ? 1 : 0.8);
    } else {
      this.yaw += clamp(diff, -8 * dt, 8 * dt);
    }
    const inRange = dist <= this.stats.reach + t.radius * 0.6 && (facing > 0.3 || dist < 1.2);
    if (inRange && this.attackT < 0 && this.attackCooldown <= 0) {
      this.startAttack();
      ctx.onSwing(this);
    }
    if (this.attackT >= 0) wantMove = 0;
    this.moveSpeed = wantMove;
    if (wantMove > 0) {
      this.pos.x += Math.sin(this.yaw) * wantMove * dt;
      this.pos.z += Math.cos(this.yaw) * wantMove * dt;
    }
  }

  updateArcher(dt, ctx, t) {
    this.speed = 0;
    this.moveSpeed = 0;
    if (!t) return;
    const dx = t.pos.x - this.pos.x;
    const dz = t.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const dirYaw = Math.atan2(dx, dz);
    const diff = wrapAngle(dirYaw - this.yaw);
    const facing = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / dist;

    // A castle wall or shut gate in the way: no clear shot, so close in on the foe.
    if (ctx.shootBlocked && ctx.shootBlocked(this, t)) {
      this.yaw += clamp(diff, -6 * dt, 6 * dt);
      const spd = this.stats.speed;
      this.moveSpeed = spd;
      this.pos.x += Math.sin(this.yaw) * spd * dt;
      this.pos.z += Math.cos(this.yaw) * spd * dt;
      return;
    }

    if (dist <= 2.3 && !t.onWall) {
      // Too close to shoot: fight with the dagger (but never against a foe up on the wall).
      this.yaw += clamp(diff, -8 * dt, 8 * dt);
      if (this.attackT < 0 && this.attackCooldown <= 0) {
        this.startAttack('melee');
        ctx.onSwing(this);
      }
      return;
    }
    if (dist > this.stats.range) {
      // Walk into range.
      this.yaw += clamp(diff, -6 * dt, 6 * dt);
      const spd = this.stats.speed;
      this.moveSpeed = spd;
      this.pos.x += Math.sin(this.yaw) * spd * dt;
      this.pos.z += Math.cos(this.yaw) * spd * dt;
      return;
    }
    // In range: face the target and shoot.
    this.yaw += clamp(diff, -7 * dt, 7 * dt);
    if (this.attackT < 0 && this.attackCooldown <= 0 && facing > 0.8) {
      this.startAttack('ranged');
    }
  }

  // A defender on the castle wall: hold this spot and shoot down at the attackers below.
  updateWallArcher(dt, ctx, t) {
    this.speed = 0;
    this.moveSpeed = 0;
    if (!t) return;
    const dx = t.pos.x - this.pos.x;
    const dz = t.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const dirYaw = Math.atan2(dx, dz);
    const diff = wrapAngle(dirYaw - this.yaw);
    const facing = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / dist;
    this.yaw += clamp(diff, -7 * dt, 7 * dt);
    if (dist <= this.stats.range && this.attackT < 0 && this.attackCooldown <= 0 && facing > 0.6) {
      this.startAttack('ranged');
    }
  }

  // Follows the player's orders: hold a place in the line, or follow the player.
  updateOrdered(dt, ctx, t, order) {
    const dxs = order.x - this.pos.x;
    const dzs = order.z - this.pos.z;
    const distSlot = Math.hypot(dxs, dzs);
    let distT = Infinity;
    if (t) distT = Math.hypot(t.pos.x - this.pos.x, t.pos.z - this.pos.z);

    if (this.isArcher) {
      // Archers shoot from their place in the line, or fight if an enemy gets close.
      // With fire at will switched off, they hold their arrows and only use the dagger.
      const atSlot = distSlot <= 6;
      const blockedShot = !!(t && ctx.shootBlocked && ctx.shootBlocked(this, t));
      const mayShoot = order.fire !== false;
      const canShoot = t && mayShoot && !blockedShot && (atSlot ? distT < this.stats.range : distT < 7.5);
      if (canShoot) {
        this.speed = 0;
        this.moveSpeed = 0;
        const dx = t.pos.x - this.pos.x;
        const dz = t.pos.z - this.pos.z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const dirYaw = Math.atan2(dx, dz);
        const diff = wrapAngle(dirYaw - this.yaw);
        const facing = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / dist;
        this.yaw += clamp(diff, -7 * dt, 7 * dt);
        if (dist <= 2.3 && !t.onWall) {
          if (this.attackT < 0 && this.attackCooldown <= 0) {
            this.startAttack('melee');
            ctx.onSwing(this);
          }
        } else if (this.attackT < 0 && this.attackCooldown <= 0 && facing > 0.8) {
          this.startAttack('ranged');
        }
        return;
      }
      if (t && distT < 2.3 && !t.onWall) {
        // Too close to shoot, or holding fire: fight with the dagger.
        this.speed = 0;
        this.moveSpeed = 0;
        const dirYaw = Math.atan2(t.pos.x - this.pos.x, t.pos.z - this.pos.z);
        this.yaw += clamp(wrapAngle(dirYaw - this.yaw), -8 * dt, 8 * dt);
        if (this.attackT < 0 && this.attackCooldown <= 0) {
          this.startAttack('melee');
          ctx.onSwing(this);
        }
        return;
      }
    } else if (t && (order.hold ? (distSlot < 7 && distT < 5) : distT < (this.isMounted ? 10 : 7.5))) {
      // An enemy is close to the line: break off and fight, but stay near the slot.
      // A squad on hold only fights foes that come close to its place.
      if (this.isMounted) this.updateRiderCharge(dt, ctx, t);
      else this.updateFootCharge(dt, ctx, t);
      return;
    }

    // Go to the formation slot and face the ordered way.
    if (this.isMounted) {
      if (distSlot > 1.5) {
        const dirYaw = Math.atan2(dxs, dzs);
        const diff = wrapAngle(dirYaw - this.yaw);
        this.yaw += clamp(diff, -3.0 * dt, 3.0 * dt);
        const desired = distSlot > 8 ? this.stats.speed : Math.min(this.stats.speed, distSlot * 0.9);
        this.speed += clamp(desired - this.speed, -16 * dt, 7.5 * dt);
      } else {
        const diff = wrapAngle(order.yaw - this.yaw);
        this.yaw += clamp(diff, -2.6 * dt, 2.6 * dt);
        this.speed += clamp(0 - this.speed, -16 * dt, 6 * dt);
      }
      this.moveSpeed = this.speed;
      this.pos.x += Math.sin(this.yaw) * this.speed * dt;
      this.pos.z += Math.cos(this.yaw) * this.speed * dt;
    } else {
      this.speed = 0;
      if (distSlot > 0.55) {
        const dirYaw = Math.atan2(dxs, dzs);
        const diff = wrapAngle(dirYaw - this.yaw);
        this.yaw += clamp(diff, -7 * dt, 7 * dt);
        const spd = this.stats.speed * (distSlot > 7 ? 1.25 : 1);
        this.moveSpeed = spd;
        this.pos.x += Math.sin(this.yaw) * spd * dt;
        this.pos.z += Math.cos(this.yaw) * spd * dt;
      } else {
        const diff = wrapAngle(order.yaw - this.yaw);
        this.yaw += clamp(diff, -6 * dt, 6 * dt);
        this.moveSpeed = 0;
      }
    }
  }

  // ---------------------------------------------------------- Damage
  takeDamage(amount, attacker, ctx, opts = {}) {
    if (!this.alive) return false;
    let dmg = amount;
    let blocked = false;
    if (this.isPlayer) {
      blocked = ctx.isBlocked(this, attacker);
      // Short mercy window after an unblocked hit, so a crowd cannot shred the rider at once.
      if (!blocked && ctx.playerInvulnerable && ctx.playerInvulnerable()) return false;
      if (blocked) dmg *= 0.12;
      ctx.onPlayerDamaged(dmg, blocked, attacker);
    }
    this.hp -= dmg;
    const byPlayer = !!(opts.byPlayer || (attacker && attacker.isPlayer));
    if (this.hp <= 0) {
      this.hp = 0;
      this.die(ctx, attacker, byPlayer);
      return true;
    }
    if (!this.isPlayer && attacker) {
      const kb = opts.kb != null ? opts.kb : 2.2;
      const dx = this.pos.x - attacker.pos.x;
      const dz = this.pos.z - attacker.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      this.kb.x += (dx / d) * kb;
      this.kb.z += (dz / d) * kb;
    }
    return false;
  }

  die(ctx, killer, byPlayer) {
    this.alive = false;
    this.hp = 0;
    this.attackT = -1;
    this.target = null;
    this.blocking = false;
    this.speed = 0;
    this.moveSpeed = 0;
    this.kb.set(0, 0, 0);
    this.deathT = 0;
    this.deadTime = 0;
    this.shadow.visible = false;
    ctx.onUnitDied(this, killer, byPlayer);
  }

  // ------------------------------------------------------- Animation
  updateVisual(dt) {
    const m = this.model;

    if (this.isPlayer) {
      const target = this.blocking && this.alive ? 1 : 0;
      this.blockT += (target - this.blockT) * damp(13, dt);
    }

    if (!this.alive) {
      if (this.removed) return;
      this.deadTime += dt;
      if (this.deathT < 1) {
        this.deathT = Math.min(1, this.deathT + dt * 2.6);
        const k = 1 - Math.pow(1 - this.deathT, 2.2);
        m.tilt.rotation.z = this.fallDir * 1.48 * k;
        m.tilt.rotation.x = 0;
        m.tilt.position.y = 0.12 * k;
      }
      if (this.deadTime > 9) {
        this.root.position.y -= dt * 0.55;
        if (this.root.position.y < -2.6) {
          this.root.visible = false;
          this.removed = true;
        }
      }
      return;
    }

    this.root.rotation.y = this.yaw;

    if (this.kind === 'rider') {
      const maxSpeed = this.stats.maxSpeed || this.stats.speed;
      const spd = Math.abs(this.speed);
      const sf = clamp(spd / maxSpeed, 0, 1.15);
      this.phase += dt * (3 + spd * 1.15);
      const amp = 0.06 + 0.64 * Math.min(sf, 1);
      const offs = [0, Math.PI, Math.PI, 0];
      for (let i = 0; i < 4; i += 1) {
        m.legs[i].rotation.x = Math.sin(this.phase + offs[i]) * amp;
      }
      m.body.position.y = m.bodyY + Math.abs(Math.sin(this.phase)) * 0.075 * Math.min(sf, 1);
      // Rider leans into the ride.
      const leanTarget = 0.05 + 0.25 * Math.min(sf, 1);
      m.torso.rotation.x += (leanTarget - m.torso.rotation.x) * damp(8, dt);

      if (this.isPlayer && this.isBow) {
        // Player with a bow: the left arm holds the bow up, the right arm draws and lets go.
        const ranged = this.attackT >= 0 && this.attackKind === 'ranged';
        const released = ranged && this.attackT >= (this.stats.rangedHitAt || 0.7);
        const k = damp(ranged ? 22 : 9, dt);
        m.armL.rotation.x += ((ranged ? -1.2 : -0.15) - m.armL.rotation.x) * damp(ranged ? 20 : 8, dt);
        m.armL.rotation.y += ((ranged ? -0.12 : 0.04) - m.armL.rotation.y) * damp(ranged ? 20 : 8, dt);
        if (m.bow) m.bow.rotation.x = -m.armL.rotation.x;
        const drawX = ranged ? (released ? -0.35 : -1.35) : -0.55;
        const drawY = ranged ? -0.55 : -0.3;
        m.armR.rotation.x += (drawX - m.armR.rotation.x) * k;
        m.armR.rotation.y += (drawY - m.armR.rotation.y) * k;
      } else {
        // Sword arm
        let restX = -0.55;
        let restY = -0.3;
        if (this.attackT >= 0) {
          const strike = clamp(this.attackT / (this.stats.hitAt * 1.67), 0, 1);
          if (this.swingSide < 0) {
            // Back swing: sweep across the left side of the horse.
            restX = -0.55 - 0.35 * strike;
            restY = 2.35 - 1.8 * strike;
          } else {
            restX = -0.55 + (-0.35 + 0.57) * strike;
            restY = -2.05 + 3.4 * strike;
          }
          const k = damp(30, dt);
          m.armR.rotation.x += (restX - m.armR.rotation.x) * k;
          m.armR.rotation.y += (restY - m.armR.rotation.y) * k;
        } else {
          const k = damp(9, dt);
          m.armR.rotation.x += (restX - m.armR.rotation.x) * k;
          m.armR.rotation.y += (restY - m.armR.rotation.y) * k;
        }

        // Shield arm (only the player raises the shield)
        if (this.isPlayer) {
          const b = this.blockT;
          const k = damp(16, dt);
          m.armL.position.x += (0.37 - 0.3 * b - m.armL.position.x) * k;
          m.armL.position.y += (0.6 + 0.06 * b - m.armL.position.y) * k;
          m.armL.rotation.x += (-0.25 * b - m.armL.rotation.x) * k;
          m.armL.rotation.y += (-0.85 * b - m.armL.rotation.y) * k;
        }
      }

      // Jump tilt and ground shadow
      const air = this.jumpY > 0.001;
      const tiltX = air ? -clamp(this.vy, -8, 8) * 0.022 : 0;
      m.tilt.rotation.x += (tiltX - m.tilt.rotation.x) * damp(10, dt);
      m.shadow.position.y = 0.05 - this.root.position.y;
    } else {
      const spd = Math.abs(this.moveSpeed);
      const sf = clamp(spd / 4.3, 0, 1);
      this.phase += dt * (1 + spd * 3.0);
      const amp = 0.02 + 0.55 * sf;
      m.legs[0].rotation.x = Math.sin(this.phase) * amp;
      m.legs[1].rotation.x = -Math.sin(this.phase) * amp;
      m.torso.position.y = m.torsoY + Math.abs(Math.sin(this.phase)) * 0.035 * sf;
      m.torso.rotation.x += (0.04 + 0.08 * sf - m.torso.rotation.x) * damp(8, dt);

      if (this.isArcher || (this.isPlayer && this.isBow)) {
        // Bow arm holds the bow out while aiming; draw arm pulls back, then lets go.
        // Archers use the same arm to jab with their dagger in a close fight.
        const ranged = this.attackT >= 0 && this.attackKind === 'ranged';
        const melee = this.attackT >= 0 && this.attackKind === 'melee';
        const bowTarget = ranged ? -1.5 : 0.05;
        m.armL.rotation.x += (bowTarget - m.armL.rotation.x) * damp(ranged ? 20 : 8, dt);
        if (m.bow) m.bow.rotation.x = -m.armL.rotation.x;
        let drawTarget = -0.5 + Math.sin(this.phase) * 0.22 * sf;
        let rate = 9;
        if (ranged) {
          const released = this.attackT >= this.stats.rangedHitAt;
          drawTarget = released ? -0.1 : -1.35;
          rate = 22;
        } else if (melee) {
          const p = clamp(this.attackT / this.stats.hitAt, 0, 1);
          drawTarget = p < 0.3 ? -0.5 + (-2.35 + 0.5) * (p / 0.3) : -2.35 + (-0.65 + 2.35) * ((p - 0.3) / 0.7);
          rate = 26;
        }
        m.armR.rotation.x += (drawTarget - m.armR.rotation.x) * damp(rate, dt);
      } else {
        // Sword arm
        const restX = -0.5 + Math.sin(this.phase) * 0.22 * sf;
        let targetX = restX;
        let rate = 9;
        if (this.attackT >= 0) {
          // Quick raise, then chop down to the hit point.
          const p = clamp(this.attackT / this.stats.hitAt, 0, 1);
          targetX = p < 0.3 ? -0.5 + (-2.35 + 0.5) * (p / 0.3) : -2.35 + (-0.65 + 2.35) * ((p - 0.3) / 0.7);
          rate = 26;
        }
        m.armR.rotation.x += (targetX - m.armR.rotation.x) * damp(rate, dt);
        // On foot the player still raises the shield to block.
        if (this.isPlayer) {
          m.armL.rotation.x += (-1.15 * this.blockT - m.armL.rotation.x) * damp(16, dt);
        }
      }
    }
  }
}
