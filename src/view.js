// Látvány: aréna, közönség, gladiátor, kardok, szikra és vér.
import * as T from 'three';
import { ARENA_R, BLADE_LEN } from './sim.js';

const UP = new T.Vector3(0, 1, 0);
const V = (x, y, z) => new T.Vector3(x, y, z);
const mat = (color, rough = 0.8, metal = 0, extra) => new T.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });

const M = {
  skin: mat(0xa86f4c, 0.65), skin2: mat(0xc08a63, 0.65), bronze: mat(0xb8843c, 0.35, 0.75),
  iron: mat(0xc9d1d8, 0.22, 0.9), leather: mat(0x4a2a18, 0.85), cloth: mat(0x8c1d1a, 0.9),
  crest: mat(0xb3201c, 0.95), dark: mat(0x15100c, 1), gold: mat(0xd8a63c, 0.3, 0.8),
};

function canvasTexture(w, h, draw, rx = 1, ry = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const speckle = (g, w, h, n, cols, size) => {
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[i % cols.length]; g.globalAlpha = 0.1 + Math.random() * 0.35;
    const s = Math.random() * size + 0.5; g.fillRect(Math.random() * w, Math.random() * h, s, s);
  }
  g.globalAlpha = 1;
};

function mesh(geo, m, parent, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true;
  parent?.add(o); return o;
}
/** Végtag: kissé kúpos henger, amelyet két pont közé illesztünk. */
const limb = (parent, m, r1, r2) => mesh(new T.CylinderGeometry(r2, r1, 1, 12), m, parent);
function between(o, a, b) {
  const d = b.clone().sub(a), len = d.length();
  o.position.copy(a).addScaledVector(d, 0.5);
  o.quaternion.setFromUnitVectors(UP, d.divideScalar(len || 1)); o.scale.y = len;
}

