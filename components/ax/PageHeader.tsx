"use client";

import React, { useEffect, useState } from "react";
import { Provenance } from "./Provenance";

/** AX 모듈 공통 헤더 — 이 화면이 무엇을 위한 곳인지 한 줄로 알려주고, 데이터 출처를 함께 보여준다.
    폰에서는 설명을 처음 한 번만 펼친다. 매일 여는 화면에서 같은 세 줄이 첫 화면을 차지하면 정작 볼 것이 밀려난다 (v25) */
export function PageHeader({
  title,
  purpose,
  stat,
  provenance = true,
  children,
}: {
  title: string;
  purpose: string;
  stat?: string;
  /** Data Freshness 칩 — 기본 표시 */
  provenance?: boolean;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      const k = "shine-ui-read", seen = JSON.parse(localStorage.getItem(k) ?? "[]") as string[];
      if (Array.isArray(seen) && seen.includes(title)) return;
      localStorage.setItem(k, JSON.stringify([...(Array.isArray(seen) ? seen : []), title].slice(-40)));
      setOpen(true);
    } catch {}
  }, [title]);
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2.5 sm:gap-y-3">
      <div className="min-w-0 max-sm:w-full">
        <div className="flex flex-wrap items-center gap-1">
          <h2 className="text-lg font-black text-ink">{title}</h2>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${title} 설명`} className="tap flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm text-muted hover:bg-soft sm:hidden">
            <span className="flex h-[1.15rem] w-[1.15rem] items-center justify-center rounded-full border border-current text-[0.625rem] font-bold" aria-hidden>{open ? "−" : "?"}</span>
          </button>
          {provenance && <span className="ml-auto min-w-0 max-w-full sm:hidden"><Provenance /></span>}
        </div>
        <p className={`mt-1 max-w-2xl t-meta ${open ? "" : "hidden sm:block"}`}>{purpose}</p>
      </div>
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
        {provenance && <span className="hidden sm:contents"><Provenance /></span>}
        {stat && <span className="rounded-full bg-soft px-3 py-1 text-xs font-semibold text-ink-2">{stat}</span>}
        {children}
      </div>
    </div>
  );
}
