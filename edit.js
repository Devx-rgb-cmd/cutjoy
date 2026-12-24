// The project and every change to it. No browser features in here, so it can be tested on its own.
// main is the row that plays one clip after another. over, text and sound are free: each item says where it starts, in `at`.
import { group, plan } from './plan.js';

let n = 0; export const uid = () => Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 6);
export const FREE = ['over', 'text', 'sound'], SHAPES = { tall: [1080, 1920], wide: [1920, 1080], square: [1080, 1080], portrait: [1080, 1350] };
export const project = (shape = 'tall') => ({ v: 1, id: uid(), name: 'New video', w: SHAPES[shape][0], h: SHAPES[shape][1], bg: '#000000', files: [], main: [], over: [], text: [], sound: [], cap: { on: true, look: 'pop', y: .72, size: 1, hot: '' } });
const LOOK = { bright: 1, contrast: 1, color: 1, warm: 0, filter: 'none' };
export const clip = (f, o = {}) => ({ id: uid(), file: f.id, in: 0, out: f.kind === 'image' ? 4 : f.length, speed: 1, vol: 1, level: !!f.talk, fadeIn: 0, fadeOut: 0, fit: 'fill', x: 0, y: 0, scale: 1, rot: 0, opacity: 1, flip: false, move: 'none', shape: 'none', anim: 'none', trans: '', tlen: .5, ...LOOK, ...o });
export const words = (o = {}) => ({ id: uid(), in: 0, out: 3, speed: 1, at: 0, text: 'Your text', font: 'Gabarito', weight: 800, size: 110, color: '#ffffff', back: '', edge: true, x: 0, y: 0, scale: 1, rot: 0, opacity: 1, anim: 'pop', ...o });
export const tune = (f, o = {}) => ({ id: uid(), file: f.id, in: 0, out: f.length, speed: 1, vol: 1, level: false, fadeIn: 0, fadeOut: 0, duck: false, at: 0, ...o });

// framed says which part of a picture is left after cropping, as shares of its width and height.
// Left and right are the sides as they are seen, so a mirrored clip reads them the other way round.
export function framed(c) {
  const v = k => Math.max(0, Math.min(.45, c[k] || 0)), x = v(c.flip ? 'cropR' : 'cropL'), y = v('cropT');
  return { x, y, w: 1 - x - v(c.flip ? 'cropL' : 'cropR'), h: 1 - y - v('cropB') };
}
export const long = c => (c.out - c.in) / c.speed;
export const file = (p, c) => p.files.find(f => f.id === c.file);
// lay says when each clip on the main row plays. A transition makes two clips overlap: mix is that overlap at the start, tail the one at the end.
export function lay(p) {
  let at = 0; const out = p.main.map((c, i) => { const was = p.main[i - 1], mix = was && c.trans ? Math.min(c.tlen, long(c) / 2, long(was) / 2) : 0, start = at - mix; at = start + long(c); return { c, start, end: at, mix, tail: 0 }; });
  out.forEach((x, i) => { x.tail = out[i + 1]?.mix || 0; }); return out;
}
export function length(p) {
  const main = lay(p).at(-1)?.end || 0, far = r => p[r].reduce((m, c) => Math.max(m, c.at + long(c)), 0), seen = Math.max(main, far('over'), far('text'));
  return seen || far('sound'); // music that runs past the picture doesn't make the video longer
}
export function find(p, id) { for (const row of ['main', ...FREE]) { const i = p[row].findIndex(c => c.id === id); if (i >= 0) return { row, i, c: p[row][i] }; } return null; }
export function when(p, id) { const f = find(p, id); if (!f) return null; if (f.row === 'main') { const x = lay(p)[f.i]; return [x.start, x.end]; } return [f.c.at, f.c.at + long(f.c)]; }
const shift = (p, move) => { for (const r of FREE) for (const c of p[r]) c.at = Math.max(0, move(c.at)); };