function buildArena(scene) {
  const sand = canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#cfa46a'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 9000, ['#e6c48c', '#a87d48', '#b98d55', '#f0d5a3'], 3);
  }, 9, 9);
  const ground = mesh(new T.CircleGeometry(ARENA_R + 2, 64), mat(0xffffff, 1, 0, { map: sand }), scene);
  ground.rotation.x = -Math.PI / 2; ground.castShadow = false;

  const stone = canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#c9b18a'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, 3500, ['#8f7854', '#e2cda6', '#a68e67'], 5);
    g.strokeStyle = 'rgba(70,50,28,.55)'; g.lineWidth = 3;
    for (let y = 0, row = 0; y < h; y += 64, row++) for (let x = row % 2 ? -64 : 0; x < w; x += 128) g.strokeRect(x, y, 128, 64);
  }, 14, 1);
  const wallR = ARENA_R + 0.7;
  const wall = mesh(new T.CylinderGeometry(wallR, wallR, 3, 64, 1, true), mat(0xffffff, 0.95, 0, { map: stone, side: T.BackSide }), scene, 0, 1.5, 0);
  wall.castShadow = false;
  const trim = mesh(new T.TorusGeometry(wallR, 0.16, 8, 96), mat(0x9c2a20, 0.7), scene, 0, 3.05, 0); trim.rotation.x = Math.PI / 2;

  // Lelátó
  const seat = mat(0xb79d74, 1, 0, { side: T.DoubleSide }), profile = [];
  const TIERS = 9;
  for (let i = 0; i < TIERS; i++) profile.push(new T.Vector2(wallR + i * 1.5, 3 + i * 0.95), new T.Vector2(wallR + (i + 1) * 1.5, 3 + i * 0.95));
  mesh(new T.LatheGeometry(profile, 72), seat, scene).castShadow = false;

  // Felső árkádsor
  const topR = wallR + TIERS * 1.5, topY = 3 + (TIERS - 1) * 0.95;
  const arcade = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#bda37a'; g.fillRect(0, 0, w, h); speckle(g, w, h, 1500, ['#8f7854', '#dcc69c'], 5);
    g.fillStyle = '#38291c'; g.beginPath(); g.arc(128, 118, 62, Math.PI, 0); g.lineTo(190, 226); g.lineTo(66, 226); g.fill();
    g.fillStyle = '#d6bf95'; g.fillRect(0, 0, w, 20); g.fillRect(0, 228, w, 28);
  }, 44, 1);
  mesh(new T.CylinderGeometry(topR, topR, 5, 72, 1, true), mat(0xffffff, 1, 0, { map: arcade, side: T.BackSide }), scene, 0, topY + 2.5, 0).castShadow = false;

  // Kapuk és zászlók
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2, g = new T.Group();
    g.position.set(Math.sin(a) * (wallR - 0.06), 0, Math.cos(a) * (wallR - 0.06)); g.rotation.y = a + Math.PI; scene.add(g);
    mesh(new T.BoxGeometry(2.5, 2.6, 0.12), M.dark, g, 0, 1.3, 0);
    for (let k = -5; k <= 5; k++) mesh(new T.CylinderGeometry(0.03, 0.03, 2.6), M.leather, g, k * 0.22, 1.3, 0.12);
    for (const x of [-1.45, 1.45]) mesh(new T.CylinderGeometry(0.2, 0.25, 3, 14), seat, g, x, 1.5, 0.15);
    mesh(new T.BoxGeometry(3.5, 0.35, 0.6), seat, g, 0, 2.85, 0.1);
  }
  const banner = canvasTexture(128, 256, (g) => {
    g.fillStyle = '#8f1c1a'; g.fillRect(0, 0, 128, 256); g.strokeStyle = '#d9a941'; g.lineWidth = 8; g.strokeRect(9, 9, 110, 238);
    g.lineWidth = 7; g.beginPath(); g.arc(64, 110, 32, 0.4 + Math.PI / -2, Math.PI * 1.5 - 0.4); g.stroke();
    g.beginPath(); g.moveTo(64, 60); g.lineTo(64, 185); g.moveTo(42, 160); g.lineTo(86, 160); g.stroke();
  });
  for (let i = 0; i < 12; i++) {
    if (i % 3 === 0) continue;
    const a = i * Math.PI / 6, b = mesh(new T.PlaneGeometry(1.1, 2.2), mat(0xffffff, 0.9, 0, { map: banner, side: T.DoubleSide }), scene,
      Math.sin(a) * (wallR - 0.12), 1.75, Math.cos(a) * (wallR - 0.12));
    b.rotation.y = a + Math.PI; b.castShadow = false;
  }

  // Közönség: négy csoport, külön ütemben ugrálnak
  const crowd = [], colors = [0xc9b8a0, 0x9c3b2e, 0xe5d9c2, 0x6e5a86, 0xb98a3e, 0x54708a, 0x7d6448].map((c) => new T.Color(c));
  const people = [];
  for (let i = 0; i < TIERS - 1; i++) {
    const r = wallR + i * 1.5 + 0.9, n = Math.floor(r * Math.PI * 2 / 0.72);
    for (let k = 0; k < n; k++) if (Math.random() < 0.86) people.push([r, 3 + i * 0.95, (k + Math.random() * 0.5) / n * Math.PI * 2]);
  }
  const bodyG = new T.CapsuleGeometry(0.2, 0.42, 2, 6), headG = new T.IcosahedronGeometry(0.13, 1), tmp = new T.Object3D();
  for (let q = 0; q < 4; q++) {
    const list = people.filter((_, i) => i % 4 === q), grp = new T.Group();
    const bodies = new T.InstancedMesh(bodyG, mat(0xffffff, 1), list.length), heads = new T.InstancedMesh(headG, mat(0xa9764f, 1), list.length);
    list.forEach(([r, y, a], i) => {
      tmp.position.set(Math.sin(a) * r, y + 0.4, Math.cos(a) * r); tmp.updateMatrix(); bodies.setMatrixAt(i, tmp.matrix);
      bodies.setColorAt(i, colors[Math.floor(Math.random() * colors.length)]);
      tmp.position.y += 0.52; tmp.updateMatrix(); heads.setMatrixAt(i, tmp.matrix);
    });
    grp.add(bodies, heads); scene.add(grp); crowd.push(grp);
  }
  return crowd;
}

