import * as E from './edit.js';
import { Stage, live, openFile, openMade, thumbs, prepare, schedule, save as render, fonts, mono, quiet, FILTERS } from './stage.js';
import { LOOKS, resample, Trouble, RATE } from './film.js';
import { tidy, heard } from './plan.js';
import { TUNES, EFFECTS } from './tune.js';
import * as store from './store.js';

const $ = s => document.querySelector(s), el = (t, o = {}, ...kids) => { const e = document.createElement(t); for (const [k, v] of Object.entries(o)) if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); e.append(...kids.filter(k => k != null)); return e; };
let p = E.project(), now = 0, sel = null, tab = 'Media', pps = 60, past = [], next = [], groups = [], playing = null, picked = [], saving, lastKey, lastAt = 0, shut = true;
const stage = new Stage(.5).use($('#screen')), clock = t => `${Math.floor(t / 60)}:${(Math.floor(t * 10 % 600) / 10).toFixed(1).padStart(4, '0')}`, cap = s => s[0].toUpperCase() + s.slice(1);

// ---- Changing the project. Every change goes through act, which is what makes undo work.
function act(fn, key) {
  const was = JSON.stringify(p), t = performance.now(), r = fn(p); if (JSON.stringify(p) === was) return r;
  if (!key || key !== lastKey || t - lastAt > 900) { past.push(was); if (past.length > 120) past.shift(); } lastKey = key; lastAt = t; next = []; changed(key); return r;
}
function changed(key) {
  groups = E.captions(p); now = Math.min(now, E.length(p)); if (sel && !E.find(p, sel)) sel = null; line(); if (!key) panel(); paint(); heads(); if (playing) { const t = now; stop(); play(t); }
  clearTimeout(saving); $('#kept').textContent = 'Saving'; saving = setTimeout(keep, 700);
}
async function keep() { if (shut || !past.length && !next.length && !p.files.length && p.name === 'New video') return; clearTimeout(saving); try { const c = document.createElement('canvas'); c.width = c.height = 88; const s = $('#screen'), k = 88 / Math.min(s.width, s.height); c.getContext('2d').drawImage(s, (88 - s.width * k) / 2, (88 - s.height * k) / 2, s.width * k, s.height * k); await store.saveProject(p, c.toDataURL('image/jpeg', .7)); $('#kept').textContent = 'Saved in this browser'; } catch (e) { $('#kept').textContent = 'Not saved'; note('This browser is out of room, so the project is not being saved. Export your video before you close the page.', true); } }
function step(from, to) { if (!from.length) return; to.push(JSON.stringify(p)); p = JSON.parse(from.pop()); lastKey = null; picked = []; changed(); }
function choose(id, quiet) { sel = id; if (id && !quiet) tab = 'Edit'; line(); panel(); paint(); heads(); }

let noting; function note(text, bad, part) { const b = $('#busy'); clearTimeout(noting); b.hidden = !text; b.className = bad ? 'bad' : ''; b.firstChild.textContent = text || ''; b.lastChild.style.width = (part || 0) * 100 + '%'; if (text && part == null) noting = setTimeout(() => { b.hidden = true; }, bad ? 9000 : 3000); }

// ---- Files
async function add(files, where) {
  const made = [], bad = [];
  for (const blob of files) { const name = blob.name || 'Recording'; try { note(`Opening ${name}`, false, 0); const [m, o] = await openFile(blob, name, x => note(`Opening ${name}`, false, x)), f = { id: E.uid(), name, ...m }; live.set(f.id, o); store.saveFile(f.id, blob).catch(() => note('This browser is out of room, so this file is only here until you close the page.', true)); made.push(f); note(''); thumbs(f.id, f, () => { line(); if (tab === 'Media') panel(); }).catch(() => {}); } catch (e) { console.error(e); bad.push(e instanceof Trouble ? e.message : `${name} didn't open: ${e.message}`); } }
  if (bad.length) note(bad.join(' '), true);
  const empty = !E.length(p); if (made.length) act(p => { p.files.push(...made); for (const f of made) place(p, f, where); }); if (empty) whole(); return made;
}
function place(p, f, where) {
  if (f.kind === 'sound') { const c = E.tune(f, { at: where === 'end' ? 0 : now, vol: f.talk ? 1 : .5, duck: !f.talk && !f.effect, level: !!f.talk, fadeOut: f.effect || f.talk ? 0 : 1 }); if (!f.effect && !f.talk && E.length(p)) c.out = Math.min(c.out, Math.max(1, E.length(p) - c.at)); p.sound.push(c); return c.id; }
  if (where === 'over') { const c = E.clip(f, { at: now, fit: 'fit', scale: .5, anim: 'pop' }); p.over.push(c); return c.id; }
  const c = E.clip(f, { fit: Math.max(p.w / f.w, p.h / f.h) / Math.min(p.w / f.w, p.h / f.h) > 1.6 ? 'blur' : 'fill' }); p.main.splice(where === 'end' || now >= E.length(p) - .05 ? p.main.length : E.slot(p, now), 0, c); return c.id;
}
async function made(kind, name) { const id = kind + '-' + name; let f = p.files.find(f => f.id === id); if (!f) f = { id, name: cap(name), kind: 'sound', [kind]: name, length: kind === 'tune' ? 600 : EFFECTS[name] }; if (!live.has(id)) live.set(id, await openMade(f)); const got = act(p => { if (!E.file(p, { file: id })) p.files.push(f); return place(p, f); }); choose(got); if (kind === 'effect') hear(got); }
function hear(id) { const w = E.when(p, id); if (playing) return; play(w[0]); const t = playing; setTimeout(() => { if (playing === t) { stop(); seek(w[0]); } }, (w[1] - w[0]) * 1000 + 150); }

