"use client";

import React from "react";
import { useApp, fmtTime } from "@/lib/store";

/* ---------------------------------------------------------------------------
   Data Freshness / Provenance (v3.0 inherited §24, §25)
   "이 숫자가 어디서 왔는가"를 모든 AX 화면에서 보여준다.
   지금은 Demo Data + 브라우저 저장. Supabase를 붙이면 이 한 줄만 바뀐다.
--------------------------------------------------------------------------- */

export function Provenance({ dark = false }: { dark?: boolean }) {
  const { updatedAt, hydrated, deliveryStage, dataMode } = useApp();
  const t = fmtTime(updatedAt);
  // v19 — DEMO 단계라도 '실데이터만' 모드면 시드가 안 보이므로 Demo Data라고 쓰지 않는다
  const realOnly = dataMode === "real";
  const src = deliveryStage === "DEMO" ? (realOnly ? "실데이터" : "Demo Data") : deliveryStage === "PILOT" ? "Pilot Data" : "Live Data";
  const dot = deliveryStage === "DEMO" && !realOnly ? "var(--ic-sales)" : deliveryStage === "PRODUCTION" ? "var(--ic-evidence)" : "var(--ic-overview)";
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.625rem] font-semibold leading-tight ${
        dark ? "bg-white/10 text-nav-label" : "bg-soft text-muted"
      }`}
      title="데이터 출처와 마지막 갱신 시각"
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: dot }} aria-hidden />
      <span className="hidden sm:inline">{src} · 브라우저 저장</span>
      <span className="sm:hidden">{src.split(" ")[0]}</span>
      {hydrated && t ? <span className="whitespace-nowrap"> · 변경 {t}</span> : <span className="whitespace-nowrap"> · {realOnly ? "입력 전" : "시드 상태"}</span>}
    </span>
  );
}
