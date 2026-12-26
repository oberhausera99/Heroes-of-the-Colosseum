import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim, STEP, ATTACKS, ARENA_R } from '../src/sim.js';

const none = { f: 0, r: 0, jump: false, thrust: false, block: false, mx: 0, my: 0 };
function seeded(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function run(sim, secs, input = () => none) {
  const ev = [];
  for (let t = 0; t < secs; t += STEP) { sim.step(STEP, { ...none, ...input(t, sim) }); ev.push(...sim.drain()); }
  return ev;
}
// Mozdulatlan bábu, adott távolságra
function dummy(dist) {
  const sim = new Sim({ rng: () => 0.99 });
  sim.think = () => ({ f: 0, r: 0, lean: 0 });
  sim.player.pos.set(0, 0, dist); sim.enemy.pos.set(0, 0, 0);
  return sim;
}
const enemyHits = (ev) => ev.filter((e) => e.type === 'hit' && e.who === 'enemy');

test('vízszintes vágás egyszer talál', () => {
  const sim = dummy(1.4);
  run(sim, 0.6, () => ({ mx: 0.95, my: 0.1 }));
  const hits = enemyHits(run(sim, 0.5, () => ({ mx: -0.95, my: 0.1 })));
  assert.equal(hits.length, 1); assert.equal(hits[0].kind, 'cut');
});
test('szúrás talál, és szúrásnak számít', () => {
  const sim = dummy(1.75);
  run(sim, 0.4);
  const hits = enemyHits(run(sim, 0.6, (t) => ({ thrust: t < 0.01 })));
  assert.equal(hits.length, 1); assert.equal(hits[0].kind, 'thrust');
});
test('lassú penge és túl messzi vágás nem sebez', () => {
  const slow = dummy(1.4);
  run(slow, 0.6, () => ({ mx: 0.95 }));
  assert.equal(enemyHits(run(slow, 4, (t) => ({ mx: 0.95 - t * 0.47 }))).length, 0);
  const far = dummy(3);
  assert.equal(enemyHits(run(far, 3, (t) => ({ mx: Math.sin(t * 14) }))).length, 0);
});

function attack(name, input) {
  const sim = new Sim({ rng: () => 0.99 });
  sim.player.pos.set(0, 0, 2); sim.enemy.pos.set(0, 0, 0);
  run(sim, 0.3, input);
  sim.enemy.attack = name; sim.enemy.attackCd = 9; sim.setState('windup');
  return { sim, ev: run(sim, 1.1, input) };
}
for (const name of Object.keys(ATTACKS)) {
  test(`${name}: talál a védtelen játékoson`, () => assert.ok(attack(name, () => ({ mx: 0.9, my: -0.4 })).sim.player.hp < 100));
  test(`${name}: középső védéssel hárítható`, () => {
    const { sim, ev } = attack(name, () => ({ block: true, my: 0.1 }));
    assert.equal(sim.player.hp, 100); assert.ok(ev.some((e) => e.type === 'clash'));
  });
  test(`${name}: hátralépéssel kikerülhető`, () => assert.equal(attack(name, (t, s) => ({ f: s.enemy.state === 'move' ? 0 : -1, mx: 0.9, my: -0.4 })).sim.player.hp, 100));
}
test('ugrás felemel, majd visszaér a földre; a fal megállít', () => {
  const sim = dummy(5); let top = 0;
  run(sim, 1.5, (t) => { top = Math.max(top, sim.player.pos.y); return { jump: t < 0.01 }; });
  assert.ok(top > 0.5); assert.equal(sim.player.pos.y, 0);
  run(sim, 12, () => ({ f: -1 }));
  assert.ok(Math.hypot(sim.player.pos.x, sim.player.pos.z) <= ARENA_R + 1e-6);
});
test('a harc halálig tart: a tétlen játékos veszít, a védekező játékos jobban jár, mint a csapkodó', () => {
  const N = 30, stats = {};
  for (const style of ['csapkodó', 'védekező']) {
    let wins = 0, time = 0;
    for (let i = 0; i < N; i++) {
      const sim = new Sim({ rng: seeded(100 + i) });
      for (let k = 0; k < 180 && !sim.over; k++) run(sim, 1, (t, s) => {
        const danger = s.enemy.state === 'windup' && s.enemy.t > 0.25 || s.enemy.state === 'strike';
        if (danger && style === 'védekező') return { block: true };
        return { f: s.distance > 1.4 ? 1 : 0, mx: s.player.stamina > 30 || style === 'csapkodó' ? Math.sign(Math.sin(s.time * 7)) * 0.9 : 0.5, my: 0.1 };
      });
      assert.ok(sim.over, 'a harcnak véget kell érnie');
      assert.ok(Number.isFinite(sim.enemy.pos.x + sim.player.sword.wTip.x));
      time += sim.time; if (sim.over === 'win') wins++;
    }
    stats[style] = wins; console.log(`${style}: ${wins}/${N} győzelem, átlag ${(time / N).toFixed(1)} s`);
  }
  for (let i = 0; i < 5; i++) { const idle = new Sim({ rng: seeded(i) }); run(idle, 60); assert.equal(idle.over, 'lose'); }
  assert.ok(stats['védekező'] > stats['csapkodó']);
});

// Fáradás: ellenfél nélküli erőpróba
const flail = (t) => ({ mx: Math.sin(t * 12) * 0.95, my: 0.1 });
function peak(sim, input) { let sp = 0; run(sim, 1.5, (t) => { sp = Math.max(sp, sim.player.sword.speed); return input(t); }); return sp; }
test('a hosszú csapkodás lelassítja a kardot és tartósan kimerít', () => {
  const sim = dummy(9), before = peak(sim, flail);
  run(sim, 20, flail);
  assert.ok(sim.player.stamina < 12, `szusz: ${sim.player.stamina}`);
  const after = peak(sim, flail);
  console.log(`csúcssebesség: ${before.toFixed(1)} -> ${after.toFixed(1)} m/s, erőnlét: ${sim.player.energy.toFixed(0)}`);
  assert.ok(after < before * 0.75); assert.ok(sim.player.energy < 60);
});
test('a futás kifáraszt és lelassít, pihenve visszajön a szusz', () => {
  const sim = dummy(9), circle = () => ({ r: 1 });
  run(sim, 1, circle); const v0 = sim.player.vel.length();
  let empty = 0; run(sim, 60, (t) => { if (!empty && sim.player.stamina < 12) empty = t; return circle(); });
  const v1 = sim.player.vel.length();
  console.log(`futás: ${v0.toFixed(1)} -> ${v1.toFixed(1)} m/s, kifulladás ${empty.toFixed(0)} s után`);
  assert.ok(v1 < v0 * 0.8); assert.ok(empty > 10);
  run(sim, 5); assert.ok(sim.player.stamina > 35);
  assert.ok(sim.player.stamina <= sim.player.energy);
});
test('nyugodt kardtartás és lassú mozdulat nem fáraszt', () => {
  const sim = dummy(9);
  run(sim, 1); run(sim, 10, (t) => ({ mx: Math.sin(t) * 0.5 }));
  assert.ok(sim.player.stamina > 95);
});
test('az ellenfél is fárad a támadásoktól', () => {
  const sim = new Sim({ rng: seeded(3) });
  run(sim, 40, (t, s) => { s.player.hp = 100; return { block: true }; });
  assert.ok(sim.enemy.energy < 75, `erőnlét: ${sim.enemy.energy}`);
});
