// Shows, plays and saves a project. The preview and the finished file go through the same drawing and the same sound, so they match.
import { Input, BlobSource, ALL_FORMATS, CanvasSink, AudioBufferSink, Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, canEncodeAudio, canEncodeVideo } from './vendor/mediabunny.js';
import { lay, long, length, file, captions, framed } from './edit.js';
import { caption, resample, Trouble, RATE } from './film.js';
import { voiced } from './plan.js';
import { loop, effect } from './tune.js';

export const live = new Map; // what is open right now, by file id: {video, img, audio, peaks, thumbs}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// openFile reads a video, picture or sound and says what is in it. The blob itself never leaves the page.
export async function openFile(blob, name, progress = () => {}) {
  if (/^image\//.test(blob.type) || /\.(png|jpe?g|webp|gif|svg|avif)$/i.test(name)) {
    const url = URL.createObjectURL(blob), i = new Image; i.src = url; try { await i.decode(); } catch { URL.revokeObjectURL(url); throw new Trouble(`${name} isn't a picture this browser can open.`); }
    const w = i.naturalWidth || 800, h = i.naturalHeight || 800, k = Math.min(1, 2400 / Math.max(w, h)), c = canvas(Math.round(w * k), Math.round(h * k)); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    return [{ kind: 'image', w, h, length: 0 }, { img: c, thumbs: [c] }];
  }
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS }); let video, audio;
  try { video = await input.getPrimaryVideoTrack(); audio = await input.getPrimaryAudioTrack(); } catch { throw new Trouble(`${name} isn't a video, picture or sound this browser can open.`); }
  if (video && !await video.canDecode()) throw new Trouble(`This browser can't read the picture in ${name}. On an iPhone, set Camera > Formats to Most Compatible, or try Chrome or Edge.`);
  if (audio && !await audio.canDecode()) { if (!video) throw new Trouble(`This browser can't read the sound in ${name}.`); audio = null; }
  if (!video && !audio) throw new Trouble(`There is no picture or sound in ${name}.`);
  const len = Math.max(video ? await video.computeDuration() : 0, video ? 0 : await audio.computeDuration()); if (len > 3600) throw new Trouble(`${name} is longer than an hour. Trim it first.`);
  const m = { kind: video ? 'video' : 'sound', length: len, sound: !!audio, w: video ? await video.getDisplayWidth() : 0, h: video ? await video.getDisplayHeight() : 0 }, o = { video, thumbs: [] };
  if (audio) { o.audio = await sound(audio, len, progress); o.peaks = peaks(o.audio); const one = mono(o.audio); m.loud = voiced(one, RATE); m.gain = steady(one, m.loud); }
  return [m, o];
}
// Long files are kept as one channel, which halves the memory they need.
async function sound(track, len, progress) {
  const rate = await track.getSampleRate(), ch = len > 360 ? 1 : 2, raw = Array.from({ length: ch }, () => new Float32Array(Math.ceil(len * rate)));
  for await (const { buffer: b, timestamp } of new AudioBufferSink(track).buffers()) {
    const at = Math.round(timestamp * rate), n = b.numberOfChannels;
    for (let c = 0; c < ch; c++) { const src = ch === 1 ? null : b.getChannelData(Math.min(c, n - 1)), to = raw[c]; if (src) { const from = Math.max(0, -at), end = Math.min(src.length, to.length - at); if (end > from) to.set(src.subarray(from, end), at + from); } else for (let k = 0; k < n; k++) { const d = b.getChannelData(k); for (let i = Math.max(0, -at); i < d.length && at + i < to.length; i++) to[at + i] += d[i] / n; } }
    progress(Math.min(1, timestamp / len));
  }
  const data = rate === RATE ? raw : await Promise.all(raw.map(r => resample(r, rate, RATE))); return buffer(data);
}
const buffer = data => { const b = new AudioBuffer({ length: Math.max(1, data[0].length), numberOfChannels: data.length, sampleRate: RATE }); data.forEach((d, i) => b.copyToChannel(d, i)); return b; };
export const mono = b => { const a = b.getChannelData(0); if (b.numberOfChannels < 2) return a; const c = b.getChannelData(1), o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = (a[i] + c[i]) / 2; return o; };
// quiet finds the calmest hundredth of a second near a time, which is where one word ends and the next begins.
// An s or an f is quiet too, so it can end up on the wrong side. side -1 means a hiss here belongs to the word after the cut, 1 to the word before it.
export function quiet(id, t, from, to, side = 0) { const d = live.get(id)?.audio?.getChannelData(0); if (!d) return t; const n = RATE / 100;
  if (side) { // Look for the hiss itself, 30 ms or longer, and cut on its far side.
    const hiss = k => { const a = k * n; if (a < 1 || a + n > d.length) return false; let e = 0, h = 0; for (let i = a; i < a + n; i++) { e += d[i] * d[i]; h += (d[i] - d[i - 1]) ** 2; } return e / n > 2.5e-5 && h > .09 * e; }, runs = [], k = Math.round(t * 100);
    for (let j = k - (side < 0 ? 30 : 12); j <= k + (side < 0 ? 8 : 30); j++) if (hiss(j)) { const r = runs.at(-1); if (r && j - r[1] < 3) r[1] = j; else runs.push([j, j]); }
    const near = runs.filter(r => r[1] - r[0] > 1).sort((x, y) => Math.abs(x[0] + x[1] - 2 * k) - Math.abs(y[0] + y[1] - 2 * k))[0]; if (near) return (side < 0 ? near[0] - .5 : near[1] + 1.5) / 100;
  }
  let best = t, low = Infinity; for (let k = Math.round(from * 100); k <= to * 100; k++) { const a = Math.round((t + k / 100) * RATE) - n / 2; if (a < 0 || a + n > d.length) continue; let s = 0; for (let i = a; i < a + n; i += 2) s += d[i] * d[i]; s = Math.sqrt(s / n) * (1 + Math.abs(k) / 24) + 1e-5; if (s < low) { low = s; best = t + k / 100; } }
  return best; }