let ear; function listen(f) { // writes down what is said in a file
  return new Promise(async (ok, no) => {
    ear ||= new Worker('listen.js', { type: 'module' }); const id = f.id; ear.onmessage = ({ data: d }) => { if (d.id !== id) return; if (d.words) ok(heard(tidy(d.words), f.loud)); else if (d.error) no(new Error(d.error)); else note('Writing down what is said', false, d.progress); }; ear.onerror = () => { ear = null; no(new Error('The speech reader could not start.')); };
    const pcm = await resample(mono(live.get(id).audio), RATE, 16000); ear.postMessage({ pcm, id }, [pcm.buffer]);
  });
}
// Pressing again while it is still listening waits for the same answer, instead of asking twice.
let writing; const write = () => writing ||= writeDown().finally(() => { writing = null; });
async function writeDown() {
  const todo = [...new Set(p.main.map(c => c.file))].map(id => E.file(p, { file: id })).filter(f => f.kind === 'video' && live.get(f.id)?.audio && f.loud?.length && !f.words); if (!todo.length) return p.files.some(f => f.words);
  for (const f of todo) { note('Getting the speech reader ready. The first time takes a little longer.', false, 0); try { const words = await listen(f); act(p => { const g = E.file(p, { file: f.id }); if (!g) return; g.words = words; if (words.length) { g.talk = true; for (const r of ['main', 'over']) for (const c of p[r]) if (c.file === g.id) c.level = true; } }); } catch (e) { note(`Couldn't write down the words: ${e.message}`, true); return false; } }
  note(E.spoken(p).length ? 'Done. Every word is here.' : 'No talking was found.'); return true;
}
let mic; async function record(b) {
  if (mic) return mic.stop();
  try { const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }), r = mic = new MediaRecorder(s), bits = [], from = now; r.ondataavailable = e => bits.push(e.data); r.onstop = async () => { mic = null; s.getTracks().forEach(t => t.stop()); stop(); b.textContent = 'Record your voice'; now = from; const f = new File(bits, 'My voice.webm', { type: r.mimeType }); try { const [m, o] = await openFile(f, f.name), g = { id: E.uid(), name: 'My voice', talk: true, ...m }; live.set(g.id, o); store.saveFile(g.id, f).catch(() => {}); choose(act(p => { p.files.push(g); return place(p, g); })); } catch (e) { note(e.message, true); } }; r.start(); b.textContent = 'Stop recording'; if (E.length(p)) play(now, true); } catch { note('The microphone is not available. Allow it for this page, then try again.', true); }
}

// ---- Playing
let ctx; async function play(t = now, quiet) {
  const len = E.length(p); if (!len) return; if (t >= len - .02) t = 0; ctx ||= new AudioContext({ sampleRate: RATE, latencyHint: 'playback' }); if (ctx.state === 'suspended') await ctx.resume(); if (playing) stop(); prepare(p);
  const at = ctx.currentTime + .1, off = quiet ? () => {} : schedule(ctx, p, t, len, at), me = playing = { off }; $('#go').textContent = 'Pause';
  const tick = () => { if (playing !== me) return; now = Math.max(t, t + ctx.currentTime - at - (ctx.outputLatency || 0)); if (now >= len) { stop(); return seek(len); } stage.look(p, now); if (stage.has(p, now)) stage.draw(p, now, groups); heads(true); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
}
function stop() { if (!playing) return; playing.off(); playing = null; $('#go').textContent = 'Play'; box(); }
function seek(t) { if (playing) stop(); now = Math.max(0, Math.min(E.length(p), t)); paint(); heads(); }
let queued; function paint() { fitScreen(); const go = () => { if (stage.has(p, at())) stage.draw(p, at(), groups); box(); }, at = () => Math.min(now, Math.max(0, E.length(p) - .01)); if (!playing) stage.look(p, at(), () => { cancelAnimationFrame(queued); queued = requestAnimationFrame(go); }); go(); $('#empty').hidden = E.length(p) > 0; }
function fitScreen() { const w = $('#wrap'), k = Math.min((w.clientWidth - 24) / p.w, (w.clientHeight - 8) / p.h), c = $('#screen'); stage.q = Math.max(.12, Math.min(1, k * Math.min(devicePixelRatio, 1.5))); c.style.width = p.w * k + 'px'; c.style.height = p.h * k + 'px'; c.k = k; }
function heads(run) {
  $('#head').style.left = now * pps + 'px'; $('#time').textContent = `${clock(now)} / ${clock(E.length(p))}`; const s = $('#scroll'), x = now * pps; if (run && (x > s.scrollLeft + s.clientWidth - 60 || x < s.scrollLeft)) s.scrollLeft = x - 80;
  if (tab === 'Words') { const i = said.findIndex(w => now >= w.start && now < w.end + .05); $('#said .now')?.classList.remove('now'); if (i >= 0) $('#said').children[i]?.classList.add('now'); }
  if (!run) { const f = sel && E.find(p, sel); $('#split').disabled = !target(); $('#dup').disabled = $('#del').disabled = !f && !picked.length; $('#undo').disabled = !past.length; $('#redo').disabled = !next.length; $('#export').disabled = !E.length(p); $('#tidy').disabled = !p.main.some(c => E.file(p, c)?.loud?.length); }
}

// ---- Moving things on the picture
function box() { const b = sel && !playing && stage.bounds.get(sel), i = $('#box'); i.hidden = !b; if (!b) return; const c = $('#screen'), k = c.k; Object.assign(i.style, { width: b.w * k + 'px', height: b.h * k + 'px', left: c.offsetLeft + (b.x - b.w / 2) * k + 'px', top: c.offsetTop + (b.y - b.h / 2) * k + 'px', rotate: b.rot + 'deg' }); }
const spot = e => { const r = $('#screen').getBoundingClientRect(), k = $('#screen').k; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; };
function drag(e, move, done) { const t = e.currentTarget; e.preventDefault(); t.setPointerCapture(e.pointerId); const m = e => move(e), u = e => { t.removeEventListener('pointermove', m); t.removeEventListener('pointerup', u); t.removeEventListener('pointercancel', u); done?.(e); }; t.addEventListener('pointermove', m); t.addEventListener('pointerup', u); t.addEventListener('pointercancel', u); }
$('#screen').onpointerdown = e => {
  if (playing) return stop(); const [x, y] = spot(e), hit = [...stage.bounds].reverse().find(([, b]) => { const a = -b.rot * Math.PI / 180, dx = x - b.x, dy = y - b.y; return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) < b.w / 2 && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) < b.h / 2; }); choose(hit?.[0] || null); if (!hit) return;
  const c = E.find(p, sel).c, x0 = c.x, y0 = c.y, key = 'move' + performance.now(); drag(e, e => { const [a, b] = spot(e); act(p => { const c = E.find(p, sel).c; c.x = E.snap(x0 + (a - x) / p.w, [0], .012); c.y = E.snap(y0 + (b - y) / p.h, [0], .01); }, key); lastAt = performance.now(); }, () => panel());
};
$('#box i').onpointerdown = e => { const b = stage.bounds.get(sel), c = E.find(p, sel).c, s0 = c.scale, far = Math.hypot(b.w, b.h) / 2, key = 'size' + performance.now(); drag(e, e => { const [x, y] = spot(e); act(p => { E.find(p, sel).c.scale = Math.max(.05, Math.min(8, s0 * Math.hypot(x - b.x, y - b.y) / far)); }, key); lastAt = performance.now(); }, () => panel()); };

