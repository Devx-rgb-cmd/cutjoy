import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, voiced, unread, tidy, heard, captions, restarts, isUm, toNew, toOld, wording } from '../plan.js';

// Words said back to back from a start time, .3 s each.
const say = (at, text) => text.split(' ').map((t, i) => ({ text: t, start: at + i * .3, end: at + i * .3 + .28 }));
const loudOf = (...runs) => runs.map(r => [r[0].start, r.at(-1).end]);
const kept = p => p.marks.filter(w => !w.why).map(w => w.text).join(' ');
const inside = (keep, t) => keep.some(s => t >= s.start && t <= s.end);

test('ums', () => { for (const t of ['um', 'Umm,', 'UMM.', 'uh', 'Uhh', 'er', 'erm', 'hmm', 'Uh-huh.']) assert(isUm(t), t); for (const t of ['hum', 'umbrella', 'her', 'a', 'I', 'era', 'ha', 'on']) assert(!isUm(t), t); });
test('joins split words and skips sound labels', () => assert.deepEqual(tidy([{ text: ' Uh', start: 1, end: 1.1 }, { text: '-huh.', start: 1.1, end: 1.5 }, { text: ' [Music]', start: 2, end: 3 }]), [{ text: 'Uh-huh.', start: 1, end: 1.5 }]));

test('drops words made up in a silence', () => { const ws = [...say(1, 'more tips'), { text: 'you', start: 3.2, end: 4.6 }, { text: 'soft', start: 1.62, end: 1.8 }]; assert.deepEqual(heard(ws, [[1, 1.58]]).map(w => w.text), ['more', 'tips', 'soft']); assert.deepEqual(tidy([{ text: ' .', start: 1, end: 2 }]), []); });
test('drops a sign-off made up over music, and keeps a real one', () => {
  const said = (ws, loud) => heard(ws, loud).map(w => w.text).join(' '), talk = say(1, 'then you brew.');
  assert.equal(said([...talk, ...say(4, 'Thanks for watching!')], [[1, 9]]), 'then you brew.'); assert.equal(said([...talk, ...say(4, 'Bye!'), ...say(6, 'Bye!')], [[1, 9]]), 'then you brew.');
  assert.equal(said([{ text: 'brew.', start: 1, end: 2.5 }, ...say(2.5, 'Bye!')], [[1, 9]]), 'brew.'); // the reader stretched the last word
  assert.equal(said(say(5, 'Bye!'), [[0, 9]]), ''); // music and nothing else
  assert.equal(said([...talk, ...say(4, 'Thanks for watching!')], [[1, 1.9], [3.9, 5]]), 'then you brew. Thanks for watching!'); // said after a pause
  assert.equal(said([...talk, ...say(2.2, 'Thank you for watching. Bye!')], [[1, 9]]), 'then you brew. Thank you for watching. Bye!'); // said straight away, over music
  assert.equal(said([...talk, ...say(4, 'you can pour. Thank you all.')], [[1, 9]]), 'then you brew. you can pour. Thank you all.');
});
test('cuts long pauses and keeps every word', () => {
  const a = say(1, 'this is the start'), b = say(5, 'and this is more'), p = plan([...a, ...b], loudOf(a, b), 8);
  assert.equal(kept(p), 'this is the start and this is more'); assert.equal(p.keep.length, 2); assert(p.stats.after < 3.2); assert.equal(p.stats.pauses, 3);
  for (const w of [...a, ...b]) assert(inside(p.keep, w.start) && inside(p.keep, w.end - .01), w.text);
});
test('a longer pause is left in when asked for only a little cutting', () => {
  const a = say(1, 'one two'), b = say(2, 'three four'), ws = [...a, ...b], len = pace => plan(ws, loudOf(a, b), 3, { pace }).stats.after; assert(len('calm') > len('quick')); assert(len('quick') >= len('rapid'));
});
test('cuts an um in the middle of a stretch without touching its neighbours', () => {
  const ws = say(1, 'so um this works'), p = plan(ws, loudOf(ws), 4); assert.equal(kept(p), 'so this works'); assert(!inside(p.keep, 1.44)); assert(inside(p.keep, 1.15)); assert(inside(p.keep, 1.75)); assert.equal(p.stats.ums, 1);
  assert.equal(kept(plan(ws, loudOf(ws), 4, { ums: false })), 'so um this works');
});
test('cuts an um whose sound begins just inside the word before it', () => { const ws = [{ text: 'First,', start: 1, end: 1.8 }, { text: 'umm', start: 1.86, end: 3.1 }, { text: 'unplug', start: 3.4, end: 3.8 }], p = plan(ws, [[1, 1.36], [1.72, 3], [3.36, 3.8]], 5); assert(inside(p.keep, 1.2)); assert(!inside(p.keep, 1.9)); assert(!inside(p.keep, 2.5)); });
test('cuts a short noise with no words', () => { const a = say(1, 'one two'), b = say(5, 'three four'), p = plan([...a, ...b], [[1, 1.58], [3, 3.5], [5, 5.58]], 7); assert(!inside(p.keep, 3.2)); assert.equal(p.stats.ums, 1); });
test('keeps a long sound with no words, such as music or a demo', () => { const a = say(1, 'listen now'), p = plan(a, [[1, 1.58], [3, 8]], 9); assert(inside(p.keep, 5)); });
test('cuts the first go at a phrase', () => { const ws = say(0, 'then you take the then you take the brush'); assert.deepEqual([...restarts(ws)], [0, 1, 2, 3]); assert.equal(kept(plan(ws, loudOf(ws), 3)), 'then you take the brush'); });
test('cuts whole tries that the reader ended with a full stop', () => {
  const ws = say(0, 'The secret to crispy eggs. The secret to crispy eggs. The secret to crispy eggs is a really hot pan.'); assert.equal(kept(plan(ws, loudOf(ws), 6)), 'The secret to crispy eggs is a really hot pan.');
  assert.equal(restarts(say(0, 'Hello. Never spray water on it. Never spray water on it.')).size, 5);
});
test('leaves a phrase picked up again by the next sentence', () => { for (const t of ['I love a good cup of coffee. A good cup of coffee is hot.', 'You can. You can. You can.', 'I love you. I love you so much.', 'Is it hot? It is. Is it hot? It is.']) assert.equal(restarts(say(0, t)).size, 0, t); });
test('leaves repeats that are meant', () => { for (const t of ['very very good', 'I came. I saw it. I came. I saw it.', 'day by day by day', 'that that is']) assert.equal(restarts(say(0, t)).size, 0, t); });
test('a choice made by hand wins', () => { const ws = say(1, 'keep um this bit'); ws[1].cut = false; ws[3].cut = true; assert.equal(kept(plan(ws, loudOf(ws), 3)), 'keep um this'); });
test('kept parts are in order and never overlap', () => { const ws = [...say(.2, 'a um b uh c er d'), ...say(4, 'um um e f'), ...say(9, 'g um')]; const { keep } = plan(ws, [[.2, 2.3], [4, 5.2], [9, 9.6]], 10); keep.forEach((s, i) => { assert(s.end > s.start && s.start >= 0 && s.end <= 10); if (i) assert(s.start >= keep[i - 1].end - 1e-9); }); });

