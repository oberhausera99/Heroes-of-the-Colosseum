import { Sim, STEP } from './sim.js';
import { View } from './view.js';
import { startAudio, suspendAudio, toggleMute, sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const input = { f: 0, r: 0, jump: false, thrust: false, block: false, mx: 0.25, my: 0 };
const keys = new Set();
let view, sim = new Sim(), wins = 0, mode = 'start'; // start | play | pause | over
let acc = 0, last = 0, hitstop = 0, slow = 0, locked = false, overTimer = 0;

try { view = new View(canvas); } catch (err) {
  console.error(err);
  $('text').textContent = 'A böngésző nem tudta elindítani a 3D-s megjelenítést (WebGL). Kapcsold be a hardveres gyorsítást, vagy próbáld másik böngészővel.';
  $('go').hidden = true;
}

// --- Irányítás
const MOVE = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r' };
addEventListener('keydown', (e) => {
  if (MOVE[e.code] || e.code === 'Space') { if (mode === 'play') e.preventDefault(); keys.add(e.code); }
  if (e.repeat) return;
  if (e.code === 'Space' && mode === 'play') input.jump = true;
  if ((e.code === 'KeyP' || e.code === 'Escape') && mode === 'play') pause();
  if (e.code === 'KeyM') $('muted').hidden = !toggleMute();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('mousemove', (e) => {
  if (mode !== 'play') return;
  if (locked) {
    input.mx += e.movementX * 0.0036; input.my -= e.movementY * 0.0042;
  } else { // egérzár nélkül a kurzor helye számít
    input.mx = (e.clientX / innerWidth - 0.5) * 2.5; input.my = -(e.clientY / innerHeight - 0.5) * 2.5;
  }
  const n = Math.hypot(input.mx, input.my);
  if (n > 1) { input.mx /= n; input.my /= n; }
});
addEventListener('mousedown', (e) => {
  if (mode !== 'play') return;
  if (e.button === 0) input.thrust = true;
  if (e.button === 2) input.block = true;
});
addEventListener('mouseup', (e) => { if (e.button === 2) input.block = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('blur', () => { keys.clear(); input.block = false; if (mode === 'play') pause(); });
addEventListener('resize', () => view?.resize());
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  document.body.classList.toggle('locked', locked);
  if (!locked && mode === 'play') pause();
});
async function lock() { try { await canvas.requestPointerLock?.(); } catch { /* egérzár nélkül is játszható */ } }

// --- Menü
function show(title, text, button, help) {
  $('title').textContent = title; $('text').textContent = text; $('go').textContent = button;
  $('help').hidden = !help; $('menu').hidden = false; $('go').focus();
}
function pause() {
  mode = 'pause'; suspendAudio(); if (locked) document.exitPointerLock();
  show('Szünet', 'A közönség türelmetlen.', 'Vissza a harcba', true);
}
$('go').addEventListener('click', () => {
  startAudio(); lock();
  if (mode === 'over') { wins = sim.over === 'win' ? wins + 1 : 0; sim = new Sim({ wins }); view.reset(); }
  if (mode !== 'pause') { sfx.drum(); say(wins ? `${wins + 1}. ellenfél` : 'Küzdj!'); }
  input.thrust = input.block = input.jump = false; keys.clear();
  mode = 'play'; acc = 0; $('menu').hidden = true; document.body.classList.add('playing');
});

let sayTimer;
function say(text) {
  const el = $('say'); el.textContent = text; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  clearTimeout(sayTimer); sayTimer = setTimeout(() => el.classList.remove('on'), 1100);
}

function handle(ev) {
  view.event(ev);
  switch (ev.type) {
    case 'clash': sfx.clash(ev.power); hitstop = 0.03; break;
    case 'swing': sfx.swing(ev.power); break;
    case 'step': sfx.step(); break;
    case 'breath': sfx.breath(ev.power); break;
    case 'winded': say('Kifulladtál!'); break;
    case 'land': sfx.land(); break;
    case 'hit':
      sfx.hit(Math.min(1, 0.4 + ev.dmg / 25)); sfx.cheer(0.22, 1.8); hitstop = 0.055;
      if (ev.who === 'player') { const h = $('hurt'); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); }
      else if (ev.part === 'head') say('Fejtalálat!');
      else if (ev.kind === 'thrust') say('Szúrás!');
      break;
    case 'death': slow = 1.3; sfx.drum(); sfx.cheer(0.5, 6); overTimer = 2.6; break;
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
  let sdt = 0;
  if (mode === 'play' || mode === 'over') {
    const has = (d) => [...keys].some((k) => MOVE[k] === d) ? 1 : 0;
    input.f = has('f') - has('b'); input.r = has('r') - has('l');
    hitstop -= dt; slow -= dt;
    sdt = dt * (hitstop > 0 ? 0.08 : slow > 0 ? 0.35 : 1);
    acc += sdt;
    while (acc >= STEP) {
      acc -= STEP; sim.step(STEP, input); input.thrust = input.jump = false;
      for (const ev of sim.drain()) handle(ev);
    }
    if (sim.over && mode === 'play') {
      overTimer -= dt;
      if (overTimer <= 0) {
        mode = 'over'; if (locked) document.exitPointerLock();
        const secs = Math.round(sim.time);
        if (sim.over === 'win') show('Győzelem', `Az ellenfeled ${secs} másodperc alatt elesett. A következő gyorsabb lesz.`, 'Következő ellenfél');
        else show('Elestél', wins ? `${wins} ellenfelet győztél le.` : 'A homok beissza a véred. Figyeld, honnan indul a kardja, és emeld a sajátod elé.', 'Új harc');
      }
    }
  }
  view.update(sim, sdt);
  $('hpMe').style.width = sim.player.hp + '%'; $('hpFoe').style.width = sim.enemy.hp + '%';
  $('tired').style.width = 100 - sim.player.energy + '%'; $('st').style.width = sim.player.stamina + '%'; $('st').classList.toggle('low', sim.player.stamina < 20);
}
if (view) requestAnimationFrame(frame);

// Fejlesztői kapu az automatikus böngészőteszthez
if (location.hash === '#debug') window.game = { get sim() { return sim; }, get mode() { return mode; }, input };
