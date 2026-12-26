// A harc teljes szimulációja: mozgás, kardok, találatok, ellenfél-MI.
// Nem használ DOM-ot vagy renderelést, ezért Node alatt is tesztelhető.
// Tengelyek: +x jobbra, +y fel, -z előre (a játékosnál és az ellenfélnél is).
import { Vector3 as V3, Quaternion, Euler } from 'three';

export const STEP = 1 / 240;
export const ARENA_R = 13;
export const BLADE_LEN = 1.0;
const EYE = 1.66;
const GRAVITY = 12;

const v = (x, y, z) => new V3(x, y, z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Két szakasz legközelebbi pontjai: {d, s, t, p}. */
export function segSeg(p1, q1, p2, q2) {
  const d1 = q1.clone().sub(p1), d2 = q2.clone().sub(p2), r = p1.clone().sub(p2);
  const a = d1.dot(d1), e = d2.dot(d2), f = d2.dot(r), c = d1.dot(r), b = d1.dot(d2);
  let s = 0, t = 0;
  if (e < 1e-9) s = clamp(-c / a, 0, 1);
  else {
    const den = a * e - b * b;
    s = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0;
    t = (b * s + f) / e;
    if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); }
    else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
  }
  const A = d1.multiplyScalar(s).add(p1), B = d2.multiplyScalar(t).add(p2);
  return { d: A.distanceTo(B), s, t, p: A.lerp(B, 0.5) };
}

/** Rugósan mozgó kard: a célpózt súllyal, lendülettel követi. */
class Sword {
  constructor(hand, dir) {
    this.hand = hand.clone(); this.dir = dir.clone().normalize();
    this.handVel = v(0, 0, 0); this.dirVel = v(0, 0, 0);
    this.tHand = this.hand.clone(); this.tDir = this.dir.clone();
    this.omega = 20;
    this.wHand = v(0, 0, 0); this.wTip = v(0, 0, 0);
    this.vHand = v(0, 0, 0); this.vTip = v(0, 0, 0);
    this.fresh = true;
  }
  aim(hand, dir, omega) { this.tHand.copy(hand); this.tDir.copy(dir).normalize(); this.omega = omega; }
  step(dt, origin, quat) {
    const w = this.omega;
    for (const [x, vel, t] of [[this.hand, this.handVel, this.tHand], [this.dir, this.dirVel, this.tDir]]) {
      vel.addScaledVector(t.clone().sub(x), w * w * dt).multiplyScalar(1 / (1 + 2 * w * dt));
      x.addScaledVector(vel, dt);
    }
    this.dir.normalize();
    const hand = this.hand.clone().applyQuaternion(quat).add(origin);
    const tip = this.dir.clone().multiplyScalar(BLADE_LEN).applyQuaternion(quat).add(hand);
    if (!this.fresh) {
      this.vHand.copy(hand).sub(this.wHand).divideScalar(dt);
      this.vTip.copy(tip).sub(this.wTip).divideScalar(dt);
    }
    this.fresh = false;
    this.wHand.copy(hand); this.wTip.copy(tip);
  }
  get speed() { return this.vTip.length(); }
  /** A penge s (0..1) pontjának sebessége, élirányú és hosszirányú részre bontva. */
  velAt(s) {
    const vel = this.vHand.clone().lerp(this.vTip, s);
    const axis = this.wTip.clone().sub(this.wHand).normalize();
    const along = vel.dot(axis);
    return { along, cut: vel.addScaledVector(axis, -along).length() };
  }
  bounce(k) { this.handVel.multiplyScalar(-k); this.dirVel.multiplyScalar(-k); }
}