const PER = 50; // peaks a second
function peaks(b) { const d = b.getChannelData(0), n = RATE / PER, o = new Float32Array(Math.ceil(d.length / n)); for (let i = 0; i < o.length; i++) { let m = 0; for (let j = i * n, e = Math.min(d.length, j + n); j < e; j += 4) m = Math.max(m, Math.abs(d[j])); o[i] = m; } return o; }
// How much louder a voice has to be to sound normal.
function steady(pcm, loud) { let s = 0, n = 0; for (const [a, b] of loud) for (let i = Math.floor(a * RATE); i < Math.min(pcm.length, b * RATE); i += 4) { s += pcm[i] * pcm[i]; n++; } return Math.min(12, .135 / Math.max(1e-4, Math.sqrt(s / Math.max(1, n)))); }

// The tunes and effects that come with Cutjoy are worked out here, the first time they are used.
export async function openMade(f) {
  const d = f.tune ? await loop(f.tune, RATE) : await effect(f.effect, RATE); let s = 0, top = 0; for (const x of d) { s += x * x; top = Math.max(top, Math.abs(x)); }
  const k = f.tune ? .09 / Math.sqrt(s / d.length) : .6 / top, o = { audio: buffer([d.map(x => x * k)]), loops: !!f.tune }; o.peaks = peaks(o.audio); return o;
}

// Small pictures for the timeline, one every couple of seconds.
export async function thumbs(id, f, done) {
  const o = live.get(id); if (!o?.video) return; const n = Math.min(80, Math.max(1, Math.ceil(f.length / 2))), h = 60, w = Math.max(8, Math.round(h * f.w / f.h)); let i = 0;
  for await (const x of new CanvasSink(o.video, { width: w, height: h, fit: 'fill' }).canvasesAtTimestamps(Array.from({ length: n }, (_, k) => Math.min(f.length - .05, (k + .5) * f.length / n)))) { o.thumbs[i++] = x?.canvas || o.thumbs[i - 2]; if (i % 8 === 0) done(); }
  done();
}

