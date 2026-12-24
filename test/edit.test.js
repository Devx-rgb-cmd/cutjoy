import test from 'node:test'; import assert from 'node:assert/strict';
import * as E from '../edit.js';
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m || ''} ${a} is not ${b}`);
const f = { id: 'f', kind: 'video', length: 20, w: 1920, h: 1080, talk: true, words: ['one', 'two', 'umm', 'three', 'four'].map((text, i) => ({ text, start: i * 2 + .2, end: i * 2 + .8 })), loud: [0, 2, 4, 6, 8].map(a => [a + .2, a + .8]) };
const make = (...parts) => { const p = E.project(); p.files.push(f); for (const [a, b, o] of parts) p.main.push(E.clip(f, { in: a, out: b, ...o })); return p; };

test('clips play one after another, and a transition overlaps two', () => { const p = make([0, 4], [4, 10, { trans: 'fade', tlen: 1 }], [10, 12]), l = E.lay(p); near(l[1].start, 3); near(l[2].start, 9); near(E.length(p), 11); near(l[0].tail, 1); });
test('a transition is never longer than half a clip', () => { near(E.lay(make([0, 1], [1, 9, { trans: 'fade', tlen: 3 }]))[1].mix, .5); });
test('splitting keeps every moment', () => { const p = make([2, 10, { speed: 2 }]), id = E.split(p, p.main[0].id, 1); near(p.main[0].out, 4); near(p.main[1].in, 4); near(E.length(p), 4); assert.equal(p.main[1].id, id); assert.equal(E.split(p, id, 1.01), null, 'too close to the edge'); });
test('splitting text keeps the words on both sides', () => { const p = make([0, 9]); p.text.push(E.words({ at: 1, out: 4 })); E.split(p, p.text[0].id, 2); assert.deepEqual(p.text.map(t => [t.at, E.long(t), t.text]), [[1, 1, 'Your text'], [2, 3, 'Your text']]); });
test('taking out a clip moves what sits above along with it', () => { const p = make([0, 4], [4, 8], [8, 12]); p.text.push(E.words({ at: 2 }), E.words({ at: 5 }), E.words({ at: 9 })); E.remove(p, p.main[1].id); near(E.length(p), 8); assert.deepEqual(p.text.map(t => t.at), [2, 4, 5]); });
test('carving keeps items on the same moment', () => { const p = make([0, 10]); p.sound.push(E.tune(f, { at: 7 })); E.carve(p, p.main[0].id, [{ start: 0, end: 2 }, { start: 5, end: 10 }]); near(E.length(p), 7); near(p.sound[0].at, 4); assert.equal(new Set(p.main.map(c => c.id)).size, 2); });
test('trimming stays inside the file', () => { const p = make([5, 10], [0, 3]), [a, b] = p.main.map(c => c.id); p.text.push(E.words({ at: 6 })); E.trim(p, a, 'out', 99); near(p.main[0].out, 20); near(p.text[0].at, 16); E.trim(p, a, 'in', -99); near(p.main[0].in, 0); E.trim(p, b, 'out', 0); near(E.long(p.main[1]), .1); });
test('trimming the start of a picture on top keeps its end still', () => { const p = make([0, 9]); p.files.push({ id: 'i', kind: 'image', w: 10, h: 10 }); p.over.push(E.clip(p.files[1], { at: 2 })); E.trim(p, p.over[0].id, 'in', 3); near(p.over[0].at, 3); near(p.over[0].at + E.long(p.over[0]), 6); E.trim(p, p.over[0].id, 'in', -5); near(p.over[0].at, 0); near(E.long(p.over[0]), 6); });
test('changing speed changes the length and what follows', () => { const p = make([0, 4], [4, 8]); p.text.push(E.words({ at: 5 })); E.speed(p, p.main[0].id, 2); near(E.length(p), 6); near(p.text[0].at, 3); });
test('long music does not make the video longer', () => { const p = make([0, 4]); p.sound.push(E.tune({ id: 'm', length: 600 })); near(E.length(p), 4); });
test('a clip can go on top and come back', () => { const p = make([0, 4], [4, 8]), id = p.main[1].id; E.lift(p, id); assert.equal(E.find(p, id).row, 'over'); near(p.over[0].at, 4); E.lift(p, id); assert.equal(E.find(p, id).i, 1); assert.equal(p.main[1].at, undefined); });
test('words follow the cuts', () => { const p = make([0, 3], [6, 10]); assert.deepEqual(E.spoken(p).map(w => w.text), ['one', 'two', 'three', 'four']); near(E.spoken(p)[2].start, 3.2); });
test('cutting words by hand takes out just those', () => { const p = make([0, 10]); E.cutWords(p, E.spoken(p).filter(w => w.text === 'two' || w.text === 'four')); assert.deepEqual(E.spoken(p).map(w => w.text), ['one', 'umm', 'three']); assert.equal(p.main.length, 2 + 1); });
test('cleaning takes out ums and pauses and keeps the words', () => { const p = make([0, 10]), s = E.clean(p, null, { pace: 'quick' }); assert.deepEqual(E.spoken(p).map(w => w.text), ['one', 'two', 'three', 'four']); assert.ok(s > 5, 'saved ' + s); });
test('cleaning a trimmed clip never brings back what was trimmed', () => { const p = make([3, 10]); E.clean(p, p.main[0].id, { pace: 'quick' }); assert.ok(p.main.every(c => c.in >= 3)); assert.deepEqual(E.spoken(p).map(w => w.text), ['three', 'four']); });
test('items at the same time get their own lane', () => { const r = [E.words({ at: 0 }), E.words({ at: 1 }), E.words({ at: 3 })], l = E.lanes(r); assert.equal(l.count, 2); assert.equal(l.at.get(r[2].id), 0); });
test('snapping only pulls when close', () => { assert.equal(E.snap(4.95, [0, 5], .1), 5); assert.equal(E.snap(4.8, [0, 5], .1), 4.8); });
test('the one-drop result opens as a project', () => { const p = E.fromAuto({ name: 'x', meta: { w: 1920, h: 1080, length: 20 }, words: f.words, loud: f.loud, keep: [{ start: 0, end: 3 }, { start: 6, end: 9 }], set: { focus: .7, zoom: true, look: 'block', frame: 'fill' } }); near(E.length(p), 6); assert.equal(p.main[1].scale, 1.1); assert.ok(p.main[0].x < 0, 'the picture moves left to show someone on the right'); assert.equal(p.cap.look, 'block'); });

test('a hiss goes with the word that is spelled with it', async () => {
  const { side } = await import('../edit.js'), w = text => ({ text });
  assert.equal(side(w('more'), w('simple')), -1); assert.equal(side(w('tips,'), w('and')), 1); assert.equal(side(w('this'), w('sounds')), 0); assert.equal(side(w('simple'), w('tips')), 0); assert.equal(side(undefined, w('First')), -1);
});

test('cropping keeps the sides as they are seen, and stays through a split', () => {
  const p = make([0, 8]); Object.assign(p.main[0], { cropL: .2, cropT: .1 });
  const a = E.framed(p.main[0]); near(a.x, .2); near(a.w, .8); near(a.y, .1); near(a.h, .9);
  p.main[0].flip = true; near(E.framed(p.main[0]).x, 0); near(E.framed(p.main[0]).w, .8);
  near(E.framed({ cropL: 2, cropR: 2 }).w, .1, 'never cropped away to nothing'); near(E.framed({}).w, 1, 'an older project has no crop');
  E.split(p, p.main[0].id, 4); assert.equal(p.main[1].cropL, .2);
});