// carve keeps only some parts of a clip on the main row, given in the file's own time, and closes the gaps.
// Whatever sits above or below moves along, so it stays with the same moment.
export function carve(p, id, keep) {
  const i = p.main.findIndex(c => c.id === id); if (i < 0) return []; const { c, start, end } = lay(p)[i];
  const bits = keep.map(k => [Math.max(k.start, c.in), Math.min(k.end, c.out)]).filter(([a, b]) => b - a > .04), total = bits.reduce((s, [a, b]) => s + (b - a) / c.speed, 0);
  const made = bits.map(([a, b], k) => ({ ...c, id: k ? uid() : c.id, in: a, out: b, trans: k ? '' : c.trans, fadeIn: k ? 0 : c.fadeIn, fadeOut: k < bits.length - 1 ? 0 : c.fadeOut }));
  shift(p, t => { if (t <= start) return t; if (t >= end) return t - (end - start) + total; const at = c.in + (t - start) * c.speed; let s = 0; for (const [a, b] of bits) if (at > a) s += (Math.min(at, b) - a) / c.speed; return start + s; });
  p.main.splice(i, 1, ...made); if (p.main[0]) p.main[0].trans = ''; return made.map(m => m.id);
}
export function remove(p, id) { const f = find(p, id); if (!f) return; if (f.row === 'main') carve(p, id, []); else p[f.row].splice(f.i, 1); }

export function split(p, id, t) {
  const f = find(p, id), w = when(p, id); if (!f || t < w[0] + .05 || t > w[1] - .05) return null;
  const { c } = f, at = c.in + (t - w[0]) * c.speed, b = { ...c, id: uid(), in: at, fadeIn: 0, trans: '', anim: c.text == null ? c.anim : 'none' }; if (f.row !== 'main') b.at = t;
  if (c.text != null) { b.in = 0; b.out = c.out - at; } c.out = at; if ('fadeOut' in c) c.fadeOut = 0; p[f.row].splice(f.i + 1, 0, b); return b.id;
}

// trim moves one edge of an item to a time on the timeline.
export function trim(p, id, edge, t) {
  const f = find(p, id); if (!f) return; const { c, row } = f, [a, b] = when(p, id), src = file(p, c), open = c.text != null || src?.kind === 'image', least = .1, max = open ? Infinity : src.length;
  if (edge === 'out') {
    const out = Math.max(c.in + least * c.speed, Math.min(max, c.in + (t - a) * c.speed)), d = (out - c.out) / c.speed; if (row === 'main') shift(p, x => x >= b - 1e-6 ? x + d : x > b + d ? b + d : x); c.out = out;
  } else {
    let to = Math.min(c.out - least * c.speed, c.in + (t - a) * c.speed); if (!open) to = Math.max(0, to); if (row !== 'main') to = Math.max(to, c.in - c.at * c.speed);
    const d = (to - c.in) / c.speed; if (row === 'main') shift(p, x => x >= b - 1e-6 ? x - d : x > a ? Math.max(a, x - d) : x); else c.at += d;
    if (open) { c.out -= to - c.in; } else c.in = to; // text and pictures have no start of their own to skip
  }
}
export function speed(p, id, v) { const f = find(p, id); if (!f) return; const [, b] = when(p, id), was = long(f.c); f.c.speed = v; const d = long(f.c) - was; if (f.row === 'main') shift(p, x => x >= b - 1e-6 ? x + d : x); }
export function reorder(p, id, to) { const i = p.main.findIndex(c => c.id === id); if (i < 0) return; const [c] = p.main.splice(i, 1); p.main.splice(to, 0, c); p.main[0].trans = ''; }
export function copy(p, id) { const f = find(p, id); if (!f) return null; const b = { ...f.c, id: uid() }; if (f.row !== 'main') b.at = f.c.at + long(f.c); else if (!b.trans) b.trans = ''; p[f.row].splice(f.i + 1, 0, b); return b.id; }
// Moves a clip between the main row and the row on top of it.
export function lift(p, id) {
  const f = find(p, id); if (!f || !['main', 'over'].includes(f.row)) return; const [a] = when(p, id);
  if (f.row === 'main') { carve(p, id, []); p.over.push({ ...f.c, at: a, trans: '', fit: 'fit', scale: .5 }); } else { p.over.splice(f.i, 1); const c = { ...f.c, fit: 'fill', scale: 1, x: 0, y: 0, rot: 0 }; delete c.at; p.main.splice(slot(p, a), 0, c); }
}
// slot is the place on the main row nearest to a time: between two clips, never inside one.
export function slot(p, t) { let k = 0; for (const x of lay(p)) if (t > (x.start + x.end) / 2) k++; return k; }

// lanes stacks items that play at the same time, so none hides another on the timeline.
export function lanes(row) { const ends = [], at = new Map; for (const c of [...row].sort((a, b) => a.at - b.at)) { let k = ends.findIndex(e => e <= c.at + 1e-6); if (k < 0) k = ends.length; ends[k] = c.at + long(c); at.set(c.id, k); } return { at, count: Math.max(1, ends.length) }; }
export function edges(p, skip) { const s = [0]; for (const x of lay(p)) if (x.c.id !== skip) s.push(x.start, x.end); for (const r of FREE) for (const c of p[r]) if (c.id !== skip) s.push(c.at, c.at + long(c)); return s; }
export function snap(t, points, near) { let best = t, d = near; for (const x of points) if (Math.abs(x - t) < d) { d = Math.abs(x - t); best = x; } return best; }