// ---- Pictures
// A reel reads one clip's pictures in order, and starts again when the time jumps.
class Reel {
  constructor(track, w, h) { this.sink = new CanvasSink(track, { width: w, height: h, fit: 'fill', poolSize: 4 }); this.line = Promise.resolve(); }
  want(t) { return this.line = this.line.then(() => this.step(t)).catch(e => { if (!this.shut) console.error(e); }); }
  async step(t) {
    if (this.shut) return; const back = this.cur && t < this.cur.timestamp - 1e-3 && !(this.first && t < this.first), far = this.cur && t > (this.nxt?.timestamp ?? this.cur.timestamp) + 1.2;
    if (!this.it || back || far && this.nxt) { this.it?.return(); this.it = this.sink.canvases(Math.max(0, t)); this.cur = (await this.it.next()).value || this.cur; this.nxt = (await this.it.next()).value; if (this.cur && this.cur.timestamp > t) this.first = this.cur.timestamp; }
    while (this.nxt && this.nxt.timestamp <= t + 1e-3 && !this.shut) { this.cur = this.nxt; this.nxt = (await this.it.next()).value; }
  }
  // kick is for the preview: it never waits, and skips ahead when it falls behind.
  kick(t, done) { this.goal = t; if (this.busy) return; this.busy = true; (async () => { while (this.goal != null && !this.shut) { const g = this.goal; this.goal = null; await this.want(g); done?.(); } this.busy = false; })(); }
  close() { this.shut = true; this.it?.return().catch(() => {}); }
}

export const FILTERS = { none: '', warm: 'sepia(.22) saturate(1.2)', cool: 'hue-rotate(-12deg) saturate(.95) brightness(1.03)', vivid: 'saturate(1.5) contrast(1.08)', film: 'contrast(1.12) saturate(.85) sepia(.14)', mono: 'grayscale(1) contrast(1.1)', faded: 'contrast(.86) brightness(1.08) saturate(.8)', dream: 'brightness(1.1) saturate(1.15) contrast(.92) sepia(.1)' };
const filter = c => [FILTERS[c.filter] || '', c.bright !== 1 ? `brightness(${c.bright})` : '', c.contrast !== 1 ? `contrast(${c.contrast})` : '', c.color !== 1 ? `saturate(${c.color})` : '', c.warm > 0 ? `sepia(${c.warm * .5})` : c.warm < 0 ? `hue-rotate(${c.warm * 22}deg)` : ''].filter(Boolean).join(' ') || 'none';
const ease = q => q < .5 ? 2 * q * q : 1 - (2 - 2 * q) ** 2 / 2, clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
// How something comes in and leaves again.
function enter(kind, t, len) {
  const a = clamp(t / .32), z = clamp((len - t) / .2), o = { alpha: 1, scale: 1, dx: 0, dy: 0 }; if (kind === 'none' || kind === 'type') return o; const e = 1 - (1 - a) ** 3;
  o.alpha = Math.min(kind === 'pop' ? clamp(a * 4) : e, z); if (kind === 'pop') o.scale = .6 + .4 * e + .09 * Math.sin(Math.PI * a); if (kind === 'rise') o.dy = (1 - e) * .06; if (kind === 'slide') o.dx = (e - 1) * .5; return o;
}