function buildSword(scene, guardMat) {
  const g = new T.Group(); scene.add(g);
  const L = BLADE_LEN, s = new T.Shape(), w = 0.032;
  s.moveTo(-w, 0.05); s.lineTo(-w * 0.85, L * 0.8); s.lineTo(0, L); s.lineTo(w * 0.85, L * 0.8); s.lineTo(w, 0.05); s.closePath();
  const geo = new T.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.008, bevelSegments: 1 });
  geo.translate(0, 0, -0.002);
  mesh(geo, M.iron, g);
  mesh(new T.BoxGeometry(0.012, L * 0.62, 0.02), mat(0x7d858c, 0.4, 0.9), g, 0, 0.05 + L * 0.31, 0);
  mesh(new T.BoxGeometry(0.17, 0.035, 0.05), guardMat, g, 0, 0.05, 0);
  mesh(new T.CylinderGeometry(0.017, 0.017, 0.16, 10), M.leather, g, 0, -0.04, 0);
  mesh(new T.SphereGeometry(0.033, 14, 10), guardMat, g, 0, -0.13, 0);
  g.userData.edge = V(0, 1, 0);

  // Suhintás csíkja
  const N = 14, tg = new T.BufferGeometry(), pos = new Float32Array(N * 6), col = new Float32Array(N * 6), idx = [];
  for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  tg.setAttribute('position', new T.BufferAttribute(pos, 3)); tg.setAttribute('color', new T.BufferAttribute(col, 3)); tg.setIndex(idx);
  const trail = new T.Mesh(tg, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
  trail.frustumCulled = false; scene.add(trail);
  const hist = [];

  return {
    group: g,
    reset() { hist.length = 0; },
    update(sw, tint) {
      const y = sw.wTip.clone().sub(sw.wHand).normalize();
      // Az él a mozgás irányába fordul.
      const e = g.userData.edge, want = sw.vTip.clone().addScaledVector(y, -sw.vTip.dot(y)), sp = want.length();
      if (sp > 1) { want.normalize(); if (want.dot(e) < 0) want.negate(); e.lerp(want, Math.min(0.5, sp * 0.04)); }
      e.addScaledVector(y, -e.dot(y));
      if (e.lengthSq() < 1e-4) e.set(1, 0, 0).addScaledVector(y, -y.x);
      e.normalize();
      g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(e, y, e.clone().cross(y)));
      g.position.copy(sw.wHand);
      hist.unshift({ a: sw.wHand.clone().lerp(sw.wTip, 0.45), b: sw.wTip.clone(), s: T.MathUtils.clamp((sw.speed - 4) / 9, 0, 1) });
      if (hist.length > N) hist.pop();
      for (let i = 0; i < N; i++) {
        const h = hist[Math.min(i, hist.length - 1)], k = h.s * (1 - i / (N - 1)) * 0.4;
        h.a.toArray(pos, i * 6); h.b.toArray(pos, i * 6 + 3);
        for (let c = 0; c < 3; c++) { col[i * 6 + c] = tint[c] * k * 0.15; col[i * 6 + 3 + c] = tint[c] * k; }
      }
      tg.attributes.position.needsUpdate = tg.attributes.color.needsUpdate = true;
    },
  };
}