// ---- The timeline
const HIGH = { text: 28, over: 44, main: 66, sound: 38 }, cache = new Map;
function pic(c, f, row, w) { // draws what a clip looks like and sounds like
  const o = live.get(c.file); if (!o) return null; const h = HIGH[row], key = [c.file, c.in.toFixed(2), c.out.toFixed(2), c.speed, w, o.thumbs?.length, h].join(), had = cache.get(c.id); if (had?.key === key) return had.c;
  const k = document.createElement('canvas'); k.width = Math.max(1, Math.min(4000, Math.round(w))); k.height = h; const g = k.getContext('2d'), wave = row === 'sound' ? h : o.audio ? 20 : 0, ph = h - wave;
  if (o.thumbs?.length) { const t = o.thumbs, tw = Math.max(20, t[0].width / t[0].height * ph); for (let x = 0; x < k.width; x += tw) { const s = c.in + (x + tw / 2) / k.width * (c.out - c.in), i = t.length === 1 ? 0 : Math.min(t.length - 1, Math.floor(s / f.length * t.length)); if (t[i]) g.drawImage(t[i], x, 0, tw + .5, ph); } }
  if (o.peaks && wave) { if (row !== 'sound') { g.fillStyle = '#1d0d08'; g.fillRect(0, ph, k.width, wave); } g.fillStyle = row === 'sound' ? '#1d0d08aa' : '#ff8a6b'; for (let x = 0; x < k.width; x += 2) { const a = Math.floor((c.in + x / k.width * (c.out - c.in)) * 50), b = Math.max(a + 1, Math.floor((c.in + (x + 2) / k.width * (c.out - c.in)) * 50)); let m = 0; for (let i = a; i < b; i++) m = Math.max(m, o.peaks[i % o.peaks.length] || 0); const y = Math.min(1, m * 1.5) * (wave - 4); g.fillRect(x, ph + (wave - y) / 2, 1.4, Math.max(1, y)); } }
  cache.set(c.id, { key, c: k }); return k;
}
function item(c, row, start, end, top, same) {
  const w = Math.max(4, (end - start) * pps), f = E.file(p, c), name = c.text ?? f?.name ?? '', b = el('div', { className: 'it' + (c.id === sel ? ' on' : ''), tabIndex: 0, role: 'button', 'aria-label': `${name}, ${clock(start)} to ${clock(end)}`, 'data-id': c.id }, c.text == null ? pic(c, f, row, w) : null, w > 40 && !same ? el('b', { textContent: name.split('\n')[0] + (c.speed !== 1 ? ` ${+c.speed.toFixed(2)}x` : '') }) : null, el('u'), el('u'));
  Object.assign(b.style, { left: start * pps + 'px', width: w + 'px', height: HIGH[row] + 'px', top: top + 'px' }); b.onpointerdown = e => grab(e, c.id, row); b.onkeydown = e => { if (e.key === 'Enter') choose(c.id); }; return b;
}
function line() {
  const held = document.activeElement?.closest('.it')?.dataset.id; // the clip the keyboard is on
  const len = E.length(p), s = $('#scroll'), wide = Math.max(s.clientWidth, (Math.max(len, ...p.sound.map(c => c.at + Math.min(E.long(c), 30))) + 6) * pps); $('#tl').style.width = wide + 'px';
  const gap = [.1, .5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(g => g * pps > 74) || 600, rule = []; for (let t = 0; t * pps < wide; t += gap) rule.push(el('span', { textContent: gap < 1 ? clock(t) : clock(t).slice(0, -2), style: `left:${t * pps}px` })); $('#rule').replaceChildren(...rule);
  for (const r of document.querySelectorAll('.row')) {
    const row = r.dataset.r, kids = []; let count = 1;
    if (row === 'main') { const l = E.lay(p); l.forEach((x, i) => kids.push(item(x.c, row, x.start, x.end, 0, l[i - 1]?.c.file === x.c.file && x.c.speed === 1))); l.slice(1).forEach(x => { if (E.long(x.c) * pps < 16) return; const b = el('button', { className: 'cutmark' + (x.c.trans ? ' has' : ''), title: x.c.trans ? 'Change the transition' : 'Add a transition', textContent: x.c.trans ? '∞' : '+' }); b.setAttribute('aria-label', b.title); b.style.left = (x.start + x.mix / 2) * pps + 'px'; b.style.top = '43px'; b.onclick = () => { sel = x.c.id; tab = 'Cut'; line(); panel(); }; kids.push(b); }); }
    else { const l = E.lanes(p[row]); count = l.count; for (const c of p[row]) kids.push(item(c, row, c.at, c.at + E.long(c), l.at.get(c.id) * (HIGH[row] + 3))); }
    r.style.height = p[row].length || row === 'main' ? count * (HIGH[row] + 3) + 'px' : '0'; r.replaceChildren(...kids);
  }
  for (const id of cache.keys()) if (!E.find(p, id)) cache.delete(id);
  if (held) document.querySelector(`.it[data-id="${held}"]`)?.focus({ preventScroll: true });
}
const at = e => (e.clientX - $('#tl').getBoundingClientRect().left) / pps;
function grab(e, id, row) {
  if (e.button) return; const u = e.target.tagName === 'U' ? (e.target === e.currentTarget.querySelector('u') ? 'in' : 'out') : null, x0 = e.clientX, t0 = at(e), [a, b] = E.when(p, id), first = JSON.stringify(p), pts = [...E.edges(p, id), now], key = 'grab' + performance.now(), node = e.currentTarget; let moved = false;
  if (sel !== id) { sel = id; tab = 'Edit'; for (const i of document.querySelectorAll('.it.on')) i.classList.remove('on'); node.classList.add('on'); panel(); paint(); heads(); } const tl = $('#tl'); e.preventDefault(); tl.setPointerCapture(e.pointerId); node.focus({ preventScroll: true });
  const near = 9 / pps, move = e => {
    if (!moved && Math.abs(e.clientX - x0) < 4) return; moved = true; const t = at(e);
    if (u) act(p => { Object.assign(p, JSON.parse(first)); E.trim(p, id, u, E.snap((u === 'in' ? a : b) + t - t0, pts, near)); }, key);
    else if (row !== 'main') act(p => { const c = E.find(p, id).c, to = a + t - t0, s = E.snap(to, pts, near), z = E.snap(to + b - a, pts, near) - (b - a); c.at = Math.max(0, Math.abs(s - to) <= Math.abs(z - to) || z === to ? s : z); }, key);
    else { const n = document.querySelector(`[data-id="${id}"]`); n.classList.add('lift'); n.style.left = (a + t - t0) * pps + 'px'; const l = E.lay(p).filter(x => x.c.id !== id), k = l.filter(x => t > (x.start + x.end) / 2).length, m = $('#mark'); m.hidden = false; m.style.left = (k ? l[k - 1].end : 0) * pps + 'px'; m.k = k; }
    lastAt = performance.now();
  }, up = () => { tl.removeEventListener('pointermove', move); tl.removeEventListener('pointerup', up); tl.removeEventListener('pointercancel', up); lastKey = null; const m = $('#mark'); if (!moved) return; if (row === 'main' && !u) { m.hidden = true; act(p => E.reorder(p, id, m.k)); line(); } else panel(); };
  tl.addEventListener('pointermove', move); tl.addEventListener('pointerup', up); tl.addEventListener('pointercancel', up);
}
$('#rule').onpointerdown = e => { seek(at(e)); drag(e, e => seek(at(e))); }; $('#tl').addEventListener('pointerdown', e => { if (e.target.matches('#tl,.row')) { choose(null, true); seek(at(e)); } });
function zoom(v, about = now) { const s = $('#scroll'), x = about * pps - s.scrollLeft; pps = Math.max(2, Math.min(400, v)); line(); heads(); s.scrollLeft = about * pps - x; $('#zoom').value = Math.log(pps / 2) / Math.log(200); }
$('#zoom').oninput = e => zoom(2 * 200 ** +e.target.value); function whole() { const l = E.length(p); zoom(l ? ($('#scroll').clientWidth - 60) / l : 60); $('#scroll').scrollLeft = 0; } $('#fit').onclick = whole; $('#scroll').addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); zoom(pps * (e.deltaY < 0 ? 1.18 : 1 / 1.18), at(e)); } }, { passive: false });

