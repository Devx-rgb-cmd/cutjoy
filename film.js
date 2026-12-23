// Reads the original video and makes the finished one.
import { Input, BlobSource, ALL_FORMATS, CanvasSink, AudioBufferSink, Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, canEncodeAudio, canEncodeVideo } from './vendor/mediabunny.js';
import { toOld } from './plan.js';
import { under } from './tune.js';

export const W = 1080, H = 1920, FPS = 30, RATE = 48000;
export class Trouble extends Error {}

export async function openVideo(file) {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  let video, audio;
  try { video = await input.getPrimaryVideoTrack(); audio = await input.getPrimaryAudioTrack(); } catch { throw new Trouble("This file isn't a video this browser can open."); }
  if (!video) throw new Trouble("There's no picture in this file.");
  if (!audio) throw new Trouble('This video has no sound, so there is no talking to edit around.');
  if (!await video.canDecode()) throw new Trouble("This browser can't read this kind of video. On an iPhone, set Camera > Formats to Most Compatible, or try Chrome or Edge.");
  if (!await audio.canDecode()) throw new Trouble("This browser can't read the sound in this video. Try Chrome or Edge.");
  return { video, audio, w: await video.getDisplayWidth(), h: await video.getDisplayHeight(), length: Math.min(await video.computeDuration(), await audio.computeDuration()) };
}

// All the sound as one channel. Speech doesn't need more, and it keeps memory low.
export async function readSound({ audio, length }, progress) {
  const pcm = new Float32Array(Math.ceil(length * RATE)), rate = await audio.getSampleRate();
  let raw = rate === RATE ? pcm : new Float32Array(Math.ceil(length * rate));
  for await (const { buffer, timestamp } of new AudioBufferSink(audio).buffers()) {
    const at = Math.round(timestamp * rate), n = buffer.numberOfChannels;
    for (let c = 0; c < n; c++) { const d = buffer.getChannelData(c); for (let i = Math.max(0, -at); i < d.length && at + i < raw.length; i++) raw[at + i] += d[i] / n; }
    progress(Math.min(1, timestamp / length));
  }
  return rate === RATE ? pcm : (await resample(raw, rate, RATE));
}
export async function resample(pcm, from, to) {
  const c = new OfflineAudioContext(1, Math.max(1, Math.ceil(pcm.length * to / from)), to), b = c.createBuffer(1, pcm.length, from), s = c.createBufferSource();
  b.copyToChannel(pcm, 0); s.buffer = b; s.connect(c.destination); s.start(); return (await c.startRendering()).getChannelData(0);
}

// findFocus looks for the part of a wide picture that moves, which is nearly always the person talking. 0 is the left edge, 1 the right.
export async function findFocus({ video, w, h, length }) {
  const n = 14, tw = 96, th = Math.max(8, Math.round(96 * h / w)), sink = new CanvasSink(video, { width: tw, height: th, fit: 'fill', poolSize: 1 }), cols = new Float64Array(tw); let old = null;
  for await (const f of sink.canvasesAtTimestamps(Array.from({ length: n * 2 }, (_, i) => length * (Math.floor(i / 2) + .5) / n + (i % 2) * .2).filter(t => t < length))) {
    if (!f) continue; const d = f.canvas.getContext('2d').getImageData(0, 0, tw, th).data;
    if (old) for (let i = 0; i < d.length; i += 4) { const v = Math.abs(d[i] - old[i]) + Math.abs(d[i + 1] - old[i + 1]) + Math.abs(d[i + 2] - old[i + 2]); if (v > 45) cols[i / 4 % tw] += v; }
    old = d;
  }
  const all = cols.reduce((a, b) => a + b, 0); if (all < 4000) return .5;
  // The middle of the busiest stretch that would fit in a tall picture.
  const wide = Math.max(1, Math.min(tw, Math.round(tw * (h * W / H) / w))); let best = -1, at = tw / 2;
  for (let i = 0; i + wide <= tw; i++) { let s = 0; for (let j = 0; j < wide; j++) s += cols[i + j] * (1 - .4 * Math.abs(j / wide - .5)); if (s > best) { best = s; at = i + wide / 2; } }
  return at / tw;
}

