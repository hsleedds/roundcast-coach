// 러프 클리너 — 기기 안 저장소 (IndexedDB). 서버로 아무것도 보내지 않음.
const DB = 'roughcleaner', VER = 1, ST = 'videos';
export const SCHEMA = 2; // 2: mode(풀스윙/퍼팅) 추가, 영상 비우기(videoCleared)
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(ST)) {
        const s = db.createObjectStore(ST, { keyPath: 'id' });
        s.createIndex('createdAt', 'createdAt');
      }
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
function tx(mode, fn) {
  return open().then(db => new Promise((res, rej) => {
    const t = db.transaction(ST, mode); const s = t.objectStore(ST);
    let out; Promise.resolve(fn(s, v => (out = v))).catch(rej);
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}
// 예전 기록을 지금 형식으로 맞춘다 (저장할 때 함께 반영)
export function normalize(rec) {
  if (!rec) return rec;
  if (!rec.mode) rec.mode = rec.club === '퍼터' ? 'putt' : 'full';
  rec.schemaVersion = SCHEMA;
  return rec;
}
export async function putVideo(rec) {
  normalize(rec);
  rec.updatedAt = Date.now();
  await tx('readwrite', s => s.put(rec));
  return rec;
}
export async function getVideo(id) {
  return normalize(await tx('readonly', (s, set) => req(s.get(id)).then(set)));
}
// 시범 영상(isDemo)은 영상함과 따로 본다. demo: false(기본) = 내 영상만 · true = 시범 영상만
export async function listVideos({ demo = false } = {}) {
  const all = await tx('readonly', (s, set) => req(s.getAll()).then(set));
  return (all || []).filter(v => !!v.isDemo === demo).map(normalize).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt);
}
export async function deleteVideo(id) {
  const v = await getVideo(id);
  await tx('readwrite', s => s.delete(id));
  if (v && v.pairId) {
    const p = await getVideo(v.pairId);
    if (p && p.pairId === id) { p.pairId = null; await putVideo(p); }
  }
  revoke(id);
}
export async function updateVideo(id, patch) {
  const v = await getVideo(id); if (!v) return null;
  Object.assign(v, patch); return putVideo(v);
}

// 영상 주소(같은 영상은 같은 주소 재사용)
const urls = new Map();
export function urlFor(rec) {
  if (!rec || !rec.blob) return null;
  const key = rec.blobId || rec.id;
  if (!urls.has(key)) urls.set(key, URL.createObjectURL(rec.blob));
  return urls.get(key);
}
export function revoke(id) { const u = urls.get(id); if (u) { URL.revokeObjectURL(u); urls.delete(id); } }

// 저장 유지 요청 (아이폰은 홈 화면에 추가해야 잘 지켜짐)
export async function askPersist() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch (e) {}
  return false;
}
export async function usage() {
  try { const e = await navigator.storage.estimate(); return e; } catch (e) { return null; }
}
