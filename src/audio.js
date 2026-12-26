// Minden hang futás közben készül, nincsenek hangfájlok.
let ctx, master, noise, crowdGain;

export function startAudio() {
  if (ctx) { ctx.resume(); return; }
  try { ctx = new AudioContext(); } catch { return; }
  master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  crowdGain = ctx.createGain(); crowdGain.gain.value = 0.05; crowdGain.connect(master);
  for (const [freq, rate] of [[420, 0.7], [900, 1]]) {
    const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.2;
    s.connect(f).connect(crowdGain); s.start();
  }
}
export const suspendAudio = () => ctx?.suspend();
export function toggleMute() {
  if (!master) return false;
  const muted = master.gain.value > 0; master.gain.value = muted ? 0 : 0.6; return muted;
}

function burst(type, freq, to, dur, vol, q = 1) {
  if (!ctx) return;
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random() * 2, dur + 0.05);
}
function tone(freq, to, dur, vol, type = 'sine') {
  if (!ctx) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}

export const sfx = {
  clash(p) {
    const base = 1500 + Math.random() * 500;
    [1, 1.51, 2.27, 3.13, 4.4].forEach((m, i) => tone(base * m, base * m * 0.985, 0.55 / (1 + i * 0.5), (0.16 * p) / (1 + i * 0.6), 'triangle'));
    burst('highpass', 3000, 5000, 0.06, 0.5 * p);
  },
  hit(p) { burst('lowpass', 900, 150, 0.18, 1.1 * p); tone(130, 45, 0.16, 0.7 * p); burst('bandpass', 2600, 700, 0.1, 0.35 * p, 2); },
  swing(p) { burst('bandpass', 500, 1500, 0.2, 0.32 * p, 2.5); },
  step() { burst('lowpass', 420, 160, 0.09, 0.13); },
  breath(p) { burst('bandpass', 700, 1500, 0.32, 0.22 * p, 1.6); setTimeout(() => burst('bandpass', 1100, 420, 0.42, 0.26 * p, 1.4), 330); },
  land() { burst('lowpass', 500, 90, 0.18, 0.45); },
  drum() { tone(95, 42, 0.7, 0.9); },
  cheer(level, secs) {
    if (!ctx) return;
    const g = crowdGain.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(level, t + 0.25); g.linearRampToValueAtTime(0.05, t + secs);
  },
};
