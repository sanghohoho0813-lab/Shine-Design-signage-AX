"use client";

import { useState } from "react";

/** 품목 칩 (v31) — 폰에서는 먼저 10개만. 넓은 화면에서는 모두 보인다 */
const FIRST = 10;
export function CatalogItems({ name, items }: { name: string; items: readonly string[] }) {
  const [all, setAll] = useState(false);
  const fold = items.length > FIRST + 2;
  return (
    <>
      <ul className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-4">
        {items.map((it, i) => (
          <li key={it} className={`rounded-full border border-line bg-surface px-2.5 py-1 text-[0.75rem] font-medium text-ink-2 ${fold && !all && i >= FIRST ? "max-sm:hidden" : ""}`}>{it}</li>
        ))}
      </ul>
      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="t-meta">{items.length}개 품목</p>
        {fold && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} aria-label={`${name} 품목 ${all ? "접기" : "모두 보기"}`} className="tap tap-pad text-xs font-semibold text-ink-2 underline underline-offset-2 sm:hidden">{all ? "접기" : `나머지 ${items.length - FIRST}개 보기`}</button>}
      </div>
    </>
  );
}
