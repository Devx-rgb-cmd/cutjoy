// Keeps projects and their files in this browser, so work is still there tomorrow. Nothing goes anywhere else.
let db; const open = () => db ||= new Promise((ok, no) => { const r = indexedDB.open('cutjoy', 1); r.onupgradeneeded = () => { r.result.createObjectStore('projects', { keyPath: 'id' }); r.result.createObjectStore('files'); }; r.onsuccess = () => ok(r.result); r.onerror = () => { db = null; no(r.error); }; });
const run = async (store, mode, fn) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(store, mode), r = fn(t.objectStore(store)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error || new Error('This browser could not save it.')); }); };
export const saveFile = (id, blob) => run('files', 'readwrite', s => s.put(blob, id));
export const loadFile = id => run('files', 'readonly', s => s.get(id));
export const saveProject = (p, pic) => run('projects', 'readwrite', s => s.put({ id: p.id, name: p.name, when: Date.now(), pic, p }));
export const loadProject = id => run('projects', 'readonly', s => s.get(id));
export const projects = async () => (await run('projects', 'readonly', s => s.getAll())).sort((a, b) => b.when - a.when);
// Files are only let go when no other project uses them.
export async function removeProject(id) { const all = await projects(), gone = all.find(x => x.id === id); if (!gone) return; const used = new Set(all.filter(x => x.id !== id).flatMap(x => x.p.files.map(f => f.id))); await run('projects', 'readwrite', s => s.delete(id)); for (const f of gone.p.files) if (!used.has(f.id)) await run('files', 'readwrite', s => s.delete(f.id)); }
