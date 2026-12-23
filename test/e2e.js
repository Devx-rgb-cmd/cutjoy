// Puts a whole recording through the real page in a hidden Chrome or Edge, then checks the finished video by watching and listening to it.
// talk.wav is a computer voice with known words, ums and pauses. The picture is drawn here, with the time painted into it, so sound and picture can be compared.
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serve } from './serve.js';
import { open } from './browser.js';
import { MAKE } from './clip.js';

const out = process.argv[2] || path.join(os.tmpdir(), 'cutjoy-test'); mkdirSync(out, { recursive: true });
// A second word picks one half, 1 or 2, so both can run side by side: node test/e2e.js out 1
const part = process.argv[3], site = await serve(), browser = await open(); let fails = 0; const say = (ok, x) => { if (!ok) fails++; console.log((ok ? 'pass  ' : 'FAIL  ') + x); };

const WAIT = `async()=>{for(let i=0;i<1100;i++){const s=cutjoy.state;if(s.page==='done'||s.page==='start'&&s.oops)return;await new Promise(r=>setTimeout(r,100))}throw new Error('took too long at: '+cutjoy.state.step)}`;
// Reads the finished file from the start: its size, the frame numbers painted in it, and its sound.
const LOOK = `async(k)=>{const m=await import('/vendor/mediabunny.js'),P=await import('/plan.js'),i=new m.Input({source:new m.BlobSource(cutjoy.blob),formats:m.ALL_FORMATS}),v=await i.getPrimaryVideoTrack(),a=await i.getPrimaryAudioTrack(),w=await v.getDisplayWidth(),h=await v.getDisplayHeight(),vd=await v.computeDuration(),ad=await a.computeDuration(),keep=cutjoy.state.now.keep,off=[];
 const c=new m.CanvasSink(v,{poolSize:1});if(k)for(let t=.2;t<vd-.1;t+=.73){const f=(await c.getCanvas(t)).canvas,g=f.getContext('2d'),row=k.y,q=k.q;const z=[1,1.1].map(z=>{let n=0,sure=1e9;for(let b=0;b<12;b++){const x=k.x+((b-6+.5)*q)*z,y=(row-h*.4)*z+h*.4,p=g.getImageData(Math.round(x),Math.round(y),1,1).data,l=(p[0]+p[1]+p[2])/3;sure=Math.min(sure,Math.abs(l-128));if(l>128)n|=1<<b}return[sure,n]}).sort((a,b)=>b[0]-a[0])[0];off.push(z[1]/30-P.toOld(keep,Math.floor(t*30+1e-6)/30))}
 let sum=0,n=0,peak=0;for await(const{buffer}of new m.AudioBufferSink(a).buffers())for(const x of buffer.getChannelData(0)){sum+=x*x;n++;peak=Math.max(peak,Math.abs(x))}return{w,h,vd,ad,off,rms:10*Math.log10(sum/n),peak,type:await v.getCodec()+'+'+await a.getCodec()}}`;
const shot = async (t, n) => writeFileSync(path.join(out, n + '.png'), Buffer.from(await t.shot(), 'base64'));
const frame = async (t, n, at) => writeFileSync(path.join(out, n + '.png'), Buffer.from(await t.run(`(async()=>{const m=await import('/vendor/mediabunny.js'),i=new m.Input({source:new m.BlobSource(cutjoy.blob),formats:m.ALL_FORMATS}),f=(await new m.CanvasSink(await i.getPrimaryVideoTrack(),{width:540}).getCanvas(${at})).canvas;return f.toDataURL('image/png').split(',')[1]})()`), 'base64'));
const SAID = 'here is the best way to clean your keyboard first unplug it and turn it upside down then use a soft brush between the keys never spray water on it follow me for more simple tips';

