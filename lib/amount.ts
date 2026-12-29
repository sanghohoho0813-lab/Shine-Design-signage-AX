/** 금액 입력 해석 — 45,000,000 · 4500만 · 4,500만원 · 1.2억 · 1억 2천만 · 3억5000만 · ₩38,000,000 · '-'(빈칸)
    CSV와 입력 폼이 같은 규칙을 쓴다. 숫자만 골라내면 '1.2억'이 12원이 된다(v20에서 고친 버그).
    못 읽으면 NaN — 조용히 0이나 엉뚱한 수로 바꾸지 않는다. */
export function parseAmount(v: string): number {
  const t = v.replace(/[,\s원₩]/g, "");
  if (!t || t === "-") return 0;
  if (/^\d+(\.\d+)?$/.test(t)) return Math.round(Number(t));
  const m = /^(?:(\d+(?:\.\d+)?)억)?(?:(\d+(?:\.\d+)?)(천만|백만|만))?$/.exec(t);
  if (!m || (!m[1] && !m[2])) return NaN;
  const unit = m[3] === "천만" ? 1e7 : m[3] === "백만" ? 1e6 : 1e4;
  return Math.round((m[1] ? Number(m[1]) * 1e8 : 0) + (m[2] ? Number(m[2]) * unit : 0));
}
/** 만·억 단위를 섞어 적었을 때만 '= 45,000,000원'을 보여준다 */
export function amountHint(v: string): { text: string; bad: boolean } | null {
  if (!v.trim()) return null;
  const n = parseAmount(v);
  if (Number.isNaN(n)) return { text: "금액을 읽지 못했습니다 — 예: 45,000,000 또는 4,500만", bad: true };
  return /[만억]/.test(v) ? { text: `= ${n.toLocaleString("ko-KR")}원`, bad: false } : null;
}