export class Stage {
  // q is how big the picture is drawn: under 1 for a quick preview, 1 or more for the finished file.
  constructor(q = 1) { this.c = canvas(2, 2); this.g = this.c.getContext('2d', { alpha: false }); this.q = q; this.reels = new Map; this.bounds = new Map; this.tiny = canvas(27, 48); }
  use(c) { this.c = c; this.g = c.getContext('2d', { alpha: false }); return this; }
  size(p) { const w = 2 * Math.round(p.w * this.q / 2), h = 2 * Math.round(p.h * this.q / 2); if (this.c.width !== w || this.c.height !== h) { this.c.width = w; this.c.height = h; } }
  shown(p, t) { // what can be seen at t, from back to front
    const out = lay(p).filter(x => t >= x.start - 1e-6 && t < x.end - 1e-6).map(x => ({ ...x, main: true })); return [...out, ...p.over.filter(c => t >= c.at && t < c.at + long(c)).map(c => ({ c, start: c.at, end: c.at + long(c), mix: 0 }))];
  }
  reel(p, x) {
    const f = file(p, x.c), o = live.get(x.c.file); if (!o?.video) return null; const cut = framed(x.c), wide = p.w / (f.w * cut.w), tall = p.h / (f.h * cut.h), k = Math.min(1, (x.c.fit === 'fill' ? Math.max(wide, tall) : Math.min(wide, tall)) * x.c.scale * this.q * 1.1), step = Math.max(.1, Math.ceil(k * 8) / 8), key = x.c.file + step; let r = this.reels.get(x.c.id);
    if (r?.key !== key) { r?.close(); r = new Reel(o.video, Math.max(2, Math.round(f.w * step)), Math.max(2, Math.round(f.h * step))); r.key = key; this.reels.set(x.c.id, r); } return r;
  }
  src = (x, t) => clamp(x.c.in + (t - x.start) * x.c.speed, x.c.in, x.c.out - .001);
  tidy(keep) { for (const [id, r] of this.reels) if (!keep.has(id)) { r.close(); this.reels.delete(id); } }
  // look asks for the pictures needed at t, and for the next clip a little early so a cut doesn't stutter.
  look(p, t, done) { const now = this.shown(p, t), soon = lay(p).filter(x => x.start > t && x.start < t + 1), keep = new Set; for (const x of now) { keep.add(x.c.id); this.reel(p, x)?.kick(this.src(x, t), done); } for (const x of soon.slice(0, 2)) { keep.add(x.c.id); const r = this.reel(p, x); if (r && !r.it) r.kick(x.c.in); } this.tidy(keep); }
  // has says whether every picture for t is here. Until then the last one stays up, so a jump never flashes black.
  has(p, t) { return this.shown(p, t).every(x => !live.get(x.c.file)?.video || this.reels.get(x.c.id)?.cur); }
  async ready(p, t) { const now = this.shown(p, t); this.tidy(new Set(now.map(x => x.c.id))); await Promise.all(now.map(x => this.reel(p, x)?.want(this.src(x, t)))); }
  close() { this.tidy(new Set); }

