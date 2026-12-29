"use client";

/* ---------------------------------------------------------------------------
   오프라인 준비 (v27) — public/sw.js를 등록하고, AX 화면을 기기에 담는다.
   실데이터로 쓰거나 홈 화면에 설치한 기기에서만 저절로 한다(하루 한 번). 시연만 보는 사람에게는 받지 않는다.
--------------------------------------------------------------------------- */
import { useEffect, useState } from "react";

const KEY = "shine-offline-v1";
export const OFFLINE_ROUTES = ["/ax", "/ax/briefing", "/ax/weekly", "/ax/pipeline", "/ax/quotes", "/ax/quotes/sheet", "/ax/schedule", "/ax/production", "/ax/production/sheet", "/ax/clients", "/ax/bids", "/ax/evidence", "/ax/evidence/photos", "/ax/evidence/report", "/ax/why-ax", "/ax/settings"];

export interface OfflineState { ready: string | null; build: string }
/** 지금 열린 화면이 쓰는 스크립트 이름 — 새 버전이 나오면 달라진다 */
const buildOf = () => [...document.querySelectorAll<HTMLScriptElement>('script[src*="/_next/static/chunks/main-app"]')].map((s) => new URL(s.src).pathname)[0] ?? "";
export function readOffline(): OfflineState {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); return v && typeof v.ready === "string" ? v : { ready: null, build: "" }; } catch { return { ready: null, build: "" }; }
}
export const canOffline = () => typeof navigator !== "undefined" && "serviceWorker" in navigator && window.isSecureContext;

/** 화면을 담는다. 끝나면 true. 신호가 없거나 막혀 있으면 false */
export async function prepareOffline(): Promise<boolean> {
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
      try { localStorage.setItem(KEY, JSON.stringify({ ready: new Date().toISOString(), build: buildOf() } satisfies OfflineState)); } catch {}
      window.dispatchEvent(new Event("shine-offline"));
    }
    return done;
  } catch { return false; }
}

/** 하루에 한 번, 또는 새 버전이 나왔을 때 */
export function shouldPrepare(now: number = Date.now()): boolean {
  const s = readOffline();
  return !s.ready || now - Date.parse(s.ready) > 86400000 || (!!buildOf() && s.build !== buildOf());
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
