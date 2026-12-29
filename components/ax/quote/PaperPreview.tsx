"use client";

import { useState } from "react";

/** 종이 미리보기 — 폰에서는 A4 한 장이 통째로 보이고, '크게'를 누르면 그 틀 안에서만 넓어진다. 견적서·발주서가 함께 쓴다 */
export function PaperPreview({ children, label = "견적서 미리보기" }: { children: React.ReactNode; label?: string }) {
  const [zoom, setZoom] = useState(false);
  return (
    <div>
      <div className="mb-2 flex items-center justify-between xl:hidden">
        <p className="text-xs text-muted">A4 한 장이 이렇게 나갑니다</p>
        <button type="button" onClick={() => setZoom(!zoom)} aria-pressed={zoom} className="tap btn btn-ghost btn-sm">{zoom ? "⤡ 한눈에" : "⤢ 크게"}</button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-line shadow-sm scrollbar-thin" tabIndex={0} role="region" aria-label={label}>
        <div className={`paper-fit ${zoom ? "w-[56rem] xl:w-full" : "w-full"}`}>{children}</div>
      </div>
    </div>
  );
}
