import type { Quote } from "@/lib/data";
import { quoteStatus } from "@/lib/quote";

export function StatusChip({ q, today }: { q: Quote; today: string }) {
  const s = quoteStatus(q, today);
  const tone = s === "작성 중" ? "system" : s === "보냄" ? "evidence" : "risk";
  return <span className="whitespace-nowrap rounded-md px-2 py-0.5 text-[0.6875rem] font-bold" style={{ color: `var(--ink-${tone})`, background: `color-mix(in srgb, var(--ic-${tone}) 12%, transparent)` }}>{q.rev}차 {s === "작성 중" ? "쓰는 중" : s}</span>;
}