  draw(p, t, groups = captions(p)) {
    this.size(p); const { g, q } = this; this.bounds.clear(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.filter = 'none'; g.fillStyle = p.bg; g.fillRect(0, 0, this.c.width, this.c.height); g.setTransform(q, 0, 0, q, 0, 0); g.imageSmoothingQuality = 'high';
    const now = this.shown(p, t), row = now.filter(x => x.main), next = row.length > 1 ? row.at(-1) : null;
    if (next && next.mix) this.change(p, t, row.at(-2), next, ease(clamp((t - next.start) / next.mix))); else if (row.length) this.clip(p, t, row.at(-1));
    for (const x of now) if (!x.main) this.clip(p, t, x);
    if (p.cap.on) { const s = groups.find(s => t >= s.start - .03 && t < s.end); if (s) { const u = Math.min(p.w, p.h) / 1080; g.save(); g.scale(u, u); caption(g, s, t, p.cap.look, { W: p.w / u, H: p.h / u, y: p.cap.y * p.h / u, size: p.cap.size, hot: p.cap.hot }); g.restore(); } }
    for (const x of p.text) if (t >= x.at && t < x.at + long(x)) this.text(p, t, x);
  }
  change(p, t, a, b, q) {
    const { g } = this, one = (x, f) => { g.save(); f?.(); this.clip(p, t, x); g.restore(); }, kind = b.c.trans;
    if (kind === 'black') return q < .5 ? one(a, () => { this.fade = 1 - q * 2; }) : one(b, () => { this.fade = q * 2 - 1; });
    if (kind === 'slide') { one(a); return one(b, () => g.translate((1 - q) * p.w, 0)); }
    if (kind === 'push') { one(a, () => g.translate(0, -q * p.h)); return one(b, () => g.translate(0, (1 - q) * p.h)); }
    if (kind === 'wipe') { one(a); return one(b, () => { g.beginPath(); g.rect(0, 0, p.w * q, p.h); g.clip(); }); }
    if (kind === 'zoom') { one(b); return one(a, () => { this.fade = 1 - q; const z = 1 + q * .8; g.translate(p.w / 2, p.h / 2); g.scale(z, z); g.translate(-p.w / 2, -p.h / 2); }); }
    if (kind === 'circle') { one(a); return one(b, () => { g.beginPath(); g.arc(p.w / 2, p.h / 2, q * Math.hypot(p.w, p.h) / 2 + .01, 0, 7); g.clip(); }); }
    one(a); one(b, () => { this.fade = q; });
  }
  clip(p, t, x) {
    const { g } = this, { c } = x, f = file(p, c), o = live.get(c.file), pic = o?.img || this.reels.get(c.id)?.cur?.canvas, fade = this.fade ?? 1; this.fade = null; if (!f || !pic) return;
    const cut = framed(c), fw = f.w * cut.w, fh = f.h * cut.h, part = [pic.width * cut.x, pic.height * cut.y, pic.width * cut.w, pic.height * cut.h];
    const len = x.end - x.start, s = t - x.start, e = enter(c.anim, s, len), all = Math.max(p.w / fw, p.h / fh), fit = Math.min(p.w / fw, p.h / fh), go = c.move === 'in' ? 1 + .14 * s / len : c.move === 'out' ? 1.14 - .14 * s / len : 1;
    const k = (c.fit === 'fill' ? all : fit) * c.scale * e.scale * go, w = fw * k, h = fh * k, cx = p.w * (.5 + c.x + e.dx), cy = p.h * (.5 + c.y + e.dy);
    g.save(); g.globalAlpha = c.opacity * e.alpha * fade;
    if (c.fit === 'blur' && all / fit > 1.02) { const tg = this.tiny.getContext('2d'), r = Math.max(27 / fw, 48 / fh); tg.drawImage(pic, ...part, (27 - fw * r) / 2, (48 - fh * r) / 2, fw * r, fh * r); g.filter = `blur(${28 * this.q}px) brightness(.6)`; g.drawImage(this.tiny, -60, -60, p.w + 120, p.h + 120); }
    g.translate(cx, cy); g.rotate(c.rot * Math.PI / 180); if (c.flip) g.scale(-1, 1); g.filter = filter(c);
    if (c.shape !== 'none') { g.beginPath(); if (c.shape === 'circle') g.arc(0, 0, Math.min(w, h) / 2, 0, 7); else g.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * .08); g.clip(); }
    g.drawImage(pic, ...part, -w / 2, -h / 2, w, h); g.restore(); const round = c.shape === 'circle' ? Math.min(w, h) : 0; this.bounds.set(c.id, { x: cx, y: cy, w: round || w, h: round || h, rot: c.rot });
  }
  text(p, t, c) {
    const { g } = this, s = t - c.at, e = enter(c.anim, s, long(c)), u = Math.min(p.w, p.h) / 1080, size = c.size * c.scale * u; g.save(); g.font = `${c.weight} ${size}px ${c.font === 'Gabarito' ? 'Gabarito,' : `"${c.font}",`}system-ui,sans-serif`; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.textAlign = 'center';
    const all = c.anim === 'type' ? c.text.slice(0, Math.ceil(s * 22)) : c.text, room = p.w * .92, fold = s => s.split('\n').flatMap(line => { const out = ['']; for (const w of line.split(' ')) { const tryit = out.at(-1) ? out.at(-1) + ' ' + w : w; if (out.at(-1) && g.measureText(tryit).width > room) out.push(w); else out[out.length - 1] = tryit; } return out; });
    const full = fold(c.text), rows = fold(all), step = size * 1.14, w = Math.max(...full.map(r => g.measureText(r).width)), h = step * full.length, cx = p.w * (.5 + c.x + e.dx), cy = p.h * (.5 + c.y + e.dy);
    g.globalAlpha = c.opacity * e.alpha; g.translate(cx, cy); g.rotate(c.rot * Math.PI / 180); g.scale(e.scale, e.scale);
    rows.forEach((r, i) => { if (!r) return; const y = (i - (full.length - 1) / 2) * step, wide = g.measureText(r).width; if (c.back) { g.fillStyle = c.back; g.beginPath(); g.roundRect(-wide / 2 - size * .26, y - step * .54, wide + size * .52, step * 1.08, size * .2); g.fill(); } if (c.edge && !c.back) { g.strokeStyle = '#160a06'; g.lineWidth = size * .16; g.strokeText(r, 0, y); } g.fillStyle = c.color; g.fillText(r, 0, y); });
    g.restore(); this.bounds.set(c.id, { x: cx, y: cy, w: w + size * .5, h: h + size * .16, rot: c.rot });
  }
}