test('times map both ways', () => { const k = [{ start: 1, end: 2 }, { start: 5, end: 7 }]; assert.equal(toNew(k, 5.5), 1.5); assert.equal(toNew(k, 3), null); assert.equal(toOld(k, 1.5), 5.5); });
test('captions are short, in order, and hold only kept words', () => {
  const ws = [...say(1, 'here is the best way to um clean your keyboard.'), ...say(8, 'Never spray water')], p = plan(ws, [[1, 4], [8, 8.9]], 10), g = captions(p.marks, p.keep);
  assert.equal(g.flatMap(x => x.words.map(w => w.text)).join(' '), 'here is the best way to clean your keyboard. Never spray water');
  g.forEach((x, i) => { assert(x.words.length <= 4 && x.end > x.start); if (i) assert(x.start >= g[i - 1].end - 1e-9); }); assert(g.at(-1).end <= p.stats.after + 1e-9);
});
test('finds sound above the background', () => { const r = 8000, x = new Float32Array(r * 4); for (let i = 0; i < x.length; i++) x[i] = Math.sin(i) * (i > r && i < 2 * r ? .3 : .002); const v = voiced(x, r); assert.equal(v.length, 1); assert(Math.abs(v[0][0] - 1) < .05 && Math.abs(v[0][1] - 2) < .05); });
test('steady sound has no pauses', () => { const x = new Float32Array(16000).map((_, i) => Math.sin(i) * .1); assert.deepEqual(voiced(x, 8000), [[0, 2]]); });
test('title and hashtags use only what was said', () => { const w = wording(say(0, 'Hey guys, here is how to clean your keyboard. The keyboard needs a brush.').map(x => ({ ...x, why: '' }))); assert.equal(w.title, 'Here is how to clean your keyboard'); assert.match(w.caption, /#keyboard/); });
test('goes back for talking the reader skipped', () => {
  const loud = [[0, 1], [1.5, 3], [4, 6]];
  assert.equal(unread(loud, 6), null); assert.equal(unread(loud, 5.7), null); // the end of the last word is a little loose
  assert.equal(unread(loud, .9), 1.4); assert.equal(unread(loud, 3), 3.9);
  assert.equal(unread([[0, 1], [4, 4.3]], 1), null); // a knock at the end isn't talking
  assert.equal(unread([[0, 9]], 2), 2); // steady background sound
});