function buildGladiator(scene) {
  const root = new T.Group(), b = {}; scene.add(root);
  b.torso = new T.Group(); root.add(b.torso);
  const chest = mesh(new T.SphereGeometry(0.235, 24, 18), M.bronze, b.torso, 0, 0.02, 0); chest.scale.set(1.06, 1.05, 0.74);
  const belly = mesh(new T.CylinderGeometry(0.2, 0.17, 0.32, 20), M.bronze, b.torso, 0, -0.2, 0); belly.scale.z = 0.76;
  for (const x of [-0.09, 0.09]) { const p = mesh(new T.SphereGeometry(0.105, 20, 14), M.bronze, b.torso, x, 0.065, -0.125); p.scale.set(1.05, 0.62, 0.36); }
  for (const x of [-0.05, 0.05]) for (const y of [-0.1, -0.19]) { const p = mesh(new T.SphereGeometry(0.05, 12, 8), M.bronze, b.torso, x, y, -0.125); p.scale.z = 0.5; }
  for (const x of [-0.25, 0.25]) { const p = mesh(new T.SphereGeometry(0.115, 16, 12), M.gold, b.torso, x, 0.11, 0); p.scale.y = 0.75; }
  b.pelvis = new T.Group(); root.add(b.pelvis);
  const hips = mesh(new T.CylinderGeometry(0.18, 0.2, 0.18, 18), M.cloth, b.pelvis); hips.scale.z = 0.8;
  const belt = mesh(new T.CylinderGeometry(0.19, 0.19, 0.07, 20), M.leather, b.pelvis, 0, 0.09, 0); belt.scale.z = 0.8;
  mesh(new T.CylinderGeometry(0.05, 0.05, 0.03, 16), M.gold, b.pelvis, 0, 0.09, -0.155).rotation.x = Math.PI / 2;
  for (let i = 0; i < 12; i++) { // bőrcsíkos szoknya
    const a = i / 12 * Math.PI * 2, s = mesh(new T.BoxGeometry(0.085, 0.3, 0.018), i % 2 ? M.leather : M.cloth, b.pelvis, Math.sin(a) * 0.2, -0.17, Math.cos(a) * 0.17);
    s.rotation.set(0.0, a, 0); s.rotateX(-0.18);
  }
  b.neck = limb(root, M.skin, 0.065, 0.06);
  b.head = new T.Group(); root.add(b.head);
  const skull = mesh(new T.SphereGeometry(0.115, 20, 16), M.skin, b.head); skull.scale.y = 1.2;
  const helm = mesh(new T.SphereGeometry(0.145, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55), M.bronze, b.head, 0, 0.02, 0.005); helm.scale.y = 1.12;
  const brim = mesh(new T.TorusGeometry(0.15, 0.018, 8, 28), M.gold, b.head, 0, 0.005, 0); brim.rotation.x = Math.PI / 2;
  mesh(new T.BoxGeometry(0.024, 0.13, 0.02), M.bronze, b.head, 0, -0.04, -0.135);
  for (const s of [-1, 1]) {
    mesh(new T.BoxGeometry(0.018, 0.15, 0.11), M.bronze, b.head, s * 0.115, -0.08, -0.055).rotation.y = s * -0.25;
    mesh(new T.SphereGeometry(0.014, 8, 6), M.dark, b.head, s * 0.045, -0.015, -0.108);
  }
  const crest = mesh(new T.TorusGeometry(0.17, 0.035, 8, 24, Math.PI * 0.95), M.crest, b.head, 0, 0.04, 0); crest.rotation.y = Math.PI / 2; crest.scale.set(1, 1.15, 0.8);
  for (const s of ['L', 'R']) {
    b['upArm' + s] = limb(root, M.skin, 0.062, 0.05); b['foreArm' + s] = limb(root, M.skin, 0.05, 0.038);
    b['bracer' + s] = limb(root, s === 'R' ? M.bronze : M.leather, 0.056, 0.047);
    b['elbow' + s] = mesh(new T.SphereGeometry(0.052, 12, 10), M.skin, root); b['hand' + s] = mesh(new T.SphereGeometry(0.052, 12, 10), M.skin, root);
    b['thigh' + s] = limb(root, M.skin, 0.1, 0.068); b['shin' + s] = limb(root, M.skin, 0.066, 0.042); b['greave' + s] = limb(root, M.bronze, 0.075, 0.053);
    b['knee' + s] = mesh(new T.SphereGeometry(0.075, 12, 10), M.bronze, root);
    b['foot' + s] = mesh(new T.BoxGeometry(0.1, 0.07, 0.25), M.leather, root);
  }
  return {
    root,
    update(e, fall) {
      const j = e.joints;
      root.position.copy(e.pos); root.quaternion.copy(e.quat);
      root.rotateX(fall * Math.PI / 2 * 0.97); root.position.y += Math.sin(fall * Math.PI / 2) * 0.17; // hanyatt esik
      const spine = j.chest.clone().sub(j.pelvis).normalize();
      b.torso.position.copy(j.chest); b.torso.quaternion.setFromUnitVectors(UP, spine); b.torso.rotateY(-e.twist);
      b.pelvis.position.copy(j.pelvis); b.pelvis.rotation.y = -e.twist * 0.4;
      b.head.position.copy(j.head); b.head.rotation.set(-e.lean * 0.5 + e.flinch.z, 0, -e.flinch.x * 2);
      between(b.neck, j.chest.clone().lerp(j.neck, 0.6), j.head);
      for (const s of ['L', 'R']) {
        const sh = j['sh' + s], el = j['el' + s], ha = j['hand' + s], hip = j['hip' + s], kn = j['kn' + s], fo = j['foot' + s];
        between(b['upArm' + s], sh, el); between(b['foreArm' + s], el, ha);
        between(b['bracer' + s], el.clone().lerp(ha, 0.3), el.clone().lerp(ha, 0.82));
        b['elbow' + s].position.copy(el); b['hand' + s].position.copy(ha);
        between(b['thigh' + s], hip, kn); between(b['shin' + s], kn, fo); between(b['greave' + s], kn.clone().lerp(fo, 0.12), kn.clone().lerp(fo, 0.85));
        b['knee' + s].position.copy(kn); b['foot' + s].position.set(fo.x, fo.y - 0.04, fo.z - 0.06);
      }
    },
  };
}