// ---- Sound
// Everything that can be heard, with the times it plays.
function voices(p) {
  const out = []; for (const x of lay(p)) out.push({ ...x }); for (const c of [...p.over, ...p.sound]) out.push({ c, start: c.at, end: c.at + long(c), mix: 0, tail: 0 });
  return out.filter(x => x.c.vol > 0 && live.get(x.c.file)?.audio);
}
function talking(p) { const out = []; for (const x of voices(p)) { const f = file(p, x.c); if (!f.talk || !f.loud) continue; for (const [a, b] of f.loud) { const s = Math.max(a, x.c.in), e = Math.min(b, x.c.out); if (e > s) out.push([x.start + (s - x.c.in) / x.c.speed, x.start + (e - x.c.in) / x.c.speed]); } } return out.sort((a, b) => a[0] - b[0]); }
// Music goes down to under half while someone talks, sliding there and back.
function ducker(p) { const list = talking(p); let i = 0, last = -1; return t => { if (t < last) i = 0; last = t; while (i < list.length && list[i][1] < t - .4) i++; let d = .4; for (let k = i; k < list.length && list[k][0] < t + .4; k++) d = Math.min(d, Math.max(0, list[k][0] - t, t - list[k][1])); return .42 + .58 * d / .4; }; }

const stretched = new Map;
// stretch changes how fast a sound plays without changing how high it is, by overlapping short pieces where they match best.
export function stretch(chans, v) {
  const N = 2048, H = N / 2, n = Math.max(1, Math.round(chans[0].length / v)), out = chans.map(() => new Float32Array(n + N)), win = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N)), a = chans[0]; let from = 0;
  for (let k = 0; k * H < n; k++) {
    const goal = Math.round(k * H * v); let at = goal; if (k) { const next = from + H; let best = -Infinity; for (let d = -480; d <= 480; d += 12) { const s = goal + d; if (s < 0 || s + H > a.length) continue; let c = 0; for (let i = 0; i < H; i += 8) c += a[s + i] * (a[next + i] || 0); if (c > best) { best = c; at = s; } } }
    from = at; for (let c = 0; c < chans.length; c++) for (let i = 0; i < N; i++) out[c][k * H + i] += (chans[c][at + i] || 0) * (k ? win[i] : i < H ? 1 : win[i]);
  }
  return out.map(o => o.subarray(0, n));
}
export function prepare(p) { const keep = new Set; for (const x of voices(p)) { if (x.c.speed === 1) continue; const { c } = x, key = [c.file, c.in, c.out, c.speed].join(); keep.add(key); if (!stretched.has(key)) { const b = live.get(c.file).audio; stretched.set(key, buffer(stretch(Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i).subarray(Math.floor(c.in * RATE), Math.ceil(c.out * RATE))), c.speed))); } } for (const k of stretched.keys()) if (!keep.has(k)) stretched.delete(k); }
const CURVE = Float32Array.from({ length: 8193 }, (_, i) => { const v = (i / 4096 - 1) * 4; return Math.abs(v) > .7 ? Math.sign(v) * (.7 + .28 * Math.tanh((Math.abs(v) - .7) / .28)) : v; });
// schedule lines up everything between two times. `at` is when that starts on the sound clock.
export function schedule(ctx, p, from, until, at) {
  const out = ctx.createGain(), soft = ctx.createWaveShaper(), duck = ducker(p), nodes = []; out.gain.value = .25; soft.curve = CURVE; out.connect(soft).connect(ctx.destination);
  for (const x of voices(p)) {
    const a = Math.max(from, x.start), b = Math.min(until, x.end); if (b - a < .01) continue; const { c } = x, f = file(p, c), o = live.get(c.file), s = ctx.createBufferSource(), g = ctx.createGain(), e = ctx.createGain(), into = a - x.start, begin = at + a - from, vol = c.vol * (c.level ? f.gain || 1 : 1), n = Math.max(2, Math.ceil((b - a) * 60));
    s.buffer = c.speed === 1 ? o.audio : stretched.get([c.file, c.in, c.out, c.speed].join()); if (!s.buffer) continue;
    g.gain.setValueCurveAtTime(Float32Array.from({ length: n }, (_, i) => { const t = a + (b - a) * i / (n - 1), q = t - x.start, r = x.end - t; return vol * (c.fadeIn ? clamp(q / c.fadeIn) : 1) * (c.fadeOut ? clamp(r / c.fadeOut) : 1) * (x.mix ? clamp(q / x.mix) : 1) * (x.tail ? clamp(r / x.tail) : 1) * (c.duck ? duck(t) : 1); }), begin, b - a);
    if (a > from || into === 0) { e.gain.setValueAtTime(0, begin); e.gain.linearRampToValueAtTime(1, begin + .005); } if (b === x.end) { e.gain.setValueAtTime(1, Math.max(begin + .005, begin + b - a - .005)); e.gain.linearRampToValueAtTime(0, begin + b - a); }
    s.connect(g).connect(e).connect(out); if (o.loops) { s.loop = true; s.start(begin, (c.in + into) % s.buffer.duration, b - a); } else s.start(begin, (c.speed === 1 ? c.in : 0) + into, b - a); nodes.push(s);
  }
  return () => { for (const s of nodes) try { s.stop(); } catch {} out.disconnect(); };
}
async function hearing(p, from, until) { const c = new OfflineAudioContext(2, Math.max(1, Math.round((until - from) * RATE)), RATE); schedule(c, p, from, until, 0); return c.startRendering(); }