export const LOOKS = {
  pop: { font: 800, size: 104, fill: '#fff', hot: '#ffe14a', edge: '#160a06' },
  block: { font: 800, size: 88, fill: '#160a06', hot: '#e8330d', box: '#fff' },
  plain: { font: 600, size: 74, fill: '#fff', hot: '#fff', edge: '#160a06cc' },
  sun: { font: 800, size: 88, fill: '#160a06', hot: '#fff', box: '#ffd62e' },
  big: { font: 900, size: 150, fill: '#fff', hot: '#ff5b35', edge: '#160a06' },
};
// o says how big the picture is and where the words go. The one-drop editor always uses the usual place.
export function caption(g, group, t, look, o = { W, H, y: 1385, size: 1 }) {
  const L = { ...LOOKS[look] }; if (!LOOKS[look]) return; L.size *= o.size; if (o.hot) L.hot = o.hot; const room = o.W * .815;
  g.save(); g.textBaseline = 'alphabetic'; g.lineJoin = 'round'; g.font = `${L.font} ${L.size}px Gabarito,system-ui,sans-serif`; g.letterSpacing = '-1px';
  const space = g.measureText(' ').width, ws = group.words.map(w => ({ ...w, wide: g.measureText(w.text).width })), rows = [[]]; let x = 0;
  for (const w of ws) { if (x && x + w.wide > room) { rows.push([]); x = 0; } rows.at(-1).push(w); x += w.wide + space; }
  const line = L.size * 1.14, y0 = o.y - (rows.length - 1) * line / 2;
  rows.forEach((row, r) => {
    const wide = row.reduce((s, w) => s + w.wide, 0) + space * (row.length - 1), k = Math.min(1, o.W * .87 / wide), y = y0 + r * line;
    // Each new caption springs up to size.
    const p = Math.max(0, Math.min(1, (t - group.start + .03) / .13)), grow = look === 'plain' ? 1 : 1 - .22 * (1 - p) ** 2 + .05 * Math.sin(Math.PI * p);
    g.save(); g.translate(o.W / 2, y); g.scale(k * grow, k * grow); g.translate(-wide / 2, 0);
    if (L.box) { g.fillStyle = L.box; g.beginPath(); g.roundRect(-26, -L.size * .86, wide + 52, L.size * 1.18, 18); g.fill(); }
    let at = 0;
    for (const w of row) { const now = t >= w.start - .02 && t < Math.max(w.end, w.start + .12); if (L.edge) { g.strokeStyle = L.edge; g.lineWidth = L.size * .17; g.strokeText(w.text, at, 0); } g.fillStyle = now ? L.hot : L.fill; g.fillText(w.text, at, 0); at += w.wide + space; }
    g.restore();
  });
  g.restore();
}

// Every other cut moves in a little, which hides the jump. Not more often than every 2.5 seconds.
function zooms(keep) { let n = 0, last = -9, z = 1; return keep.map(s => { if (n - last > 2.5 && n > 0) { z = z === 1 ? 1.1 : 1; last = n; } n += s.end - s.start; return z; }); }

