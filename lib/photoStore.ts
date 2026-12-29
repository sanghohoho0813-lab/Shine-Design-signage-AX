"use client";

/* ---------------------------------------------------------------------------
   사진 창고 (v24) — IndexedDB. localStorage(약 5MB)에는 사진이 들어가지 않는다.
   · 올릴 때 긴 변 1600px JPEG로 줄인다. 다시 그리는 과정에서 위치정보(GPS)·기종 같은 EXIF도 사라진다
   · 목록용 작은 그림(360px)을 함께 둔다 — 폰에서 수십 장을 한꺼번에 펼쳐도 버벅이지 않게
   · 사진은 이 기기에만 있다. 옮기려면 설정 > 데이터 > '사진까지 백업'
--------------------------------------------------------------------------- */
import { useEffect, useState } from "react";
import { fitSize, orphans } from "./photo";
import { readRecovery } from "./recovery";

const DB = "shine-ax-photos", STORE = "photos";
interface Row { id: string; at: number; full: Blob; thumb: Blob }

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  dbp ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
    r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error("blocked"));
  }).catch((e) => { dbp = null; throw e; });
  return dbp;
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await open()).transaction(STORE, mode);
  const req = fn(tx.objectStore(STORE));
  return new Promise((ok, no) => { tx.oncomplete = () => ok(req.result); tx.onerror = () => no(tx.error); tx.onabort = () => no(tx.error ?? new Error("abort")); });
}

export const getPhoto = async (id: string): Promise<Row | null> => { try { return (await run<Row | undefined>("readonly", (s) => s.get(id))) ?? null; } catch { return null; } };
export const havePhotos = async (): Promise<Set<string>> => { try { return new Set((await run("readonly", (s) => s.getAllKeys())).map(String)); } catch { return new Set(); } };
export async function dropPhotos(ids: string[]) {
  for (const id of ids) { forget(id); try { await run("readwrite", (s) => s.delete(id)); } catch {} }
}
const changed = () => window.dispatchEvent(new Event("shine-photos"));

/* -------------------------------- 줄이기 -------------------------------- */
async function draw(src: ImageBitmap | HTMLImageElement, sw: number, sh: number, max: number, q: number): Promise<{ blob: Blob; w: number; h: number }> {
  const { w, h } = fitSize(sw, sh, max);
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d");
  if (!x) throw new Error("canvas");
  x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); // 투명 PNG가 검게 나오지 않게
  x.drawImage(src, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", q));
  c.width = c.height = 0; // 사파리는 캔버스 메모리를 늦게 돌려준다
  if (!blob) throw new Error("encode");
  return { blob, w, h };
}
async function decode(file: Blob): Promise<{ src: ImageBitmap | HTMLImageElement; w: number; h: number; done: () => void }> {
  try {
    const b = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { src: b, w: b.width, h: b.height, done: () => b.close() };
  } catch {
    // createImageBitmap이 못 여는 형식(일부 HEIC)도 <img>로는 열리는 기기가 있다
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch (e) { URL.revokeObjectURL(url); throw e; }
    return { src: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
  }
}

export type SaveFail = "read" | "store";
/** 사진 한 장을 줄여 넣는다. 사진이 아니면 "read", 저장이 막혔거나 자리가 없으면 "store" */
export async function savePhoto(id: string, file: Blob): Promise<{ w: number; h: number } | SaveFail> {
  let full, thumb;
  try {
    const d = await decode(file);
    try { full = await draw(d.src, d.w, d.h, 1600, 0.82); thumb = await draw(d.src, d.w, d.h, 360, 0.7); } finally { d.done(); }
  } catch { return "read"; }
  try { await run("readwrite", (s) => s.put({ id, at: Date.now(), full: full.blob, thumb: thumb.blob } satisfies Row)); } catch { return "store"; }
  changed();
  return { w: full.w, h: full.h };
}
/** 백업 파일에서 온 사진 — 이미 줄인 것이라 다시 줄이지 않는다. 있는 사진은 건너뛴다. 넣은 장수를 돌려준다 */
export async function restorePhotos(files: { id: string; data: Uint8Array }[]): Promise<{ added: number; failed: number }> {
  const have = await havePhotos();
  let added = 0, failed = 0;
  for (const f of files) {
    if (have.has(f.id)) continue;
    const full = new Blob([f.data as BlobPart], { type: "image/jpeg" });
    try {
      const d = await decode(full);
      let thumb;
      try { thumb = await draw(d.src, d.w, d.h, 360, 0.7); } finally { d.done(); }
      await run("readwrite", (s) => s.put({ id: f.id, at: Date.now(), full, thumb: thumb.blob } satisfies Row));
      added++;
    } catch { failed++; }
  }
  if (added) changed();
  return { added, failed };
}

/** 저장 장수와 용량 */
export async function photoUsage(): Promise<{ count: number; bytes: number }> {
  try {
    const rows = await run<Row[]>("readonly", (s) => s.getAll());
    return { count: rows.length, bytes: rows.reduce((n, r) => n + r.full.size + r.thumb.size, 0) };
  } catch { return { count: 0, bytes: 0 }; }
}

/** 앱을 열 때 한 번 — 지운 지 하루가 지난 사진 파일을 치운다 (lib/photo.ts orphans) */
export async function sweepPhotos(stateRaw: string | null): Promise<number> {
  if (!stateRaw) return 0;
  try {
    const rows = await run<Row[]>("readonly", (s) => s.getAll());
    const dead = orphans(rows, [stateRaw, ...readRecovery().map((r) => r.raw)], Date.now());
    if (dead.length) await dropPhotos(dead);
    return dead.length;
  } catch { return 0; }
}

/* ------------------------------ 화면에 그리기 ------------------------------ */
const urls = new Map<string, string>();
const forget = (id: string) => { for (const k of [id + ":thumb", id + ":full"]) { const u = urls.get(k); if (u) { URL.revokeObjectURL(u); urls.delete(k); } } };
const keep = (k: string, blob: Blob) => {
  const u = URL.createObjectURL(blob);
  urls.set(k, u);
  // 큰 그림은 여러 장 쥐고 있지 않는다
  const bigs = [...urls.keys()].filter((x) => x.endsWith(":full"));
  if (bigs.length > 24) { const old = bigs[0]; URL.revokeObjectURL(urls.get(old)!); urls.delete(old); }
  return u;
};
/** undefined: 읽는 중 / null: 이 기기에 없음 */
export function usePhotoUrl(id: string, size: "thumb" | "full"): string | null | undefined {
  const k = `${id}:${size}`;
  const [url, setUrl] = useState<string | null | undefined>(() => urls.get(k));
  useEffect(() => {
    let on = true;
    const load = () => {
      const u = urls.get(k);
      if (u) { setUrl(u); return; }
      void getPhoto(id).then((r) => { if (on) setUrl(r ? urls.get(k) ?? keep(k, r[size]) : null); });
    };
    setUrl(urls.get(k));
    load();
    window.addEventListener("shine-photos", load); // 백업에서 되살린 직후
    return () => { on = false; window.removeEventListener("shine-photos", load); };
  }, [id, k, size]);
  return url;
}
