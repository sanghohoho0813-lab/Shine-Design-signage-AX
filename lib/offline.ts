"use client";

/* ---------------------------------------------------------------------------
   오프라인 준비 (v27) — public/sw.js를 등록하고, AX 화면을 기기에 담는다.
   실데이터로 쓰거나 홈 화면에 설치한 기기에서만 저절로 한다(하루 한 번). 시연만 보는 사람에게는 받지 않는다.
--------------------------------------------------------------------------- */
import { useEffect, useState } from "react";

const KEY = "shine-offline-v1";
export const OFFLINE_ROUTES = ["/ax", "/ax/briefing", "/ax/weekly", "/ax/pipeline", "/ax/quotes", "/ax/quotes/sheet", "/ax/money", "/ax/schedule", "/ax/production", "/ax/production/sheet", "/ax/clients", "/ax/bids", "/ax/evidence", "/ax/evidence/photos", "/ax/evidence/report", "/ax/why-ax", "/ax/settings"];

export interface OfflineState { ready: string | null; build: string }
/** 빌드할 때 박아 넣는 번호(next.config) — 화면 하나만 바뀌어도 달라진다 */
const BUILD = process.env.NEXT_PUBLIC_BUILD ?? "";
export function readOffline(): OfflineState {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); return v && typeof v.ready === "string" ? v : { ready: null, build: "" }; } catch { return { ready: null, build: "" }; }
}
// 개발 서버에서는 켜지 않는다 — 스크립트 이름에 해시가 없어서 고친 화면 대신 옛 화면이 나온다
export const canOffline = () => process.env.NODE_ENV === "production" && typeof navigator !== "undefined" && "serviceWorker" in navigator && window.isSecureContext;

let running: Promise<boolean> | null = null;
/** 화면을 담는다. 끝나면 true. 신호가 없거나 막혀 있으면 false. 이미 담는 중이면 그것을 기다린다 */
export const prepareOffline = (): Promise<boolean> => (running ??= prepare().finally(() => { running = null; }));
async function prepare(): Promise<boolean> {
  if (!canOffline() || !navigator.onLine) return false;
  try {
    await navigator.serviceWorker.register("/sw.js");
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, no) => setTimeout(() => no(new Error("timeout")), 15000))]);
    const sw = reg.active;
    if (!sw) return false;
    const done = await new Promise<boolean>((ok) => {
      const t = setTimeout(() => { navigator.serviceWorker.removeEventListener("message", on); ok(false); }, 90000);
      const on = (e: MessageEvent) => { if (e.data?.type !== "warmed") return; clearTimeout(t); navigator.serviceWorker.removeEventListener("message", on); ok(e.data.ok === true); };
      navigator.serviceWorker.addEventListener("message", on);
      sw.postMessage({ type: "warm", routes: OFFLINE_ROUTES });
    });
    if (done) {
      try { localStorage.setItem(KEY, JSON.stringify({ ready: new Date().toISOString(), build: BUILD } satisfies OfflineState)); } catch {}
      window.dispatchEvent(new Event("shine-offline"));
    }
    return done;
  } catch { return false; }
}

/** 하루에 한 번, 또는 새 버전이 나왔을 때 */
export function shouldPrepare(now: number = Date.now()): boolean {
  const s = readOffline();
  return !s.ready || now - Date.parse(s.ready) > 86400000 || s.build !== BUILD;
}
export const isInstalled = () => { try { return window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true; } catch { return false; } };

export function useOnline(): boolean {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const f = () => setOn(navigator.onLine);
    f();
    window.addEventListener("online", f); window.addEventListener("offline", f);
    return () => { window.removeEventListener("online", f); window.removeEventListener("offline", f); };
  }, []);
  return on;
}