export async function make({ src, pcm, loud, keep, groups, frame = 'fill', focus = .5, look = 'pop', zoom = true, music = 'off' }, progress, stop) {
  const { video, w, h } = src, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { alpha: false }); g.imageSmoothingQuality = 'high';
  await Promise.all([600, 800].map(x => document.fonts.load(`${x} 80px Gabarito`)));
  const length = keep.reduce((n, s) => n + s.end - s.start, 0), frames = Math.max(1, Math.floor(length * FPS)), zs = zooms(keep), ends = []; keep.reduce((n, s) => (ends.push(n += s.end - s.start), n), 0);
  if (!await canEncodeVideo('avc', { width: W, height: H, bitrate: 9e6 })) throw new Trouble("This browser can't make MP4 videos. Try Chrome or Edge on a computer.");
  const codec = await canEncodeAudio('aac', { numberOfChannels: 1, sampleRate: RATE, bitrate: 128e3 }) ? 'aac' : 'opus';
  const target = new BufferTarget, out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }), vs = new CanvasSource(c, { codec: 'avc', bitrate: 9e6, keyFrameInterval: 2 }), as = new AudioBufferSource({ codec, bitrate: 128e3 });
  out.addVideoTrack(vs, { frameRate: FPS }); out.addAudioTrack(as); await out.start();
  const sound = await under(mix(pcm, loud, keep), music, RATE); let sent = 0;
  // Reading at the size it will be shown saves a lot of time on 4K videos.
  const big = Math.min(1, Math.max(W / w, H / h) * 1.1), sw = Math.round(w * big), sh = Math.round(h * big), sink = new CanvasSink(video, { width: sw, height: sh, fit: 'fill', poolSize: 2 });
  const tiny = document.createElement('canvas'); tiny.width = 27; tiny.height = 48; const tg = tiny.getContext('2d');
  let i = 0, gi = 0, part = 0;
  for await (const f of sink.canvasesAtTimestamps((function* () { for (let k = 0; k < frames; k++) yield toOld(keep, k / FPS); })())) {
    if (stop?.aborted) { await out.cancel(); return null; }
    const t = i / FPS; while (part < ends.length - 1 && t >= ends[part]) part++;
    if (f) {
      const z = zoom ? zs[part] : 1, all = Math.max(W / sw, H / sh), fit = Math.min(W / sw, H / sh);
      if (frame === 'fit' && all / fit > 1.02) {
        tg.drawImage(f.canvas, (27 - sw * 48 / sh) / 2, 0, sw * 48 / sh, 48); g.filter = 'blur(28px) brightness(.6)'; g.drawImage(tiny, -60, -60, W + 120, H + 120); g.filter = 'none';
        g.drawImage(f.canvas, (W - sw * fit) / 2, (H - sh * fit) / 2, sw * fit, sh * fit);
      } else { const k = all * z, dw = sw * k, dh = sh * k; g.drawImage(f.canvas, Math.min(0, Math.max(W - dw, W / 2 - focus * dw)), (H - dh) * .4, dw, dh); }
    }
    while (gi < groups.length && t >= groups[gi].end) gi++;
    if (look !== 'none' && groups[gi] && t >= groups[gi].start - .03) caption(g, groups[gi], t, look);
    await vs.add(t, 1 / FPS);
    // The sound goes in alongside the picture, a second at a time.
    while (sent < sound.length && sent / RATE < t + .5) { const n = Math.min(RATE, sound.length - sent), b = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: RATE }); b.copyToChannel(sound.subarray(sent, sent + n), 0); await as.add(b); sent += n; }
    i++; if (i % 6 === 0) progress(i / frames);
  }
  await out.finalize(); progress(1);
  return new Blob([target.buffer], { type: 'video/mp4' });
}

// mix joins the kept sound without clicks and brings the voice to a steady, normal loudness.
export function mix(pcm, loud, keep) {
  const cuts = keep.map(s => [Math.round(s.start * RATE), Math.min(pcm.length, Math.round(s.end * RATE))]), out = new Float32Array(cuts.reduce((n, [a, b]) => n + Math.max(0, b - a), 0)), fade = 288; let sum = 0, n = 0;
  for (const [a, b] of loud) for (let i = Math.floor(a * RATE); i < Math.min(pcm.length, b * RATE); i += 4) { sum += pcm[i] * pcm[i]; n++; }
  const gain = Math.min(12, .135 / Math.max(1e-4, Math.sqrt(sum / Math.max(1, n)))); let at = 0;
  for (const [a, b] of cuts) { for (let i = a; i < b; i++) { let v = pcm[i] * gain * Math.min(1, (i - a) / fade, (b - i) / fade); if (Math.abs(v) > .7) v = Math.sign(v) * (.7 + .28 * Math.tanh((Math.abs(v) - .7) / .28)); out[at++] = v; } }
  return out;
}