const target = () => { const w = sel && E.when(p, sel); if (w && now > w[0] + .05 && now < w[1] - .05) return sel; return E.lay(p).find(x => now > x.start + .05 && now < x.end - .05)?.c.id; };
const cut = () => { const id = target(); if (id) { const b = act(p => E.split(p, id, now)); if (b) choose(b); } };
const del = () => { if (tab === 'Words' && picked.length) return cutWords(); if (sel) { const id = sel; sel = null; act(p => E.remove(p, id)); } }, dup = () => { if (sel) choose(act(p => E.copy(p, sel))); };
const cutWords = () => { const w = said.filter((_, i) => picked.includes(i)); picked = []; const t = w[0].start; act(p => E.cutWords(p, w, quiet)); seek(t); };
async function clean() { const has = sel && E.find(p, sel)?.row === 'main' ? sel : null; if (!await write()) return; const s = act(p => E.clean(p, has, { pace: 'quick' })); note(s > .05 ? `${s.toFixed(1)} seconds of pauses and ums are gone.` : 'There was nothing left to cut.'); }

// ---- The side panel
const TABS = { Media: media, Text: text, Sound: sound, Captions: capt, Words: script, Edit: edit, Cut: cuts }; let said = [];
function tabs() { $('#tabs').replaceChildren(...Object.keys(TABS).filter(k => k !== 'Cut' && (k !== 'Edit' || sel)).map(k => el('button', { textContent: k, role: 'tab', 'aria-selected': String(k === tab), onclick: () => { tab = k; panel(); heads(); } }))); }
function panel() {
  if ((tab === 'Edit' || tab === 'Cut') && !sel) tab = 'Media'; const top = $('#panel').scrollTop, same = $('#panel').dataset.t === tab + sel;
  // These buttons are made again each time, so someone using the keyboard is put back where they were. A mouse click is left alone, so Space still plays.
  const all = () => [...$('#panel').querySelectorAll('button,input,select,textarea')], on = document.activeElement?.matches(':focus-visible') ? document.activeElement : null, at = same ? all().indexOf(on) : -1, onTab = $('#tabs').contains(on);
  tabs(); $('#panel').replaceChildren(...TABS[tab]().filter(Boolean)); $('#panel').dataset.t = tab + sel; $('#panel').scrollTop = same ? top : 0;
  if (onTab) $('#tabs [aria-selected=true]')?.focus(); else if (at >= 0) all()[at]?.focus({ preventScroll: true });
}
const h2 = t => el('h2', { textContent: t }), say = t => el('p', { textContent: t }), btn = (t, onclick, className = '') => el('button', { textContent: t, onclick, className }), picks = (list, on, is) => el('div', { className: 'pick' }, ...list.map(([v, t]) => el('button', { textContent: t || cap(v), onclick: () => on(v), 'aria-pressed': String(is === v) })));
const change = (k, v, key) => act(p => { E.find(p, sel).c[k] = v; }, key);
function slide(label, k, min, max, by, show, on = change, val = E.find(p, sel)?.c[k]) { const o = el('output', { textContent: show(val) }), i = el('input', { type: 'range', min, max, step: by, value: val, id: 's-' + k }); i.oninput = () => { o.textContent = show(+i.value); on(k, +i.value, 's-' + k + sel); }; i.ondblclick = null; return el('div', { className: 'set' }, el('label', { textContent: label, htmlFor: i.id }), i, o); }
const pct = v => Math.round(v * 100) + '%', sec = v => v.toFixed(1) + ' s', tick = (label, k, on = change, val = E.find(p, sel)?.c[k]) => el('div', { className: 'set check' }, el('label', {}, el('input', { type: 'checkbox', checked: val, onchange: e => on(k, e.target.checked) }), label));
const seg = (label, k, list) => el('div', { className: 'set' }, el('span', { textContent: label }), el('div', { className: 'seg' }, ...list.map(([v, t]) => el('button', { textContent: t, 'aria-pressed': String(E.find(p, sel).c[k] === v), onclick: () => change(k, v) }))));