const dot = () => canvasTexture(32, 32, (g) => {
  const r = g.createRadialGradient(16, 16, 4, 16, 16, 15); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 32, 32);
});
class Particles {
  constructor(scene, n, size, additive) {
    this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ x: V(0, -9, 0), v: V(0, 0, 0), life: 0, max: 1, c: [0, 0, 0] }));
    this.g = new T.BufferGeometry();
    this.g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    this.g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3), 3));
    const o = new T.Points(this.g, new T.PointsMaterial({ size, map: dot(), alphaTest: 0.05, vertexColors: true, transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending }));
    o.frustumCulled = false; scene.add(o); this.additive = additive;
  }
  spawn(pos, vel, life, c) { const q = this.p[this.i++ % this.n]; q.x.copy(pos); q.v.copy(vel); q.life = q.max = life; q.c = c; }
  update(dt, onGround) {
    const P = this.g.attributes.position, C = this.g.attributes.color;
    this.p.forEach((q, i) => {
      if (q.life > 0) {
        q.life -= dt; q.v.y -= 9.8 * dt; q.x.addScaledVector(q.v, dt);
        if (q.x.y < 0.01) { onGround?.(q.x); q.life = 0; }
        if (q.life <= 0) q.x.y = -9;
      }
      const k = this.additive ? Math.max(0, q.life / q.max) : 1;
      P.setXYZ(i, q.x.x, q.x.y, q.x.z); C.setXYZ(i, q.c[0] * k, q.c[1] * k, q.c[2] * k);
    });
    P.needsUpdate = C.needsUpdate = true;
  }
}