// ---- The finished file
export async function save(p, { short = 1080, fps = 30 }, progress, stop) {
  const len = length(p); if (!len) throw new Trouble('There is nothing on the timeline yet.'); const q = short / Math.min(p.w, p.h), st = new Stage(q); st.size(p); const { width: w, height: h } = st.c, bitrate = Math.round(Math.min(6e7, Math.max(2e6, w * h * fps * .145)));
  if (!await canEncodeVideo('avc', { width: w, height: h, bitrate })) throw new Trouble(short > 1080 ? "This browser can't make a video that big. Try a smaller size." : "This browser can't make MP4 videos. Try Chrome or Edge on a computer.");
  const codec = await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: RATE, bitrate: 192e3 }) ? 'aac' : 'opus'; await fonts(p); prepare(p);
  const target = new BufferTarget, out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target }), vs = new CanvasSource(st.c, { codec: 'avc', bitrate, keyFrameInterval: 2 }), as = new AudioBufferSource({ codec, bitrate: 192e3 });
  out.addVideoTrack(vs, { frameRate: fps }); out.addAudioTrack(as); await out.start(); const frames = Math.max(1, Math.round(len * fps)), groups = captions(p); let heard = 0;
  try {
    for (let i = 0; i < frames; i++) {
      if (stop?.aborted) { await out.cancel(); return null; }
      const t = i / fps; await st.ready(p, t); st.draw(p, t, groups); await vs.add(t, 1 / fps);
      while (heard < len && heard < t + 1) { const to = Math.min(len, heard + 10); await as.add(await hearing(p, heard, to)); heard = to; }
      if (i % 5 === 0) progress(i / frames);
    }
    await out.finalize();
  } finally { st.close(); }
  progress(1); return new Blob([target.buffer], { type: 'video/mp4' });
}
export const fonts = p => Promise.all([600, 800, 900].map(w => document.fonts.load(`${w} 80px Gabarito`)));
