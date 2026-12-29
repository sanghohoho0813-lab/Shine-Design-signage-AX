import { ink } from "./stage";

/** 숫자 타일 (v25에서 세 화면의 같은 부품을 하나로) — 폰에서는 낮게. 설명이 두 줄로 늘어나 네 칸이 한 화면을 다 차지하던 것을 막는다 */
export function Stat({ label, value, sub, bar, accent }: { label: string; value: string; sub?: string; bar: string; accent?: boolean }) {
  return (
    <div className="stat-tile relative min-w-0 overflow-hidden rounded-xl border border-line bg-surface py-2.5 pl-4 pr-3 shadow-sm sm:p-4 sm:pl-5">
      <span className="absolute inset-y-0 left-0 w-1 sm:w-1.5" style={{ background: bar }} aria-hidden />
      <p className="truncate text-xs text-muted" title={label}>{label}</p>
      <p className={`stat-value mt-0.5 break-words text-lg font-black leading-tight tabular-nums sm:mt-1 sm:text-xl ${accent ? "" : "text-ink"}`} style={accent ? { color: ink(bar) } : undefined}>{value}</p>
      {sub && <p className="mt-0.5 truncate text-[0.6875rem] text-muted sm:whitespace-normal" title={sub}>{sub}</p>}
    </div>
  );
}