// spoken lists the words that can still be heard on the main row, with the time each is said in the finished video.
export function spoken(p) {
  const out = [];
  for (const { c, start } of lay(p)) { const f = file(p, c); if (!f?.words || !c.vol) continue;
    f.words.forEach((w, i) => { const a = Math.max(w.start, c.in), b = Math.min(w.end, c.out); if (b - a > .45 * Math.min(.6, w.end - w.start)) out.push({ text: w.text, start: start + (a - c.in) / c.speed, end: start + (b - c.in) / c.speed, clip: c.id, file: f.id, i }); }); }
  return out;
}
export const captions = p => group(spoken(p), length(p));

// cutWords takes picked words out of the video. picked is part of the list from spoken.
// Word times are a little loose, so quiet(file, time, from, to) may move each cut to the quietest moment close by.
const HISS_AT_START = /^(s|z|f|j|ch|th|c[eiy])/i, HISS_AT_END = /(s|z|x|f|ch|sh|th|[cszfg]e)$/i, bare = w => (w?.text || '').replace(/[^\p{L}]/gu, '');
// side says which word a hiss between these two belongs to: -1 the later one, 1 the earlier one, 0 when both or neither has one.
export const side = (a, b) => HISS_AT_END.test(bare(a)) - HISS_AT_START.test(bare(b));
export function cutWords(p, picked, quiet = (f, t) => t) {
  const by = new Map; for (const w of picked) { if (!by.has(w.clip)) by.set(w.clip, []); by.get(w.clip).push(w.i); }
  for (const [id, list] of by) {
    const c = find(p, id).c, ws = file(p, c).words, runs = []; for (const i of [...list].sort((a, b) => a - b)) { const r = runs.at(-1); if (r && i === r[1] + 1) r[1] = i; else runs.push([i, i]); }
    const keep = []; let at = c.in; for (const [a, b] of runs) { const from = Math.max(ws[a - 1]?.end ?? 0, ws[a].start - .06), to = Math.min(ws[b + 1] ? Math.max(ws[b + 1].start - .05, ws[b].start + .05) : Infinity, ws[b].end + .3); const x = quiet(c.file, from, -.12, .03, side(ws[a - 1], ws[a])), y = to === Infinity ? to : quiet(c.file, to, -.1, .05, side(ws[b], ws[b + 1])); keep.push({ start: at, end: x }); at = Math.max(at, x, y); }
    keep.push({ start: at, end: c.out }); carve(p, id, keep);
  }
}
// clean cuts pauses, ums and false starts out of one clip, or every clip with talking on the main row.
export function clean(p, id, set) {
  let gone = 0; const was = length(p);
  for (const c of [...p.main]) { if (id && c.id !== id) continue; const f = file(p, c); if (!f?.loud?.length || f.kind !== 'video') continue; const { keep } = plan((f.words || []).filter(w => w.end > c.in && w.start < c.out), f.loud.filter(([a, b]) => b > c.in && a < c.out), f.length, set); if (keep.length) { carve(p, c.id, keep); gone++; } }
  return gone ? was - length(p) : 0;
}

// fromAuto turns what the one-drop editor made into a project, so it can be changed by hand.
export function fromAuto({ name, meta, words: ws, loud, keep, set }) {
  const p = project('tall'), f = { id: uid(), kind: 'video', talk: true, words: ws, loud, ...meta }; p.name = name; p.files.push(f);
  const k = Math.max(p.w / f.w, p.h / f.h), wide = f.w * k, left = Math.min(0, Math.max(p.w - wide, p.w / 2 - set.focus * wide)); let played = 0, last = -9, z = 1;
  for (const s of keep) { if (set.zoom && played - last > 2.5 && played > 0) { z = z === 1 ? 1.1 : 1; last = played; } played += s.end - s.start; p.main.push(clip(f, { in: s.start, out: s.end, x: (left + wide / 2 - p.w / 2) / p.w, scale: z, fit: set.frame === 'fit' ? 'blur' : 'fill' })); }
  p.cap.on = set.look !== 'none'; if (set.look !== 'none') p.cap.look = set.look; return p;
}
