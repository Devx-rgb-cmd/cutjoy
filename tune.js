// Background music, written here note by note, so nobody else owns it and nothing has to be downloaded.
const CHORDS = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
export const TUNES = { soft: { bpm: 80 }, upbeat: { bpm: 112 } };

// loop renders eight bars twice and keeps the second time round, so the end runs into the start.
async function loop(kind, rate) {
  const beat = 60 / TUNES[kind].bpm, bars = 8, long = Math.round(bars * 4 * beat * rate), c = new OfflineAudioContext(1, long * 2, rate);
  const hiss = c.createBuffer(1, rate / 2, rate), h = hiss.getChannelData(0); let seed = 11; for (let i = 0; i < h.length; i++) { seed = seed * 16807 % 2147483647; h[i] = seed / 1073741823.5 - 1; }
  const env = (at, vol, len) => { const g = c.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .008); g.gain.exponentialRampToValueAtTime(.0005, at + len); g.connect(c.destination); return g; };
  const note = (f, at, len, vol, type = 'triangle') => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.connect(env(at, vol, len)); o.start(at); o.stop(at + len); };
  // Held notes that swell in and overlap the next chord, so a soft tune doesn't thump on every bar.
  const hold = (f, at, len, vol, type) => { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + .35); g.gain.setValueAtTime(vol, at + len); g.gain.linearRampToValueAtTime(0, at + len + .4); o.connect(g).connect(c.destination); o.start(at); o.stop(at + len + .4); };
  const kick = at => { const o = c.createOscillator(); o.frequency.setValueAtTime(130, at); o.frequency.exponentialRampToValueAtTime(46, at + .11); o.connect(env(at, .5, .24)); o.start(at); o.stop(at + .25); };
  const tick = (at, vol, len, low) => { const n = c.createBufferSource(), f = c.createBiquadFilter(); n.buffer = hiss; f.type = 'highpass'; f.frequency.value = low; n.connect(f).connect(env(at, vol, len)); n.start(at); n.stop(at + len); };
  for (let bar = 0; bar < bars * 2; bar++) {
    const ch = CHORDS[bar % 4], at = bar * 4 * beat;
    if (kind === 'soft') { for (const f of ch) hold(f, at, 4 * beat, .06, 'triangle'); for (let i = 0; i < 8; i++) note(ch[[0, 1, 2, 1, 2, 1, 0, 1][i]] * 2, at + i * beat / 2, .7, .07, 'sine'); hold(ch[0] / 2, at, 4 * beat, .1, 'sine'); }
    else for (let i = 0; i < 4; i++) { const b = at + i * beat; kick(b); if (i % 2) tick(b, .16, .13, 1500); tick(b + beat / 2, .09, .05, 7000); note(ch[0] / 2, b + beat / 2, .24, .26); for (let k = 0; k < 4; k++) note(ch[(i * 4 + k * 2 + (bar % 2)) % 3] * (k === 3 ? 4 : 2), b + k * beat / 4, .17, .075); }
  }
  return (await c.startRendering()).getChannelData(0).slice(long);
}

// under lays the tune beneath the voice: quiet while someone talks, a little louder in between.
export async function under(voice, kind, rate) {
  if (!TUNES[kind]) return voice;
  const t = await loop(kind, rate), out = new Float32Array(voice.length), n = Math.round(rate / 100); let sum = 0; for (const x of t) sum += x * x;
  const k = 1 / Math.sqrt(sum / t.length), end = voice.length; let g = .05;
  for (let i = 0; i < end; i += n) {
    let v = 0; const z = Math.min(end, i + n); for (let j = i; j < z; j++) v = Math.max(v, Math.abs(voice[j]));
    const want = v > .04 ? .026 : .05, next = g + (want - g) * (want < g ? .35 : .05);
    for (let j = i; j < z; j++) out[j] = Math.max(-.99, Math.min(.99, voice[j] + t[j % t.length] * k * (g + (next - g) * (j - i) / n) * Math.min(1, j / (rate * .05), (end - j) / (rate * .5)))); g = next;
  }
  return out;
}