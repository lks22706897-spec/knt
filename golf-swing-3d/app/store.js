// Swings made on this device, kept in this browser only.
let db = null; const mem = new Map();
const open = () => db ??= new Promise((ok, no) => { const r = indexedDB.open('golf3d', 1); r.onupgradeneeded = () => r.result.createObjectStore('swings', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }).catch(() => null);
const run = async (mode, fn) => { const d = await open(); if (!d) return null; return new Promise((ok, no) => { const t = d.transaction('swings', mode), q = fn(t.objectStore('swings')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }).catch(() => null); };
export async function list() { const a = await run('readonly', s => s.getAll()) ?? []; for (const x of a) mem.set(x.id, x); return [...mem.values()].sort((p, q) => q.at - p.at); }
export async function save(item) { mem.set(item.id, item); return (await run('readwrite', s => s.put(item))) != null; }
export async function remove(id) { mem.delete(id); await run('readwrite', s => s.delete(id)); }
export const recall = k => { try { return JSON.parse(localStorage.getItem('golf3d.' + k)); } catch { return null; } };
export const keep = (k, v) => { try { localStorage.setItem('golf3d.' + k, JSON.stringify(v)); } catch { /* private mode */ } };