// Az ellenfél pózai a saját terében (y a talajtól mérve).
const pose = (hx, hy, hz, dx, dy, dz) => ({ hand: v(hx, hy, hz), dir: v(dx, dy, dz) });
const IDLE = pose(0.28, 1.12, -0.42, -0.12, 0.75, -0.65);
export const ATTACKS = {
  right: [pose(0.5, 1.5, 0.05, 0.7, 0.6, 0.35), pose(0.15, 1.38, -0.6, 0.15, 0.1, -1), pose(-0.3, 1.15, -0.42, -1, -0.15, -0.3)],
  left: [pose(-0.22, 1.45, -0.25, -0.9, 0.5, 0.25), pose(0.05, 1.35, -0.6, -0.1, 0.1, -1), pose(0.52, 1.15, -0.35, 1, -0.1, -0.3)],
  over: [pose(0.25, 1.85, -0.05, 0.1, 0.7, 0.7), pose(0.12, 1.55, -0.58, 0, 0.3, -1), pose(0, 1.02, -0.52, 0, -0.6, -0.8)],
  thrust: [pose(0.32, 1.2, 0.08, -0.05, 0.12, -1), pose(0.08, 1.38, -0.72, -0.03, 0.05, -1), pose(0.08, 1.38, -0.72, -0.03, 0.05, -1)],
};
const PART_MULT = { head: 1.8, torso: 1, arm: 0.6, leg: 0.65 };

export class Sim {
  constructor({ wins = 0, rng = Math.random } = {}) {
    this.rng = rng; this.wins = wins; this.time = 0; this.over = null;
    this.events = [];
    this.clashCd = 0;
    this.player = {
      pos: v(0, 0, 4), vel: v(0, 0, 0), vy: 0, yaw: 0, pitch: 0, hp: 100,
      // stamina: pillanatnyi szusz; energy: a plafonja, amely a harc során lassan fogy
      stamina: 100, energy: 100, winded: false, breathT: 0,
      eye: v(0, EYE, 4), quat: new Quaternion(),
      sword: new Sword(v(0.22, -0.3, -0.6), v(0, 0.35, -0.85)),
      thrustT: -1, thrustCd: 0, blocking: false, hitLock: 0, inBody: false, swinging: false, stepDist: 0,
    };
    this.enemy = {
      pos: v(0, 0, -3), vel: v(0, 0, 0), yaw: Math.PI, hp: 100, quat: new Quaternion(), energy: 100,
      sword: new Sword(IDLE.hand, IDLE.dir),
      state: 'move', t: 0, attack: null, attackCd: 1.6, strafe: 1, strafeT: 1, retreat: 0,
      noticed: false, guardDelay: -1, hitDone: false, staggerCd: 0, lean: 0, twist: 0,
      flinch: v(0, 0, 0), flinchVel: v(0, 0, 0), parts: [], joints: {}, stepDist: 0,
    };
    this.updateSkeleton();
  }

