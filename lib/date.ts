/* ---------------------------------------------------------------------------
   날짜 도우미 (v20) — 화면에 찍히는 날짜는 전부 '이 기기의 오늘'이다.
   toISOString().slice(0,10)은 UTC라 한국에서 오전 9시 전에 쓰면 어제가 된다.
   아침에 발주를 넣으면 발주일이 하루 밀리던 버그를 이 파일로 한 번에 막는다.
--------------------------------------------------------------------------- */
const p2 = (n: number) => String(n).padStart(2, "0");

/** 이 기기 시간대의 YYYY-MM-DD */
export function localDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
/** ISO 시각 → 이 기기 시간대의 날짜. 날짜만 있는 값은 그대로 */
export function dayOf(at: string): string {
  if (isDate(at)) return at;
  const d = new Date(at);
  return Number.isNaN(d.getTime()) ? "" : localDate(d);
}
export const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return localDate(d);
}
/** b - a (일). 둘 다 YYYY-MM-DD. 서머타임이 있어도 정수가 되도록 반올림 */
export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / 86400000);
}
/** 그 주의 월요일 — 주간 점검은 월~일로 끊는다 */
export function mondayOf(iso: string): string {
  const dow = new Date(iso + "T00:00:00").getDay();
  return addDays(iso, dow === 0 ? -6 : 1 - dow);
}
/** 납기까지 남은 날 표시. 날짜가 아니면 null */
export function dday(deadline: string, today: string = localDate()): { label: string; days: number; urgent: boolean } | null {
  if (!isDate(deadline)) return null;
  const n = daysBetween(today, deadline);
  return { label: n < 0 ? `D+${-n}` : n === 0 ? "D-Day" : `D-${n}`, days: n, urgent: n <= 7 };
}
/** 9.14 처럼 짧게 */
export function shortDate(iso: string): string {
  if (!isDate(iso)) return iso;
  return `${Number(iso.slice(5, 7))}.${Number(iso.slice(8, 10))}`;
}
