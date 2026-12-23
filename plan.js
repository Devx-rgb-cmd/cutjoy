// Decides what to keep. No browser features in here, so it can be tested on its own.
const STEP = .02; // seconds per loudness reading
export const isUm = t => /^(u+h*m+|u+h+|e+r+m*|h+m+m*|a+h+m+|uh-?huh|mhm|mm+)$/.test(bare(t));
export const bare = t => t.toLowerCase().replace(/[^\p{L}\p{N}'-]/gu, '').replace(/^['-]+|['-]+$/g, '');

// The speech reader sometimes splits one word in two, such as "Uh" and "-huh."
export function tidy(raw) {
  const out = [];
  for (const w of raw) {
    const text = w.text.trim(); if (!/[\p{L}\p{N}]/u.test(text) || /^[[(*♪].*[\])*♪]?$/.test(text)) continue;
    const last = out.at(-1);
    if (last && /^[-'’%]/.test(text)) { last.text += text; last.end = Math.max(last.end, w.end ?? last.end); } else out.push({ text, start: w.start, end: Math.max(w.start + .05, w.end ?? w.start + .3) });
  }
  return out;
}

// heard drops words the reader made up in a silence, which it likes to do at the end of a recording.
// Word times are loose, so a real word may sit beside its sound, but never far from it.
export const heard = (words, loud) => unsaid(words.filter(w => loud.some(([a, b]) => w.start < b + .5 && w.end > a - .5)), loud);

// Over music with no talking, the reader likes to write a sign-off that nobody said. A real one comes soon after
// other words, or has a new sound starting right where it is said. Without either, it is dropped.
const SIGNOFF = /^(bye( bye)*|you|thank you|(thanks|thank you)( so much)? for watching)$/;
function unsaid(words, loud) {
  const out = [];
  for (let i = 0; i < words.length;) {
    let n = Math.min(6, words.length - i); for (; n; n--) { const next = words[i + n]; if (SIGNOFF.test(words.slice(i, i + n).map(w => bare(w.text)).join(' ')) && (!next || /[.!?]$/.test(words[i + n - 1].text))) break; }
    const at = words[i].start, last = out.at(-1); // the end of a word is often stretched to the next one, so its start counts too
    if (n && !(last && at - Math.min(last.end, last.start + .4) < 1) && !loud.some(([a]) => Math.abs(a - at) < .5)) i += n; else for (let k = Math.max(1, n); k; k--) out.push(words[i++]);
  }
  return out;
}

// voiced finds where there is sound that stands out from the background, as [start, end] pairs.
export function voiced(pcm, rate) {
  const n = Math.max(1, Math.round(rate * STEP)), db = [];
  for (let i = 0; i + n <= pcm.length; i += n) { let s = 0; for (let j = i; j < i + n; j++) s += pcm[j] * pcm[j]; db.push(10 * Math.log10(s / n + 1e-9)); }
  if (!db.length) return [];
  const sorted = [...db].sort((a, b) => a - b), at = p => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))], quiet = Math.max(-75, at(.08)), loud = at(.92);
  if (loud - quiet < 6) return [[0, pcm.length / rate]]; // steady sound all the way through, so there are no pauses to find
  const line = quiet + Math.max(5, (loud - quiet) * .3), out = [];
  db.forEach((v, i) => { if (v < line) return; const a = i * STEP, b = a + STEP, l = out.at(-1); if (l && a - l[1] < .12) l[1] = b; else out.push([a, b]); });
  return out.filter(([a, b]) => b - a > .05);
}

// unread says where to start listening again when the reader stopped early, or null if it got to the end of the talking.
export function unread(loud, end) {
  const rest = loud.filter(([, b]) => b > end + .4), left = rest.reduce((n, [a, b]) => n + b - Math.max(a, end), 0);
  return left > .8 ? Math.max(end, rest[0][0] - .1) : null;
}

// restarts finds a phrase that was started, dropped and said again. The first go is the one to cut.
// Stopping dead sounds like the end of a sentence, so a first go may end in a full stop if it began a sentence, has four words or more and is said again straight away.
export function restarts(words) {
  const t = words.map(w => bare(w.text)), stop = w => /[.!?]$/.test(w.text), cut = new Set;
  for (let i = 0; i < t.length; i++) for (let n = 8; n >= 3; n--) for (let k = n; k <= n + 2; k++) {
    if (i + k + n > t.length || cut.has(i)) continue;
    let same = true; for (let j = 0; j < n && same; j++) same = t[i + j] && t[i + j] === t[i + k + j];
    const whole = k === n && n >= 4 && (i === 0 || stop(words[i - 1]));
    if (same && !words.slice(i, i + k - (whole ? 1 : 0)).some(stop)) for (let j = i; j < i + k; j++) cut.add(j);
  }
  return cut;
}

export const PACE = { calm: .55, quick: .28, rapid: .14 };

// plan returns the parts of the original to keep, in order, and what was taken out.
// words: [{text, start, end, cut?}], where cut is set by hand to true or false and wins over the automatic choice.
export function plan(words, loud, length, { pace = 'quick', ums = true, again = true } = {}) {
  const gap = PACE[pace], redo = again ? restarts(words.filter(w => !isUm(w.text))) : new Set; let n = -1;
  const marks = words.map(w => { const um = isUm(w.text); if (!um) n++; const why = w.cut === true ? 'hand' : w.cut === false ? '' : um ? (ums ? 'um' : '') : redo.has(n) ? 'again' : ''; return { ...w, why }; });
  const spoken = marks.filter(w => !w.why), gone = marks.filter(w => w.why), hits = (a, b, w) => w.start < b && w.end > a;
  if (!words.length) { const s = join(loud, gap, length); return { keep: s, marks, stats: count(s, length, marks, 0) }; }
  let parts = [], mumbles = 0;
  for (const [a, b] of loud) {
    const mine = marks.filter(w => hits(a - .05, b + .05, w));
    // Sound with no words, between words, is usually an "um" the reader left out, a breath or a knock.
    if (!mine.length) { if (ums && b - a < 1.4) { mumbles++; continue; } parts.push([a, b]); continue; }
    // Word times are a little loose, so a kept word that only just touches this stretch doesn't save it.
    if (mine.some(w => w.why) && mine.every(w => w.why || Math.min(b, w.end) - Math.max(a, w.start) < .15 && w.end - w.start > .2)) continue;
    // Take the unwanted words out of this stretch, up to where the next word starts.
    let from = a;
    for (const w of mine) if (w.why) { const i = marks.indexOf(w), prev = marks[i - 1], next = marks[i + 1], s = Math.max(a, prev && !prev.why ? Math.min(Math.max(prev.end, w.start), w.start + .1) : w.start - .1), e = Math.min(b, next ? Math.max(next.start - .04, s) : b); if (s > from) parts.push([from, s]); from = Math.max(from, e); }
    if (b > from) parts.push([from, b]);
  }
  // A quiet word still counts, even where the sound level is low.
  for (const w of spoken) if (!parts.some(([a, b]) => Math.min(b, w.end) - Math.max(a, w.start) > .3 * Math.min(.5, w.end - w.start))) parts.push([w.start, Math.min(w.end, w.start + .8)]);
  const s = join(parts, gap, length, gone);
  return { keep: s, marks, stats: count(s, length, marks, mumbles) };
}

function join(parts, gap, length, gone = []) {
  const out = [];
  for (let [a, b] of [...parts].sort((x, y) => x[0] - y[0])) {
    // A little air before and after, but never back into something that was cut.
    a = Math.max(0, a - Math.min(.08, gap / 2)); b = Math.min(length, b + Math.min(.12, gap / 2));
    for (const w of gone) { if (w.end > a && w.end <= a + .081) a = w.end; if (w.start < b && w.start >= b - .121) b = w.start; }
    const l = out.at(-1);
    if (l && a - l.end < gap - .2 + .05 && !gone.some(w => w.start >= l.end - .06 && w.end <= a + .06)) l.end = Math.max(l.end, b); else if (l && a < l.end) { if (b > l.end) out.push({ start: l.end, end: b }); } else out.push({ start: a, end: b });
  }
  return out.filter(s => s.end - s.start > .1);
}
const total = s => s.reduce((n, x) => n + x.end - x.start, 0);
function count(keep, length, marks, mumbles) {
  let pauses = 0, at = 0; const has = (a, b) => marks.some(w => w.why && w.start < b && w.end > a);
  for (const s of [...keep, { start: length, end: length }]) { if (s.start - at > .25 && !has(at, s.start)) pauses++; at = s.end; }
  return { before: length, after: total(keep), pauses, ums: marks.filter(w => w.why === 'um').length + mumbles, again: marks.filter(w => w.why === 'again').length };
}

// toNew turns a time in the original into a time in the finished video, or null if that moment was cut.
export function toNew(keep, t) { let n = 0; for (const s of keep) { if (t < s.start) return null; if (t < s.end) return n + t - s.start; n += s.end - s.start; } return null; }
export function toOld(keep, t) { for (const s of keep) { const d = s.end - s.start; if (t < d) return s.start + t; t -= d; } const l = keep.at(-1); return l ? l.end - .001 : 0; }

// captions groups the kept words into short bits that are easy to read, with finished-video times.
export function captions(marks, keep) {
  const ws = []; let n = 0;
  const spans = keep.map(s => { const x = { ...s, at: n }; n += s.end - s.start; return x; });
  for (const w of marks) {
    if (w.why) continue;
    const s = spans.map(s => [Math.min(s.end, w.end) - Math.max(s.start, w.start), s]).sort((a, b) => b[0] - a[0])[0]; if (!s || s[0] <= 0) continue;
    const a = Math.max(w.start, s[1].start), b = Math.min(w.end, s[1].end); ws.push({ text: w.text, start: s[1].at + a - s[1].start, end: s[1].at + b - s[1].start });
  }
  return group(ws, n);
}
// group puts words that are said together on the screen together. n is where the video ends.
export function group(ws, n) {
  const out = [];
  for (const w of ws) {
    const g = out.at(-1), len = g ? g.words.reduce((k, x) => k + x.text.length + 1, 0) : 0;
    if (!g || g.words.length >= 4 || len + w.text.length > 18 || /[.!?,]$/.test(g.words.at(-1).text) || w.start - g.end > .5) out.push({ words: [w], start: w.start, end: w.end }); else { g.words.push(w); g.end = w.end; }
  }
  out.forEach((g, i) => { g.end = Math.min(out[i + 1]?.start ?? n, g.end + .6); });
  return out;
}

const DULL = new Set('about after again all also and any are because been before being best but can could did does doing dont down each even every first for from get gets give going gonna good got had has have hello here hey how into its just know let lets like look make makes many may more most much need never next not now off one only other our out over really right said same say see should show simple some something still such take than thank thanks that the their them then there these they thing things think this those through time tips today too under until use used using very video videos want was way welcome well were what when where which while who why will with without would yeah yes you your follow subscribe spray turn between upside down above below behind without instead already always'.split(' '));
// words suggests a title and caption using only what was said.
export function wording(marks) {
  const said = marks.filter(w => !w.why).map(w => w.text).join(' ').replace(/\s+/g, ' ').trim(); if (!said) return { title: '', caption: '' };
  let title = (said.match(/^.{12,}?[.!?](?=\s|$)/)?.[0] || said).replace(/^(?:hey|hi|hello|so|okay|ok|alright|well)\b[ ,]*(?:guys|everyone|everybody)?[ ,.!]*/i, '').replace(/[.]$/, ''); if (title.length > 80) title = title.slice(0, 78).replace(/\s+\S*$/, '') + '…';
  title = title.charAt(0).toUpperCase() + title.slice(1);
  const n = new Map; for (const w of said.split(' ').map(bare)) if (w.length > 3 && /^\p{L}+$/u.test(w) && !DULL.has(w)) n.set(w, (n.get(w) || 0) + 1);
  const ranked = [...n].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length), tags = [...ranked.filter(x => x[1] > 1).slice(0, 3), ...ranked.filter(x => x[1] === 1)].slice(0, Math.max(1, Math.min(3, ranked.filter(x => x[1] > 1).length))).map(x => '#' + x[0]);
  return { title, caption: [title, tags.join(' ')].filter(Boolean).join('\n\n') };
}