export class View {
  constructor(canvas) {
    this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.r.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.r.shadowMap.enabled = true; this.r.toneMapping = T.ACESFilmicToneMapping; this.r.toneMappingExposure = 1.05;
    const sc = this.scene = new T.Scene();
    sc.fog = new T.Fog(0xe9c795, 22, 75);
    sc.background = canvasTexture(16, 256, (g) => {
      const l = g.createLinearGradient(0, 0, 0, 256);
      l.addColorStop(0, '#3f78a8'); l.addColorStop(0.55, '#b9cbd0'); l.addColorStop(1, '#f4cf98');
      g.fillStyle = l; g.fillRect(0, 0, 16, 256);
    });
    sc.background.repeat.set(1, 1);
    this.camera = new T.PerspectiveCamera(68, 1, 0.04, 120);
    sc.add(new T.HemisphereLight(0xcfe2f2, 0xb98a55, 1.5));
    const sun = this.sun = new T.DirectionalLight(0xffdca6, 3.4);
    sun.position.set(9, 15, 7); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 40 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
    sc.add(sun, sun.target);
    // Kis környezeti kép a fémek csillogásához
    const env = new T.Scene(); env.background = new T.Color(0x8fa9b8);
    const floor = new T.Mesh(new T.CircleGeometry(20, 24), new T.MeshBasicMaterial({ color: 0xc79a5e })); floor.rotation.x = -Math.PI / 2; floor.position.y = -2; env.add(floor);
    const glow = new T.Mesh(new T.SphereGeometry(2.5), new T.MeshBasicMaterial({ color: new T.Color(14, 11, 7) })); glow.position.set(6, 9, 5); env.add(glow);
    const pm = new T.PMREMGenerator(this.r); sc.environment = pm.fromScene(env, 0.03).texture; sc.environmentIntensity = 0.55; pm.dispose();

    this.crowd = buildArena(sc);
    this.foe = buildGladiator(sc);
    this.mySword = buildSword(sc, M.gold); this.foeSword = buildSword(sc, M.bronze);
    // A játékos alkarja
    this.arm = limb(sc, M.skin2, 0.062, 0.04); this.cuff = limb(sc, M.leather, 0.066, 0.05);
    this.strap = limb(sc, M.gold, 0.058, 0.055); this.fist = mesh(new T.SphereGeometry(0.052, 16, 12), M.skin2, sc); this.fist.scale.set(1, 1.15, 1);
    this.sparks = new Particles(sc, 160, 0.035, true); this.blood = new Particles(sc, 260, 0.045, false);
    this.stains = []; this.stainG = new T.CircleGeometry(1, 10);
    this.stainM = new T.MeshStandardMaterial({ color: 0x5a0d0a, roughness: 0.6, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    this.time = 0; this.reset(); this.resize();
  }
  reset() {
    this.fall = 0; this.fallV = 0; this.death = 0; this.shake = 0; this.excite = 0;
    for (const s of this.stains) this.scene.remove(s); this.stains.length = 0;
    this.mySword.reset(); this.foeSword.reset();
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.r.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.fov = w < h ? 84 : 68; this.camera.updateProjectionMatrix();
  }
  stain(x, size) {
    if (this.stains.length > 90) this.scene.remove(this.stains.shift());
    const s = new T.Mesh(this.stainG, this.stainM); s.rotation.x = -Math.PI / 2; s.rotation.z = Math.random() * 6;
    s.position.set(x.x, 0.006 + Math.random() * 0.004, x.z); s.scale.set(size, size * (0.5 + Math.random() * 0.5), 1); s.receiveShadow = true;
    this.scene.add(s); this.stains.push(s);
  }
  event(ev) {
    const rnd = (k) => (Math.random() - 0.5) * k;
    if (ev.type === 'clash') {
      this.shake = Math.max(this.shake, ev.power * 0.5);
      for (let i = 0; i < 12 + ev.power * 26; i++) this.sparks.spawn(ev.pos, V(rnd(6), Math.random() * 3.4, rnd(6)), 0.2 + Math.random() * 0.35, [1, 0.75, 0.3]);
    } else if (ev.type === 'hit') {
      this.excite = 1; this.shake = Math.max(this.shake, ev.who === 'player' ? 1 : 0.35);
      if (ev.who === 'enemy') for (let i = 0; i < 10 + ev.dmg * 1.6; i++) {
        this.blood.spawn(ev.pos, V(ev.dir.x * 2 + rnd(2.2), 0.6 + Math.random() * 2, ev.dir.z * 2 + rnd(2.2)), 2, [0.42 + Math.random() * 0.15, 0.02, 0.015]);
      }
    } else if (ev.type === 'death') this.excite = 3;
  }
  update(sim, dt) {
    this.time += dt;
    const p = sim.player, e = sim.enemy, cam = this.camera;
    if (e.hp <= 0 && this.fall < 1) {
      this.fallV += (0.6 + this.fall * 6) * dt; this.fall += this.fallV * dt;
      if (this.fall >= 1) { this.fall = 1; for (let i = 0; i < 5; i++) this.stain(e.pos.clone().add(V((Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 0.8)), 0.18 + Math.random() * 0.25); }
    }
    if (p.hp <= 0) this.death = Math.min(1, this.death + dt * 1.1);
    this.foe.update(e, this.fall);
    this.foe.root.updateMatrixWorld();
    if (this.fall > 0) { // az elejtett kard a testtel együtt dől
      const s = e.sword, h = this.foe.root.localToWorld(s.hand.clone()), t = this.foe.root.localToWorld(s.hand.clone().addScaledVector(s.dir, BLADE_LEN));
      h.y = Math.max(h.y, 0.05); t.y = Math.max(t.y, 0.03);
      this.foeSword.update({ wHand: h, wTip: t, vTip: V(0, 0, 0), speed: 0 }, [1, 0.5, 0.35]);
    } else this.foeSword.update(e.sword, [1, 0.5, 0.35]);
    this.mySword.update(p.sword, [0.9, 0.95, 1]);

    // Kar: a könyök a kamera jobb alsó sarka felé esik
    const hand = p.sword.wHand, elbow = V(0.34, -0.62, -0.2).lerp(p.sword.hand, 0.12).applyQuaternion(p.quat).add(p.eye);
    between(this.arm, elbow, hand); between(this.cuff, elbow.clone().lerp(hand, 0.35), elbow.clone().lerp(hand, 0.8));
    between(this.strap, elbow.clone().lerp(hand, 0.76), elbow.clone().lerp(hand, 0.81)); this.fist.position.copy(hand);

    // Kamera: lépésritmus, rázkódás, halál
    const bob = p.pos.y > 0 ? 0 : Math.sin(p.stepDist / 1.25 * Math.PI) * 0.022 * Math.min(1, p.vel.length() / 2);
    const d = this.death * this.death * (3 - 2 * this.death);
    // Kifulladva zihálás: lassan emelkedő-süllyedő tekintet
    const pant = (1 - sim.freshness) * (1 - d) * Math.sin(this.time * 6.5);
    cam.position.copy(p.eye); cam.position.y += pant * 0.014 + bob - d * 1.45; cam.quaternion.copy(p.quat);
    this.shake = Math.max(0, this.shake - dt * 3.5);
    const k = this.shake * this.shake * 0.035, t = this.time * 60;
    cam.rotateX(pant * 0.007); cam.rotateX(Math.sin(t) * k + d * 0.25); cam.rotateY(Math.sin(t * 1.3 + 1) * k); cam.rotateZ(Math.sin(t * 0.9) * k + d * 1.25);

    this.sun.target.position.set((p.pos.x + e.pos.x) / 2, 0, (p.pos.z + e.pos.z) / 2);
    this.sun.position.copy(this.sun.target.position).add(V(9, 15, 7));
    this.excite = Math.max(0, this.excite - dt * 0.6);
    this.crowd.forEach((g, i) => { g.position.y = Math.abs(Math.sin(this.time * (3 + i * 0.35) + i * 2)) * (0.03 + Math.min(1, this.excite) * 0.22); });
    this.sparks.update(dt); this.blood.update(dt, (x) => { if (Math.random() < 0.3) this.stain(x, 0.03 + Math.random() * 0.06); });
    this.r.render(this.scene, cam);
  }
}