function media() {
  const own = p.files.filter(f => !f.tune && !f.effect); return [btn('Add files', () => { pick = null; $('#file').click(); }, 'main wide'), own.length ? null : say('Videos, pictures, music and voice recordings. They stay on this computer.'),
    el('div', { className: 'grid' }, ...own.map(f => { const o = live.get(f.id), c = el('canvas', { width: 160, height: 84 }), t = o?.thumbs?.find(Boolean), g = c.getContext('2d'); if (t) { const k = Math.max(160 / t.width, 84 / t.height); g.drawImage(t, (160 - t.width * k) / 2, (84 - t.height * k) / 2, t.width * k, t.height * k); } else if (o?.peaks) { g.fillStyle = '#5fdcae'; for (let x = 0; x < 160; x += 3) { const y = Math.min(1, o.peaks[Math.floor(x / 160 * o.peaks.length)] * 1.5) * 66 + 2; g.fillRect(x, 42 - y / 2, 2, y); } } return el('div', { className: 'tile' }, c, el('b', { textContent: f.name, title: f.name }), el('div', {}, btn('Add', () => choose(act(p => place(p, f)))), f.kind === 'sound' ? null : btn('On top', () => choose(act(p => place(p, f, 'over')))))); }))];
}
const STYLES = [['Title', { size: 130 }], ['Label', { size: 74, back: '#ffd62e', color: '#1d0d08', edge: false }], ['Big number', { text: '3', size: 420, weight: 900, color: '#ffd62e' }], ['Quiet line', { size: 58, weight: 600, anim: 'fade', y: .36 }], ['Typing', { size: 84, anim: 'type' }], ['Question', { text: 'Did you know?', size: 104, back: '#ff5b35', color: '#ffffff', edge: false, anim: 'rise', y: -.3 }]];
function text() { return [h2('Add text'), picks(STYLES.map(([n]) => [n]), n => choose(act(p => { const t = E.words({ at: Math.min(now, Math.max(0, E.length(p) - .5)), ...STYLES.find(s => s[0] === n)[1] }); p.text.push(t); return t.id; }))), h2('Emoji'), picks(['😂', '🔥', '😱', '👀', '👉', '✅', '❌', '❤️', '💯', '🤔', '🎉', '⭐'].map(e => [e]), e => choose(act(p => { const t = E.words({ at: now, text: e, size: 260, edge: false, y: -.2, out: 2 }); p.text.push(t); return t.id; })))]; }
function sound() { const rec = btn(mic ? 'Stop recording' : 'Record your voice', () => record(rec), 'main wide'); return [rec, h2('Music'), say('Written for Cutjoy, so nobody can claim it. It goes quiet under talking.'), picks(Object.keys(TUNES).map(k => [k]), k => made('tune', k)), h2('Sound effects'), picks(Object.keys(EFFECTS).map(k => [k]), k => made('effect', k)), h2('Your own'), btn('Add a sound file', () => $('#file').click(), 'wide')]; }
function capt() {
  const c = (k, v, key) => act(p => { p.cap[k] = v; }, key), got = p.files.some(f => f.words); return [got ? null : btn('Write the captions', async () => { await write(); panel(); }, 'main wide'), got ? null : say('Cutjoy listens to the clips on the main row and writes down every word. English for now.'), tick('Show captions', 'on', c, p.cap.on), h2('Style'), picks(Object.keys(LOOKS).map(k => [k]), v => c('look', v), p.cap.look), h2('Where and how big'), slide('Height', 'y', .08, .95, .01, pct, c, p.cap.y), slide('Size', 'size', .5, 1.8, .05, pct, c, p.cap.size),
    el('div', { className: 'set' }, el('span', { textContent: 'Spoken word' }), el('input', { type: 'color', value: p.cap.hot || LOOKS[p.cap.look].hot.slice(0, 7).padEnd(7, 'f'), 'aria-label': 'Colour of the word being said', oninput: e => c('hot', e.target.value, 'hot') }), btn('Reset', () => c('hot', '')))];
}
function script() { // the video as words: delete a word and it leaves the video
  said = E.spoken(p); if (!said.length) return [btn('Write down what is said', async () => { await write(); panel(); }, 'main wide'), say('Then you can edit the video like a letter. Delete a word here and it leaves the video.')];
  const d = el('div', { id: 'said' }, ...said.flatMap((w, i) => [el('span', { textContent: w.text, className: picked.includes(i) ? 'on' : '', 'data-i': i }), ' '])), bar = el('div', { className: 'act' }), mark = () => { [...d.children].forEach((s, i) => s.classList.toggle('on', picked.includes(i))); bar.replaceChildren(...(picked.length ? [btn(picked.length === 1 ? 'Cut this word' : `Cut ${picked.length} words`, cutWords, 'main'), picked.length === 1 ? btn('Fix spelling', fix) : null, btn('Never mind', () => { picked = []; mark(); heads(); })].filter(Boolean) : [btn('Cut pauses and ums', clean)])); };
  function fix() { const w = said[picked[0]], i = el('input', { value: w.text, 'aria-label': 'Spelling' }), ok = () => { const v = i.value.trim(); picked = []; if (v) act(p => { E.file(p, { file: w.file }).words[w.i].text = v; }); else panel(); }; i.onkeydown = e => { if (e.key === 'Enter') ok(); }; bar.replaceChildren(i, btn('Save', ok, 'main')); i.select(); }
  d.onpointerdown = e => { const a = e.target.dataset.i; if (a == null) return; const from = e.shiftKey && picked.length ? picked[0] : +a, to = b => { picked = []; for (let i = Math.min(from, b); i <= Math.max(from, b); i++) picked.push(i); mark(); }; to(+a); seek(said[+a].start + .01); drag({ currentTarget: d, pointerId: e.pointerId, preventDefault() {} }, e => { const s = document.elementFromPoint(e.clientX, e.clientY)?.closest('#said span'); if (s) to(+s.dataset.i); }, heads); }; mark(); return [bar, d];
}
function cuts() { const x = E.lay(p).find(x => x.c.id === sel); return [h2('Transition into this clip'), x?.start || x?.mix ? picks([['', 'None'], ['fade'], ['black', 'Through black'], ['slide'], ['push', 'Push up'], ['wipe'], ['zoom'], ['circle']], v => { change('trans', v); seek(Math.max(0, E.when(p, sel)[0] - .4)); play(); }, x.c.trans) : say('The first clip has nothing to come from.'), x?.c.trans ? slide('How long', 'tlen', .1, 2, .1, sec) : null]; }
function edit() {
  const { c, row } = E.find(p, sel), f = E.file(p, c), seen = row !== 'sound', out = [];
  if (row === 'text') { const t = el('textarea', { rows: 3, value: c.text, 'aria-label': 'Text' }); t.oninput = () => change('text', t.value, 'text' + sel); out.push(t, slide('Size', 'size', 24, 500, 2, v => Math.round(v)), el('div', { className: 'set' }, el('span', { textContent: 'Font' }), el('select', { 'aria-label': 'Font', onchange: e => change('font', e.target.value) }, ...['Gabarito', 'Arial', 'Impact', 'Georgia', 'Courier New', 'Comic Sans MS', 'Trebuchet MS', 'Segoe Script'].map(n => el('option', { textContent: n, selected: n === c.font })))), seg('Weight', 'weight', [[400, 'Thin'], [600, 'Normal'], [800, 'Bold']]), el('div', { className: 'set' }, el('span', { textContent: 'Colour' }), el('input', { type: 'color', value: c.color, 'aria-label': 'Colour', oninput: e => change('color', e.target.value, 'color' + sel) }), el('input', { type: 'color', value: c.back || '#ff5b35', 'aria-label': 'Box colour', oninput: e => change('back', e.target.value, 'back' + sel) }), btn(c.back ? 'No box' : 'Box', () => change('back', c.back ? '' : '#ff5b35'))), tick('Outline', 'edge')); }
  if (seen) { out.push(h2('How it comes in'), picks([['none', 'Just there'], ['pop'], ['fade'], ['rise'], ['slide'], ...(row === 'text' ? [['type', 'Typing']] : [])], v => { change('anim', v); if (v !== 'none') hear(sel); }, c.anim)); }
  if (row !== 'text') { const rate = f.kind !== 'image' && !f.tune; if (f.kind !== 'image') { out.push(h2('Sound'), live.get(f.id)?.audio ? slide('Volume', 'vol', 0, 2, .05, pct) : say('This clip has no sound.')); if (live.get(f.id)?.audio) { if (f.loud?.length) out.push(tick('Even out the voice', 'level')); if (row === 'sound') out.push(tick('Quieter while someone talks', 'duck')); out.push(slide('Fade in', 'fadeIn', 0, 5, .1, sec), slide('Fade out', 'fadeOut', 0, 5, .1, sec)); } } if (rate) out.push(h2('Speed'), slide('Speed', 'speed', .25, 4, .05, v => v.toFixed(2) + 'x', (k, v, key) => act(p => E.speed(p, sel, v), key)), picks([[.5, '0.5x'], [1, 'Normal'], [1.25, '1.25x'], [1.5, '1.5x'], [2, '2x']], v => { act(p => E.speed(p, sel, v)); }, c.speed)); }
  if (seen) out.push(h2('Place'), row !== 'text' ? seg('Picture', 'fit', [['fill', 'Fill'], ['fit', 'Whole'], ['blur', 'Blur sides']]) : null, slide('Size', 'scale', .05, 4, .01, pct), slide('Turn', 'rot', -180, 180, 1, v => Math.round(v) + '°'), slide('See-through', 'opacity', 0, 1, .01, pct), row !== 'text' ? tick('Mirror', 'flip') : null, btn('Put it back in the middle', () => act(p => Object.assign(E.find(p, sel).c, { x: 0, y: 0, rot: 0, scale: 1 }))));
  if (seen && row !== 'text') out.push(h2('Crop'), ...[['Left', 'cropL'], ['Right', 'cropR'], ['Top', 'cropT'], ['Bottom', 'cropB']].map(([t, k]) => slide(t, k, 0, .45, .01, pct, change, c[k] || 0)), btn('No crop', () => act(p => Object.assign(E.find(p, sel).c, { cropL: 0, cropR: 0, cropT: 0, cropB: 0 }))));
  if (seen && row !== 'text') out.push(h2('Look'), picks(Object.keys(FILTERS).map(k => [k]), v => change('filter', v), c.filter), slide('Brightness', 'bright', .3, 2, .01, pct), slide('Contrast', 'contrast', .3, 2, .01, pct), slide('Colour', 'color', 0, 2.5, .01, pct), slide('Warmth', 'warm', -1, 1, .02, pct), seg('Camera', 'move', [['none', 'Still'], ['in', 'Move in'], ['out', 'Move out']]), seg('Edges', 'shape', [['none', 'Square'], ['round', 'Round'], ['circle', 'Circle']]), btn(row === 'main' ? 'Move on top of the video' : 'Move to the main row', () => { act(p => E.lift(p, sel)); }, 'wide'));
  return out;
}