let code = 1;
try {
  const t = await browser.tab(site.url, 1400, 900), clean = x => x.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim(); let s, v; const ready = async () => { for (let i = 0; i < 100 && !await t.run('!!window.cutjoy').catch(() => false); i++) await new Promise(r => setTimeout(r, 100)); if (!await t.run('!!window.cutjoy')) throw new Error('the page did not start: ' + t.errors.join(' / ')); }; await ready(); await shot(t, 'start');
  if (part !== '2') {
  await t.run(`(async()=>{window.clip=await(${MAKE})(1920,1080);cutjoy.load(clip);await(${WAIT})()})()`);
  s = await t.run('cutjoy.state'); say(s.page === 'done', 'a wide video goes all the way through' + (s.oops ? ': ' + s.oops : ''));
  console.log(`      ${s.now.stats.before.toFixed(1)} s became ${s.now.stats.after.toFixed(1)} s, made in ${(s.took / 1000).toFixed(1)} s, ${(s.size / 1e6).toFixed(1)} MB, focus ${s.set.focus.toFixed(2)}`); console.log('      ' + JSON.stringify(s.now.stats));
  if (process.env.TALK) console.log(s.now.marks.map(w => `${w.text}${w.why ? '(' + w.why + ')' : ''}@${w.start.toFixed(2)}-${w.end.toFixed(2)}`).join(' '), '\n', s.now.keep.map(k => `${k.start.toFixed(2)}-${k.end.toFixed(2)}`).join(' '));
  await shot(t, 'done'); await frame(t, 'frame-1', 1.2); await frame(t, 'frame-2', 6);
  const kept = clean(s.now.marks.filter(w => !w.why).map(w => w.text).join(' '));
  say(kept === SAID, 'keeps every real word and nothing else' + (kept === SAID ? '' : ': ' + kept)); say(s.now.stats.ums === 2, `cuts both ums (${s.now.stats.ums})`); say(s.now.stats.after < 16, 'takes the long pauses out');
  const q = 22 * 1920 / 1080, wide = 1920 * 1920 / 1080, x = Math.min(0, Math.max(1080 - wide, 540 - s.set.focus * wide)) + wide * .7;
  v = await t.run(`(${LOOK})({x:${x},y:${1920 * .9 + q},q:${q}})`); const worst = Math.max(...v.off.map(Math.abs));
  say(v.w === 1080 && v.h === 1920, `finished video is ${v.w}x${v.h}, ${v.type}`); say(Math.abs(s.set.focus - .7) < .12, 'finds the person off to one side'); say(worst < .051, `every checked picture is the right moment (worst ${(worst * 1000).toFixed(0)} ms over ${v.off.length} places)`);
  say(Math.abs(v.vd - v.ad) < .12 && Math.abs(v.vd - s.now.stats.after) < .08, `picture and sound are the same length (${v.vd.toFixed(2)} and ${v.ad.toFixed(2)} s)`); say(v.rms > -24 && v.rms < -14 && v.peak <= 1, `normal loudness (${v.rms.toFixed(1)} dB, peak ${v.peak.toFixed(2)})`);
  // Changes by hand, then put the finished video through again: it should hear the same words, and find next to nothing left to cut.
  await t.run(`(async()=>{window.first=cutjoy.blob;document.querySelector('[data-k=look] [data-v=block]').click();document.querySelector('[data-k=frame] [data-v=fit]').click();document.querySelector('[data-k=music] [data-v=upbeat]').click();const b=[...document.querySelectorAll('#words button')].find(b=>b.textContent==='simple');b.click();document.querySelector('#fixc').click();document.querySelector('#redoit').click();await(${WAIT})()})()`);
  s = await t.run('cutjoy.state'); say(!clean(s.now.marks.filter(w => !w.why).map(w => w.text).join(' ')).includes('simple') && s.set.frame === 'fit', 'cutting a word by hand and updating'); await frame(t, 'frame-fit', 2);
  v = await t.run(`(${LOOK})(null)`); say(s.set.music === 'upbeat' && v.rms > -24 && v.rms < -14 && v.peak <= 1, `adds music without getting too loud (${v.rms.toFixed(1)} dB, peak ${v.peak.toFixed(2)})`);
  const [quiet, talk] = await t.run(`(async()=>{const{under}=await import('/tune.js'),v=new Float32Array(48000*8);for(let i=192000;i<384000;i++)v[i]=.2*Math.sin(i*.03);const o=await under(v,'soft',48000),alone=await under(new Float32Array(48000*8),'soft',48000),r=(x,v)=>{let n=0;for(let i=5*48000;i<7*48000;i++)n+=(x[i]-v[i])**2;return Math.sqrt(n/96000)};return[r(alone,new Float32Array(48000*8)),r(o,v)]})()`); say(quiet > .015 && talk < quiet * .8, 'music goes quieter while someone is talking');
  await t.run(`(async()=>{cutjoy.load(new File([window.first],'again.mp4',{type:'video/mp4'}));await(${WAIT})()})()`); s = await t.run('cutjoy.state');
  const heard = clean(s.words.map(w => w.text).join(' ')); say(heard === SAID, 'listening to the finished video gives the same words, no ums' + (heard === SAID ? '' : ': ' + heard)); say(s.now.stats.after > s.now.stats.before * .85, `little left to cut the second time (${s.now.stats.before.toFixed(1)} to ${s.now.stats.after.toFixed(1)} s)`);
  await t.run(`document.querySelector('#deep').click()`); for (let i = 0; i < 300 && !await t.run('!!window.studio?.ready').catch(() => false); i++) await new Promise(r => setTimeout(r, 100)); const ed = await t.run(`({n:studio.p.main.length,w:studio.E.spoken(studio.p).map(w=>w.text).join(' '),len:studio.E.length(studio.p),pic:studio.live.size})`); say(ed.n >= 1 && ed.pic === 1 && clean(ed.w) === SAID && Math.abs(ed.len - s.now.stats.after) < .01, 'opens in the full editor with every cut and word'); await shot(t, 'handed-over');
  }
  if (part !== '1') {
  if (part !== '2') { await t.cmd('Page.navigate', { url: site.url }); await new Promise(r => setTimeout(r, 500)); await ready(); }
  // A video already filmed upright.
  await t.run(`(async()=>{cutjoy.load(await(${MAKE})(720,1280,true,.012));await(${WAIT})()})()`); s = await t.run('cutjoy.state'); v = await t.run(`(${LOOK})(null)`); say(s.page === 'done' && v.w === 1080 && v.h === 1920 && s.now.stats.ums === 2, 'an upright video works too'); const noisy = clean(s.now.marks.filter(w => !w.why).map(w => w.text).join(' ')); say(noisy === SAID, 'keeps the right words with a loud fan in the room' + (noisy === SAID ? '' : ': ' + noisy)); await frame(t, 'frame-tall', 1.2);
  await t.run(`(async()=>{document.querySelector('#try').click();for(let i=0;i<100&&!(cutjoy.state.page==='busy'&&/pauses|said/.test(cutjoy.state.step));i++)await new Promise(r=>setTimeout(r,50))})()`); s = await t.run('cutjoy.state'); say(s.page === 'busy' && !s.oops, 'the example starts from its button'); await t.run(`document.querySelector('#stop').click()`);
  // Things that can't work should say why.
  await t.run(`(async()=>{cutjoy.load(new File(['hello'],'notes.txt'));await(${WAIT})()})()`); s = await t.run('cutjoy.state'); say(s.page === 'start' && /isn't a video/.test(s.oops), 'says so when the file is not a video');
  }
  const away = t.asked.filter(u => !u.startsWith(site.url) && !/^(blob|data):/.test(u)), errs = t.errors.filter(e => !/isn't a video/.test(e)); say(!away.length, `contacts no other site${away.length ? ': ' + away : ''}`); say(!errs.length, `no errors on the page${errs.length ? ': ' + [...new Set(errs)].join(' / ') : ''}`);
  say(await t.run(`fetch('https://example.com').then(()=>false,()=>true)`), 'the browser refuses to let the page contact another site');
  code = fails ? 1 : 0; console.log(fails ? `${fails} failed` : 'All good', 'pictures in ' + out);
} catch (e) { console.log('FAIL  stopped: ' + e.message); } finally { await browser.close(); site.close(); }
process.exit(code);
