import { plan, voiced, tidy, heard, captions, wording } from './plan.js';
import { fromAuto } from './edit.js';
import { saveFile, saveProject } from './store.js';
import { openVideo, readSound, resample, findFocus, make, Trouble, RATE } from './film.js';

const $ = s => document.querySelector(s), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const SETS = { pace: 'quick', look: 'pop', frame: 'fill', music: 'off', ums: true, redo: true, zoom: true };
let set = { ...SETS }, src, pcm, loud, spoke, words, now, film, name, job = 0, halt, ear, took = 0, own = false, from;

// Keeps a copy for use without internet.
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

const show = id => { if (id === 'start') $('#show').play().catch(() => {}); else $('#show').pause(); for (const m of ['start', 'busy', 'done']) $('#' + m).hidden = m !== id; $('#again').hidden = id !== 'done'; $('#fix').hidden = true; };
const STEPS = ['Listening for pauses', 'Writing down what you said', 'Making your video'];
const step = (text, p, hint) => { const at = STEPS.indexOf(text); [...$('#steps').children].forEach((li, i) => { li.className = i < at ? 'past' : i === at ? 'now' : ''; }); $('#step').textContent = text; $('.bar i').style.width = p * 100 + '%'; if (hint != null) $('#hint').textContent = hint; };
const clock = s => { s = Math.round(s); return s < 60 ? `${s} seconds` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function hear(audio, progress) {
  ear ||= new Worker('listen.js', { type: 'module' });
  const id = job; return new Promise((ok, no) => {
    ear.onmessage = ({ data: d }) => { if (d.id !== id) return; if (d.words) ok(d.words); else if (d.error) no(new Error(d.error)); else progress(d.progress); };
    ear.onerror = () => { ear = null; no(new Error('The speech reader could not start.')); };
    ear.postMessage({ pcm: audio, id }, [audio.buffer]);
  });
}

export async function load(file) {
  const me = ++job; from = file; halt?.abort(); $('#film').pause(); $('#oops').textContent = ''; name = (file.name || 'video').replace(/\.\w+$/, ''); set = { ...SETS }; own = false;
  show('busy'); step('Opening your video', .02, ''); peek(file); const t0 = performance.now();
  try {
    src = await openVideo(file); if (me !== job) return;
    if (src.length > 1200) throw new Trouble('This video is longer than 20 minutes. Trim it first, or record in shorter parts.');
    $('#framing').hidden = $('#side').hidden = src.w / src.h < .6;
    step('Listening for pauses', .04); pcm = await readSound(src, p => me === job && step('Listening for pauses', .04 + p * .06)); if (me !== job) return;
    loud = voiced(pcm, RATE);
    step('Writing down what you said', .1, 'The first video takes longer, because the speech reader has to load.');
    const [raw, focus] = await Promise.all([hear(await resample(pcm, RATE, 16000), p => me === job && step('Writing down what you said', .1 + p * .3, '')), src.w / src.h < .6 ? .5 : findFocus(src)]); if (me !== job) return;
    spoke = tidy(raw); words = heard(spoke, loud); set.focus = focus;
    await build(me, .4); took = performance.now() - t0; $('#took').textContent = `Made in ${clock(took / 1000)}, on this computer.`;
  } catch (e) { if (me === job) fail(e); }
}
// Shows the person's own video while they wait.
function peek(file) { const v = $('#mine'); if (v.src) URL.revokeObjectURL(v.src); v.hidden = true; v.onloadeddata = () => { v.hidden = false; v.currentTime = Math.min(1, v.duration / 2); }; v.src = URL.createObjectURL(file); }
function fail(e) { console.error(e); show('start'); $('#oops').textContent = e instanceof Trouble ? e.message : `That didn't work: ${e?.message || e}`; }

async function build(me = ++job, from = 0) {
  halt = new AbortController; $('#film').pause(); show('busy'); step('Making your video', from, '');
  now = plan(words, loud, src.length, { pace: set.pace, ums: set.ums, again: set.redo });
  if (!now.keep.length) throw new Trouble('No talking was found in this video.');
  const t0 = performance.now(), blob = await make({ src, pcm, loud, keep: now.keep, groups: captions(now.marks, now.keep), ...set }, p => { if (me !== job) return; const left = (performance.now() - t0) / p * (1 - p) / 1000; step('Making your video', from + p * (1 - from), p > .08 && left > 3 ? `About ${clock(left)} left` : ''); }, halt.signal);
  if (!blob || me !== job) return;
  if (film) URL.revokeObjectURL(film.url); film = { blob, url: URL.createObjectURL(blob) };
  still(film.url); if (!own) $('#cap').value = wording(now.marks).caption; $('#next').textContent = ''; $('#took').textContent = '';
  $('#share').hidden = !navigator.canShare?.({ files: [asFile()] }); $('#stale').hidden = true; panel(); show('done'); scrollTo(0, 0);
}

// Rests on a moment with a caption showing, then plays from the start.
function still(url) { const v = $('#film'); v.src = url; v.onloadedmetadata = () => { v.currentTime = Math.min(.8, v.duration / 2); }; v.onplay = () => { v.onplay = null; v.currentTime = 0; }; }
function panel() {
  const s = now.stats, many = (n, a, b) => n ? `${n} ${n === 1 ? a : b}` : '', bits = [many(s.pauses, 'pause', 'pauses'), many(s.ums, 'um', 'ums'), many(s.again, 'word you said twice', 'words you said twice')].filter(Boolean);
  $('#sum').textContent = `${clock(s.before)} became ${clock(s.after)}.` + (bits.length ? ` Gone: ${bits.length > 1 ? bits.slice(0, -1).join(', ') + ' and ' + bits.at(-1) : bits[0]}.` : '');
  controls();
}
function controls() {
  document.querySelectorAll('.seg').forEach(g => g.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', set[g.dataset.k] === b.dataset.v)));
  $('#ums').checked = set.ums; $('#redo').checked = set.redo; $('#zoom').checked = set.zoom; $('#focus').value = set.focus; $('#focus').disabled = set.frame === 'fit';
  const m = plan(words, loud, src.length, { pace: set.pace, ums: set.ums, again: set.redo }).marks;
  $('#words').replaceChildren(...m.flatMap((w, i) => { const b = el('button', w.why ? 'cut' : '', w.text); b.onclick = () => fix(i, b, !!w.why); return [b, ' ']; }));
}
function changed() { controls(); $('#stale').hidden = false; }

let fixing = null;
function fix(i, b, cut) { fixing = i; const f = $('#fix'), r = b.getBoundingClientRect(); $('#fixt').value = words[i].text; $('#fixc').textContent = cut ? 'Bring back' : 'Cut'; f.hidden = false; f.style.left = Math.max(8, Math.min(r.left, innerWidth - f.offsetWidth - 8)) + scrollX + 'px'; f.style.top = r.bottom + scrollY + 6 + 'px'; $('#fixt').select(); }
$('#fix').onsubmit = e => { e.preventDefault(); const t = $('#fixt').value.trim(); if (t && t !== words[fixing].text) { words[fixing] = { ...words[fixing], text: t, cut: words[fixing].cut ?? false }; changed(); } $('#fix').hidden = true; };
$('#fixc').onclick = () => { words[fixing] = { ...words[fixing], cut: $('#fixc').textContent === 'Cut' }; $('#fix').hidden = true; changed(); };
addEventListener('pointerdown', e => { if (!e.target.closest('#fix,#words')) $('#fix').hidden = true; });

document.querySelectorAll('.seg button').forEach(b => b.onclick = () => { set[b.parentNode.dataset.k] = b.dataset.v; changed(); });
for (const k of ['ums', 'redo', 'zoom']) $('#' + k).onchange = e => { set[k] = e.target.checked; changed(); };
$('#focus').oninput = e => { set.focus = +e.target.value; $('#stale').hidden = false; };
$('#redoit').onclick = () => { const me = ++job; build(me).catch(e => me === job && fail(e)); };
$('#stop').onclick = () => { job++; halt?.abort(); if (ear) { ear.terminate(); ear = null; } show(film && now && src ? 'done' : 'start'); };

const asFile = () => new File([film.blob], name + '-short.mp4', { type: 'video/mp4' });
function save() { const a = el('a'); a.href = film.url; a.download = name + '-short.mp4'; a.click(); }
// Hands everything over to the full editor: the video, the words and the cuts.
$('#deep').onclick = async () => { $('#next').textContent = 'Opening the full editor'; const p = fromAuto({ name, meta: { name: from.name || 'video', w: src.w, h: src.h, length: src.length, sound: true }, words, loud, keep: now.keep, set }); try { await saveFile(p.files[0].id, from); await saveProject(p); location.href = 'editor.html#' + p.id; } catch { $('#next').textContent = 'This browser is out of room, so the editor could not open this video. Save the video first, then add it in the editor.'; } };
$('#cap').oninput = () => own = true; $('#save').onclick = save;
$('#share').onclick = () => navigator.share({ files: [asFile()], text: $('#cap').value }).catch(e => { if (e.name !== 'AbortError') $('#next').textContent = "Sharing didn't work here. Use Save video instead."; });
// Opens the site's own upload page. Posting is always the person's own click.
const post = (site, url) => async () => { let copied = true; try { await navigator.clipboard.writeText($('#cap').value); } catch { copied = false; } save(); open(url, '_blank', 'noopener'); $('#next').textContent = `${site} is open in a new tab. Drop in ${name}-short.mp4 from your downloads${copied ? ', then paste the caption. It is already copied.' : ' and copy the caption from here.'}`; };
$('#tt').onclick = post('TikTok', 'https://www.tiktok.com/upload'); $('#yt').onclick = post('YouTube', 'https://www.youtube.com/upload');

$('#pick').onclick = $('#again').onclick = () => $('#file').click(); $('#file').onchange = e => { if (e.target.files[0]) load(e.target.files[0]); e.target.value = ''; };
$('#try').onclick = async () => { try { const r = await fetch('docs/example.mp4'); if (!r.ok) throw new Error('the example is missing'); await load(new File([await r.blob()], 'example.mp4', { type: 'video/mp4' })); } catch { $('#oops').textContent = 'The example could not be loaded. Check your connection, or choose a video of your own.'; } };
if (!matchMedia('(prefers-reduced-motion:reduce)').matches) $('#show').play().catch(() => {});
addEventListener('resize', () => { $('#fix').hidden = true; });
let depth = 0; addEventListener('dragenter', e => { if (e.dataTransfer?.types.includes('Files')) { depth++; $('#veil').hidden = false; } }); addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('#veil').hidden = true; } });
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); depth = 0; $('#veil').hidden = true; if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });

// The bars on the first page: talking, with pauses and ums that close up.
const tape = $('.tape'); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, bar = (h, box) => { const i = el('i'); i.style.height = h + '%'; box.append(i); };
for (let k = 0; k < 14; k++) { for (let i = 0, n = 10 + rnd() * 9; i < n; i++) bar(22 + 74 * rnd() * Math.sin(Math.PI * (i + .6) / (n + .6)), tape); const s = el('span'); if (k % 3 === 1) { s.style.setProperty('--w', '74px'); s.append(el('b', '', 'umm')); } else { s.style.setProperty('--w', 46 + rnd() * 90 + 'px'); for (let i = 0; i < 9; i++) bar(4, s); } tape.append(s); }

// For the self-test.
window.cutjoy = { load, get state() { return { job, page: ['start', 'busy', 'done'].find(m => !$('#' + m).hidden), step: $('#step').textContent, oops: $('#oops').textContent, words, spoke, loud, now, set, took, size: film?.blob.size }; }, get blob() { return film?.blob; } };