  emit(type, data = {}) { this.events.push({ type, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }
  get distance() { return Math.hypot(this.player.pos.x - this.enemy.pos.x, this.player.pos.z - this.enemy.pos.z); }

  /** input: {f, r: -1..1, jump, thrust (egyszeri), block, mx, my: -1..1} */
  step(dt, input) {
    this.time += dt;
    this.clashCd -= dt;
    this.stepPlayer(dt, input);
    this.stepEnemy(dt);
    this.separate();
    this.updateSkeleton();
    if (!this.over) this.resolveCombat(dt);
  }

  /** Erőkifejtés: a szusz fogy, és egy része tartós kimerültséggé válik. */
  spend(amount) {
    const p = this.player;
    p.stamina = Math.max(0, p.stamina - amount);
    p.energy = Math.max(35, p.energy - amount * 0.16);
  }
  /** 1: friss, 0: teljesen kifulladt. */
  get freshness() { const k = clamp(this.player.stamina / 50, 0, 1); return k * (2 - k); }

  stepPlayer(dt, input) {
    const p = this.player, e = this.enemy, dead = p.hp <= 0;
    const { mx, my } = input;

    // A tekintet lazán az ellenfélre áll, a kurzor csak kissé téríti el.
    if (!dead) {
      const toEnemy = Math.atan2(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
      p.yaw += angleDiff(toEnemy - mx * 0.2, p.yaw) * damp(7, dt);
      p.pitch += (-0.12 + my * 0.13 - p.pitch) * damp(9, dt);
    }

    let f = dead ? 0 : input.f, r = dead ? 0 : input.r;
    const n = Math.hypot(f, r); if (n > 1) { f /= n; r /= n; }
    const fresh = this.freshness;
    const speed = (f < 0 ? 2.5 : 3.2) * (p.blocking ? 0.6 : 1) * (0.5 + 0.5 * fresh);
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    const grounded = p.pos.y <= 0;
    const target = v((-sin * f + cos * r) * speed, 0, (-cos * f - sin * r) * speed);
    p.vel.lerp(target, damp(grounded ? 11 : 2, dt));
    p.pos.addScaledVector(p.vel, dt);
    if (grounded && input.jump && !dead && p.stamina > 8) { p.vy = 3.4 + 0.9 * fresh; this.spend(12); this.emit('jump'); }
    p.vy -= GRAVITY * dt;
    p.pos.y += p.vy * dt;
    if (p.pos.y <= 0) { if (p.vy < -2) this.emit('land'); p.pos.y = 0; p.vy = 0; }
    this.clampArena(p.pos);
    if (grounded) p.stepDist += p.vel.length() * dt;
    if (p.stepDist > 1.25) { p.stepDist = 0; this.emit('step'); }

    p.eye.set(p.pos.x, p.pos.y + EYE, p.pos.z);
    p.quat.setFromEuler(new Euler(p.pitch, p.yaw, 0, 'YXZ'));

    // Kard
    const s = p.sword, tired = 0.5 + 0.5 * fresh;
    p.thrustCd -= dt; p.hitLock -= dt;
    p.blocking = !!input.block && p.thrustT < 0 && !dead;
    if (input.thrust && p.thrustT < 0 && p.thrustCd <= 0 && !p.blocking && p.stamina > 10 && !dead) {
      p.thrustT = 0; this.spend(14); this.emit('swing', { who: 'player', power: 0.8 });
    }
    if (p.thrustT >= 0) {
      p.thrustT += dt;
      const aim = v(mx * 0.35 - 0.06, my * 0.4 + 0.12, -1);
      if (p.thrustT < 0.09) s.aim(v(0.2 + mx * 0.2, -0.28 + my * 0.15, -0.36), aim, 34);
      else if (p.thrustT < 0.27) s.aim(v(0.1 + mx * 0.2, -0.2 + my * 0.2, -1.05), aim, 34 * Math.max(0.7, tired));
      else { p.thrustT = -1; p.thrustCd = 0.3; }
    } else if (p.blocking) {
      const side = Math.abs(mx);
      s.aim(v(0.2 + mx * 0.38, -0.36 + my * 0.26, -0.52), v(-(1 - side) * 0.9, 0.4 + side * 0.8, -0.22), 24);
    } else {
      s.aim(v(0.2 + mx * 0.36, -0.3 + my * 0.28, -0.6), v(mx * 1.1 - 0.04, 0.35 + my * 0.9, -0.85), 27 * tired);
    }
    if (dead) s.aim(v(0.4, -0.7, -0.5), v(0.6, -0.2, -0.8), 8);
    s.step(dt, p.eye, p.quat);

    // Fáradás: a kard lengetése és a futás is erőbe kerül, pihenni csak nyugodtan lehet.
    // A kar mozgását a testhez képest mérjük, hogy a járás ne számítson lengetésnek.
    const swing = Math.max(0, s.handVel.length() + s.dirVel.length() * BLADE_LEN - 2.5);
    const run = p.vel.length();
    if (!dead) {
      if (swing > 0) this.spend(swing * dt * 7);
      if (run > 1) this.spend(run * dt * 1.7);
      if (swing === 0) {
        p.stamina += (p.blocking ? 7 : 17) * (run > 1 ? 0.12 : 1) * dt;
        if (run < 0.5 && !p.blocking) p.energy += 1.5 * dt;
      }
    }
    p.energy = Math.min(100, p.energy);
    p.stamina = clamp(p.stamina, 0, p.energy);
    if (p.stamina < 12 && !p.winded) { p.winded = true; this.emit('winded'); }
    if (p.stamina > 30) p.winded = false;
    p.breathT -= dt * (1.4 - fresh);
    if (fresh < 0.75 && p.breathT <= 0 && !dead) { p.breathT = 0.75; this.emit('breath', { power: 1 - fresh }); }
    if (s.speed > 6.5 && !p.swinging) {
      p.swinging = true;
      if (p.thrustT < 0) this.emit('swing', { who: 'player', power: clamp(s.speed / 12, 0.4, 1) });
    }
    if (s.speed < 3) p.swinging = false;
  }

  stepEnemy(dt) {
    const e = this.enemy, p = this.player, s = e.sword;
    e.t += dt; e.staggerCd -= dt; e.attackCd -= dt; e.retreat -= dt;
    // Az ellenfél is fárad: ritkábban és lassabban támad, rosszabbul hárít.
    if (e.state === 'move') e.energy = Math.min(100, e.energy + 0.8 * dt);
    const skill = Math.min(1 + this.wins * 0.12, 1.7) * (0.55 + 0.45 * e.energy / 100);
    const dist = this.distance;
    let f = 0, r = 0, lean = 0;

    if (e.hp <= 0) {
      s.aim(v(0.45, 0.95, -0.1), v(0.5, -0.1, -0.85), 7);
    } else {
      e.yaw += angleDiff(Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z), e.yaw) * damp(e.state === 'strike' ? 2 : 8, dt);
      if (this.over) { // győzelmi póz
        s.aim(v(0.35, 1.9, -0.1), v(0.1, 1, -0.1), 8);
      } else {
        ({ f, r, lean } = this.think(dt, dist, skill));
      }
    }

    const sin = Math.sin(e.yaw), cos = Math.cos(e.yaw);
    const target = v(-sin * f + cos * r, 0, -cos * f - sin * r);
    e.vel.lerp(target, damp(9, dt));
    e.pos.addScaledVector(e.vel, dt);
    this.clampArena(e.pos);
    e.stepDist += e.vel.length() * dt;
    e.lean += (lean - e.lean) * damp(12, dt);
    e.twist += (clamp(s.hand.x * 0.9 - 0.2, -0.6, 0.45) - e.twist) * damp(14, dt);
    e.flinchVel.addScaledVector(e.flinch, -180 * dt).multiplyScalar(1 - 14 * dt);
    e.flinch.addScaledVector(e.flinchVel, dt);
    e.quat.setFromEuler(new Euler(0, e.yaw, 0));
    s.step(dt, e.pos, e.quat);
  }

  setState(state) { this.enemy.state = state; this.enemy.t = 0; }

  think(dt, dist, skill) {
    const e = this.enemy, p = this.player, s = e.sword, rnd = this.rng;
    let f = 0, r = 0, lean = 0;

    // Észreveszi-e a felé induló vágást vagy szúrást?
    const threat = (p.sword.speed > 5.5 || p.thrustT >= 0) && dist < 2.4;
    if (threat && !e.noticed) {
      e.noticed = true;
      const busy = e.state === 'strike' || e.state === 'stagger';
      if (!busy && rnd() < Math.min(0.5 * skill, 0.78)) e.guardDelay = 0.05;
    }
    if (!threat && p.sword.speed < 2.5) e.noticed = false;
    if (e.guardDelay >= 0) {
      e.guardDelay -= dt;
      if (e.guardDelay < 0 && e.state !== 'strike' && e.state !== 'stagger') {
        this.setState('guard'); e.energy = Math.max(20, e.energy - 4);
        const vel = p.sword.vTip;
        e.guardHigh = p.thrustT < 0 && Math.abs(vel.y) > Math.hypot(vel.x, vel.z);
      }
    }

    switch (e.state) {
      case 'move': {
        e.strafeT -= dt;
        if (e.strafeT < 0) { e.strafe = rnd() < 0.5 ? -1 : 1; e.strafeT = 0.8 + rnd() * 1.6; }
        const want = e.retreat > 0 ? 2.9 : e.attackCd < 0.3 ? 1.9 : 2.35;
        f = clamp((dist - want) * 2.5, -1.9, 2.4) * (0.6 + 0.4 * e.energy / 100);
        r = dist < 4 ? e.strafe * 0.7 : 0;
        const sway = Math.sin(this.time * 2.3) * 0.04;
        s.aim(v(IDLE.hand.x + sway, IDLE.hand.y + sway * 0.6, IDLE.hand.z), IDLE.dir, 12);
        if (e.attackCd <= 0 && dist < 2.4) {
          const names = Object.keys(ATTACKS);
          e.attack = names[Math.floor(rnd() * names.length)];
          this.setState('windup'); this.emit('windup');
        }
        break;
      }
      case 'windup': {
        const w = ATTACKS[e.attack][0];
        s.aim(w.hand, w.dir, 13); lean = -0.06;
        f = dist > 1.9 ? 1.2 : 0;
        if (e.t > 0.62 / skill) {
          this.setState('strike'); e.hitDone = false; e.energy = Math.max(20, e.energy - 6);
          this.emit('swing', { who: 'enemy', power: 0.9 });
        }
        break;
      }
      case 'strike': {
        const k = ATTACKS[e.attack][e.t < 0.12 ? 1 : 2];
        s.aim(k.hand, k.dir, 27); lean = 0.2;
        f = dist > 1.25 && e.t < 0.2 ? 3.4 : 0;
        if (e.t > 0.34) {
          this.setState('recover');
          e.attackCd = rnd() < 0.3 * skill ? 0.1 : (1 + rnd() * 1.3) / skill;
        }
        break;
      }
      case 'recover':
        lean = 0.1;
        s.aim(IDLE.hand, IDLE.dir, 9);
        if (e.t > 0.5 / skill) { this.setState('move'); if (e.attackCd > 0.3) e.retreat = 0.5; }
        break;
      case 'guard': {
        // A pengéjét a játékos kardja elé viszi.
        const tip = p.sword.wTip.clone().sub(e.pos).applyQuaternion(e.quat.clone().invert());
        if (e.guardHigh) s.aim(v(0.42, clamp(tip.y - 0.05, 1.3, 1.75), -0.42), v(-1, 0.18, -0.12), 26);
        else s.aim(v(clamp(tip.x * 0.7, -0.35, 0.5), clamp(tip.y - 0.5, 0.7, 1.35), -0.46), v(-0.12, 1, -0.2), 26);
        f = -0.6;
        if (e.t > 0.42) this.setState('move');
        break;
      }
      case 'stagger':
        s.aim(v(0.5, 0.95, -0.25), v(0.6, 0.35, -0.6), 11); lean = -0.14; f = -0.9;
        if (e.t > 0.65 / skill) this.setState('move');
        break;
    }
    return { f, r, lean };
  }

  clampArena(pos) {
    const d = Math.hypot(pos.x, pos.z);
    if (d > ARENA_R) { pos.x *= ARENA_R / d; pos.z *= ARENA_R / d; }
  }

  separate() {
    const p = this.player.pos, e = this.enemy.pos;
    if (this.enemy.hp <= 0) return;
    const dx = p.x - e.x, dz = p.z - e.z, d = Math.hypot(dx, dz) || 1e-3, min = 0.95;
    if (d < min) {
      const k = (min - d) / d / 2;
      p.x += dx * k; p.z += dz * k; e.x -= dx * k; e.z -= dz * k;
      this.clampArena(p); this.clampArena(e);
    }
  }

  /** Csontváz (helyi tér) és a találati kapszulák (világtér). */
  updateSkeleton() {
    const e = this.enemy, j = e.joints;
    const fl = e.flinch;
    const phase = e.stepDist * 3.4;
    const moving = clamp(e.vel.length() / 1.2, 0, 1);
    const lv = e.vel.clone().applyQuaternion(e.quat.clone().invert());
    if (lv.length() > 0.01) lv.normalize();
    j.pelvis = v(0, 0.93 - Math.abs(e.lean) * 0.25, -e.lean * 0.4);
    j.chest = v(fl.x, 1.36 - Math.abs(e.lean) * 0.2, -e.lean * 1.1 + fl.z);
    j.neck = j.chest.clone().add(v(fl.x * 0.3, 0.17, -e.lean * 0.2));
    j.head = j.neck.clone().add(v(fl.x * 0.4, 0.17, fl.z * 0.4 - 0.02));
    const c = Math.cos(e.twist), sn = Math.sin(e.twist);
    // Pozitív twist: a jobb váll hátrafelé fordul.
    j.shR = j.chest.clone().add(v(0.24 * c, 0.09, 0.24 * sn));
    j.shL = j.chest.clone().add(v(-0.24 * c, 0.09, -0.24 * sn));
    j.handR = e.sword.hand.clone();
    j.handL = j.chest.clone().add(v(-0.2, -0.12, -0.36));
    j.elR = ik(j.shR, j.handR, 0.33, 0.33, v(0.7, -1, 0.3));
    j.elL = ik(j.shL, j.handL, 0.3, 0.3, v(-0.6, -1, 0.3));
    for (const [side, sx, ph, z] of [['L', -0.17, 0, -0.18], ['R', 0.17, Math.PI, 0.16]]) {
      const sw = Math.sin(phase + ph) * 0.24 * moving, up = Math.max(0, Math.cos(phase + ph)) * 0.13 * moving;
      j['hip' + side] = j.pelvis.clone().add(v(sx * 0.62, -0.03, 0));
      j['foot' + side] = v(sx * 1.15 + lv.x * sw, 0.08 + up, z + lv.z * sw);
      j['kn' + side] = ik(j['hip' + side], j['foot' + side], 0.45, 0.45, v(sx, 0, -1));
    }
    const w = (x) => x.clone().applyQuaternion(e.quat).add(e.pos);
    e.parts = [
      ['head', j.neck, j.head, 0.15], ['torso', j.pelvis, j.chest, 0.21], ['torso', j.shL, j.shR, 0.11],
      ['arm', j.shR, j.elR, 0.07], ['arm', j.shL, j.elL, 0.07], ['arm', j.elL, j.handL, 0.07],
      ['leg', j.hipL, j.knL, 0.1], ['leg', j.knL, j.footL, 0.08], ['leg', j.hipR, j.knR, 0.1], ['leg', j.knR, j.footR, 0.08],
    ].map(([part, a, b, rad]) => ({ part, a: w(a), b: w(b), r: rad }));
  }

  resolveCombat() {
    const p = this.player, e = this.enemy, ps = p.sword, es = e.sword;

    // 1. Penge a pengén
    if (this.clashCd <= 0) {
      const guard = p.blocking && p.stamina > 3;
      const reach = guard && e.state === 'strike' ? 0.24 : e.state === 'guard' ? 0.17 : 0.08;
      const c = segSeg(ps.wHand, ps.wTip, es.wHand, es.wTip);
      const rel = ps.vHand.clone().lerp(ps.vTip, c.s).sub(es.vHand.clone().lerp(es.vTip, c.t)).length();
      if (c.d < reach && rel > 3) {
        this.clashCd = 0.22; p.hitLock = 0.24;
        this.emit('clash', { pos: c.p, power: clamp(rel / 14, 0.25, 1) });
        if (!guard) ps.bounce(0.65);
        else { this.spend(9); ps.bounce(0.2); }
        if (e.state === 'strike' && !e.hitDone) {
          e.hitDone = true; es.bounce(0.7);
          if (guard || ps.speed > 5) this.setState('stagger');
          else { this.setState('recover'); e.attackCd = 0.25; }
        } else if (e.state === 'guard') {
          es.bounce(0.2);
          if (this.rng() < 0.65) e.attackCd = Math.min(e.attackCd, 0.1);
        }
        return;
      }
    }

    // 2. A játékos pengéje az ellenfélen
    let best = null;
    for (const part of e.parts) {
      const c = segSeg(ps.wHand, ps.wTip, part.a, part.b);
      if (c.d < part.r + 0.02 && (!best || c.d - part.r < best.depth)) best = { ...c, part: part.part, depth: c.d - part.r };
    }
    if (!best) p.inBody = false;
    else if (!p.inBody && p.hitLock <= 0) {
      const { along, cut } = ps.velAt(best.s);
      const kind = along > 2.5 && best.s > 0.6 && along > cut * 0.8 ? 'thrust' : cut > 4.5 ? 'cut' : null;
      if (kind) {
        const base = kind === 'thrust' ? Math.min(22, along * 3) : Math.min(17, (cut - 2.5) * 1.6);
        const dmg = base * PART_MULT[best.part] * (0.2 + 0.8 * Math.min(1, p.stamina / 50));
        p.inBody = true; p.hitLock = 0.4;
        const dir = ps.vTip.clone().normalize();
        ps.handVel.multiplyScalar(0.35); ps.dirVel.multiplyScalar(0.35);
        const local = dir.clone().applyQuaternion(e.quat.clone().invert());
        e.flinchVel.addScaledVector(v(local.x, 0, local.z), dmg * 0.14);
        e.vel.addScaledVector(v(dir.x, 0, dir.z), dmg * 0.05);
        e.hp = Math.max(0, e.hp - dmg);
        this.emit('hit', { who: 'enemy', part: best.part, kind, dmg, pos: best.p, dir });
        if (e.hp <= 0) { this.over = 'win'; this.emit('death', { who: 'enemy' }); return; }
        if (dmg > 11 && e.staggerCd <= 0 && e.state !== 'strike') { this.setState('stagger'); e.staggerCd = 1.8; }
      }
    }

    // 3. Az ellenfél pengéje a játékoson
    if (e.state === 'strike' && !e.hitDone) {
      const a = v(p.pos.x, p.pos.y + 0.2, p.pos.z), b = v(p.pos.x, p.pos.y + 1.68, p.pos.z);
      const c = segSeg(es.wHand, es.wTip, a, b);
      const { along, cut } = es.velAt(c.s);
      if (c.d < 0.23 && Math.max(along, cut) > 3) {
        e.hitDone = true;
        const part = c.t > 0.84 ? 'head' : c.t < 0.42 ? 'leg' : 'torso';
        const power = e.attack === 'thrust' ? along * 3.6 : cut * 1.7;
        const dmg = clamp(power * 1.3, 10, 25) * (part === 'head' ? 1.4 : part === 'leg' ? 0.7 : 1) * (1 + this.wins * 0.06);
        p.hp = Math.max(0, p.hp - dmg);
        const dir = es.vTip.clone().normalize();
        p.vel.addScaledVector(v(dir.x, 0, dir.z), 1.4);
        this.emit('hit', { who: 'player', part, dmg, pos: c.p, dir });
        if (p.hp <= 0) { this.over = 'lose'; this.emit('death', { who: 'player' }); }
      }
    }
  }
}

/** Kétcsontos inverz kinematika: a könyök/térd helye. */
function ik(a, b, l1, l2, pole) {
  const ab = b.clone().sub(a), d = clamp(ab.length(), 0.05, l1 + l2 - 0.002);
  ab.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const n = pole.clone().addScaledVector(ab, -pole.dot(ab)).normalize();
  return a.clone().addScaledVector(ab, x).addScaledVector(n, h);
}