// ---- Exporting
const opt = { short: 1080, fps: 30 }; let halt, film;
function options() { document.querySelectorAll('#out .seg').forEach(g => g.querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', String(opt[g.dataset.k] === +b.dataset.v)); b.onclick = () => { opt[g.dataset.k] = +b.dataset.v; fresh(); }; })); }
function fresh() { options(); halt?.abort(); halt = null; $('#film').hidden = $('#keep').hidden = $('#share').hidden = true; $('#film').removeAttribute('src'); $('#out .bar').hidden = true; $('#make').hidden = false; $('#say').textContent = `${clock(E.length(p))} long. It is made on this computer.`; }
$('#export').onclick = () => { stop(); fresh(); $('#out').showModal(); }; $('#shut').onclick = () => $('#out').close(); $('#out').onclose = () => { halt?.abort(); $('#film').pause(); };
const named = x => `${p.name.replace(/[\\/:*?"<>|]/g, '').trim() || 'video'}${x}`, give = (url, name) => { const a = el('a', { href: url, download: name }); a.click(); };
$('#make').onclick = async () => {
  const h = halt = new AbortController, t0 = performance.now(); $('#make').hidden = true; $('#out .bar').hidden = false; stage.close();
  try { const blob = await render(JSON.parse(JSON.stringify(p)), opt, x => { if (h !== halt) return; $('#out .bar i').style.width = x * 100 + '%'; const left = (performance.now() - t0) / x * (1 - x) / 1000; $('#say').textContent = x > .05 && left > 2 ? `About ${left > 90 ? Math.round(left / 60) + ' minutes' : Math.round(left) + ' seconds'} left. Keep this page open.` : 'Making your video'; }, h.signal); if (!blob || h !== halt) return; if (film) URL.revokeObjectURL(film.url); film = { blob, url: URL.createObjectURL(blob) }; $('#film').src = film.url; $('#film').hidden = $('#keep').hidden = false; $('#out .bar').hidden = true; $('#say').textContent = `Done. ${(blob.size / 1e6).toFixed(1)} MB. Watch it once before you post it.`; $('#share').hidden = !navigator.canShare?.({ files: [new File([blob], 'v.mp4', { type: 'video/mp4' })] }); } catch (e) { console.error(e); fresh(); $('#say').textContent = e instanceof Trouble ? e.message : `That didn't work: ${e.message}`; } finally { paint(); }
};
$('#keep').onclick = () => give(film.url, named('.mp4')); $('#share').onclick = () => navigator.share({ files: [new File([film.blob], named('.mp4'), { type: 'video/mp4' })] }).catch(() => {});
$('#pic').onclick = async () => { const s = new Stage(1), t = Math.min(now, Math.max(0, E.length(p) - .01)); await fonts(p); await s.ready(p, t); s.draw(p, t, groups); s.c.toBlob(b => { const u = URL.createObjectURL(b); give(u, named('.png')); setTimeout(() => URL.revokeObjectURL(u), 9000); s.close(); }); };

// ---- Projects
async function open(q) {
  stop(); stage.close(); live.clear(); cache.clear(); p = q; past = []; next = []; now = 0; sel = null; picked = []; tab = 'Media'; shut = false; $('#name').value = p.name; $('#shape').value = Object.entries(E.SHAPES).find(([, s]) => s[0] === p.w && s[1] === p.h)?.[0] || 'tall'; history.replaceState(null, '', '#' + p.id); $('#start').close(); let lost = 0;
  for (const f of p.files) { note(`Opening ${f.name}`, false, 0); try { if (f.tune || f.effect) { live.set(f.id, await openMade(f)); continue; } const b = await store.loadFile(f.id); if (!b) throw new Error('missing'); const [m, o] = await openFile(b, f.name, x => note(`Opening ${f.name}`, false, x)); live.set(f.id, o); f.loud ??= m.loud; f.gain ??= m.gain; thumbs(f.id, f, () => { line(); if (tab === 'Media') panel(); }).catch(() => {}); } catch (e) { console.error(e); lost++; } }
  note(lost ? `${lost} file${lost > 1 ? 's are' : ' is'} no longer in this browser, so those clips are empty.` : '', !!lost); await fonts(p); groups = E.captions(p); panel(); paint(); whole(); heads(); $('#kept').textContent = '';
}
async function start() {
  await keep(); stop(); $('.shapes').replaceChildren(...[['tall', 'TikTok, Shorts, Reels', 34, 60], ['wide', 'YouTube', 80, 45], ['square', 'Square post', 54, 54], ['portrait', 'Instagram post', 46, 57]].map(([k, t, w, h]) => el('button', { onclick: () => open(E.project(k)) }, el('i', { style: `width:${w}px;height:${h}px` }), t)));
  let had = []; try { had = await store.projects(); } catch {} $('#had').hidden = !had.length; $('#list').replaceChildren(...had.map(x => { const sure = btn('Delete', async () => { if (sure.textContent === 'Delete') { sure.textContent = 'Really delete?'; return; } if (x.id === p.id) { shut = true; clearTimeout(saving); } await store.removeProject(x.id); start(); }); return el('li', {}, el('button', { onclick: () => open(x.p) }, x.pic ? el('img', { src: x.pic, alt: '' }) : el('em'), el('span', {}, x.name, el('small', { textContent: new Date(x.when).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) }))), sure); })); if (!$('#start').open) $('#start').showModal();
}
$('#start').oncancel = e => { if (shut) { e.preventDefault(); open(E.project()); } };

let pick; $('#first').onclick = () => $('#file').click(); $('#file').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) add(f, p.main.length ? undefined : 'end'); };
$('#name').oninput = e => { p.name = e.target.value; clearTimeout(saving); saving = setTimeout(keep, 700); }; $('#shape').onchange = e => act(p => { [p.w, p.h] = E.SHAPES[e.target.value]; });
$('#undo').onclick = () => step(past, next); $('#redo').onclick = () => step(next, past); $('#all').onclick = start; $('#go').onclick = () => playing ? stop() : play(); $('#back').onclick = () => seek(now - 1 / 30); $('#fore').onclick = () => seek(now + 1 / 30); $('#split').onclick = cut; $('#dup').onclick = dup; $('#del').onclick = del; $('#tidy').onclick = clean;
addEventListener('keydown', e => {
  if (e.target.matches('input:not([type=range]):not([type=checkbox]),textarea,select') || document.querySelector('dialog[open]')) return; const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey, go = f => { e.preventDefault(); f(); };
  if (c && k === 'z') go(() => e.shiftKey ? step(next, past) : step(past, next)); else if (c && k === 'y') go(() => step(next, past)); else if (c && k === 'd') go(dup); else if (c) return; else if (k === ' ') { if (!e.target.matches('button,[type=checkbox]')) go(() => playing ? stop() : play()); } else if (k === 's') go(cut); else if (k === 'delete' || k === 'backspace') go(del); else if (e.target.matches('input')) return; else if (k === 'arrowleft') go(() => seek(now - (e.shiftKey ? 1 : 1 / 30))); else if (k === 'arrowright') go(() => seek(now + (e.shiftKey ? 1 : 1 / 30))); else if (k === 'home') go(() => seek(0)); else if (k === 'end') go(() => seek(E.length(p)));
});
let depth = 0; addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { depth++; $('#veil').hidden = false; } }); addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('#veil').hidden = true; } }); addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', async e => { e.preventDefault(); depth = 0; $('#veil').hidden = true; const f = [...e.dataTransfer.files]; if (!f.length) return; if (shut) await open(E.project()); add(f, p.main.length ? undefined : 'end'); });
new ResizeObserver(() => { fitScreen(); paint(); line(); }).observe($('#wrap')); addEventListener('pagehide', keep); if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

const id = location.hash.slice(1); let had; try { had = id && await store.loadProject(id); } catch {} if (had) await open(had.p); else await start();
// For the self-test.
window.studio = { E, stage, live, add, open, act, seek, play, stop, choose, write, clean, made, render, get p() { return p; }, get now() { return now; }, get playing() { return !!playing; }, get film() { return film?.blob; }, get said() { return said; }, ready: true };
