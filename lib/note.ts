/* ---------------------------------------------------------------------------
   다시 볼 날 (v29) — "다음 주 화요일에 다시 전화"를 적어만 두면 아무도 그날 떠올리지 못한다.
   기록에 날짜를 붙이면 그날 '오늘 할 일'과 일정에 뜬다. 규칙이 찾은 할 일이 아니라 사람이 스스로 한 약속이다. 순수 함수.
--------------------------------------------------------------------------- */
import type { Project, ProjectNote } from "./data";
import { addDays, isDate, localDate, mondayOf, shortDate } from "./date";

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
/** 9.22(화) */
export const dateLabel = (iso: string) => (isDate(iso) ? `${shortDate(iso)}(${DOW[new Date(iso + "T00:00:00").getDay()]})` : iso);

export const openDues = (p: Pick<Project, "notes">): (ProjectNote & { due: string })[] =>
  (p.notes ?? []).filter((n): n is ProjectNote & { due: string } => !!n.due && !n.done).sort((a, b) => (a.due < b.due ? -1 : 1));
/** 앞으로(오늘 포함) 하기로 한 날 — 있으면 멈춘 프로젝트가 아니다 */
export const nextDue = (p: Pick<Project, "notes">, today: string): string | null => openDues(p).find((n) => n.due >= today)?.due ?? null;

/** 목록에 보일 한 줄 — 첫 줄만, 길면 줄인다 */
export const gist = (text: string, max = 34) => { const s = text.trim().split("\n")[0].replace(/\s+/g, " "); return s.length > max ? s.slice(0, max - 1) + "…" : s; };

/** 글 속의 날짜 — "다음 주 화요일", "3일 뒤", "9월 22일". 앞으로의 날만, 못 읽으면 null.
    저절로 정하지 않고 '이 날로 할까요?'라고 권하는 데만 쓴다 */
export function parseWhen(text: string, today: string = localDate()): string | null {
  const t = text.replace(/\s+/g, "");
  const mon = mondayOf(today);
  const dow = (c: string) => (DOW.indexOf(c) + 6) % 7; // 월=0
  const hits: { i: number; d: string }[] = [];
  const add = (re: RegExp, f: (m: RegExpMatchArray) => string | null) => { for (const m of t.matchAll(re)) { const d = f(m); if (d && isDate(d) && d > today) hits.push({ i: m.index!, d }); } };
  add(/(다다음|다음|이번)주(?:([월화수목금토일])요일)?/g, (m) => {
    const w = m[1] === "다다음" ? 14 : m[1] === "다음" ? 7 : 0;
    return m[2] ? addDays(mon, w + dow(m[2])) : w ? addDays(mon, w) : null;
  });
  // 앞에 '다음 주'가 붙지 않은 요일은 돌아오는 그 요일
  add(/(다다음주|다음주|이번주|지난주)?([월화수목금토일])요일/g, (m) => { if (m[1]) return null; const d = addDays(mon, dow(m[2])); return d > today ? d : addDays(d, 7); });
  add(/(\d{1,2})일(?:뒤|후)/g, (m) => addDays(today, Number(m[1])));
  add(/([1-8])주(?:일)?(?:뒤|후)/g, (m) => addDays(today, Number(m[1]) * 7));
  add(/(?:한달|1개월)(?:뒤|후)/g, () => addDays(today, 30));
  add(/일주일(?:뒤|후)/g, () => addDays(today, 7));
  add(/내일/g, () => addDays(today, 1));
  add(/모레/g, () => addDays(today, 2));
  add(/(^|[^\d./])(\d{1,2})(?:월(\d{1,2})일|\/(\d{1,2})(?![\dA-Za-z/%]))/g, (m) => {
    const mm = Number(m[2]), dd = Number(m[3] ?? m[4]);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    const y = Number(today.slice(0, 4)), at = (yy: number) => `${yy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
    const real = (v: string) => (localDate(new Date(v + "T00:00:00")) === v ? v : null);
    // 12월에 적은 '1월 5일'은 내년이다. 지난달 날짜는 지난 일을 적은 것이다
    return at(y) > today ? real(at(y)) : m[3] && Number(today.slice(5, 7)) - mm >= 6 ? real(at(y + 1)) : null; // 1/2은 날짜보다 축척일 때가 많다
  });
  return hits.sort((a, b) => a.i - b.i)[0]?.d ?? null;
}
