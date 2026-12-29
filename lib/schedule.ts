/* ---------------------------------------------------------------------------
   일정 (v14, v29에서 화면 밖으로 분리) — 흩어진 날짜를 한 달력에. 새로 입력하는 것은 없다.
   프로젝트 납기 · 제작 납기 · 사람이 정한 '다시 볼 날' · 입찰 마감. 달력 화면과 폰 캘린더 파일이 같은 목록을 쓴다.
--------------------------------------------------------------------------- */
import type { Project } from "./data";
import type { ResolvedOrder } from "./production";
import type { ResolvedBid } from "./bids";
import { isDate } from "./date";
import { gist, openDues } from "./note";
import { moneyHref, openProject } from "./todo";

export type EvKind = "설치·납기" | "제작 납기" | "입찰 마감" | "입금 예정" | "다시 볼 일";
export const EV_KINDS: EvKind[] = ["설치·납기", "제작 납기", "입찰 마감", "입금 예정", "다시 볼 일"];
export interface Ev {
  /** 같은 일은 늘 같은 id — 폰 캘린더에 다시 넣어도 두 개가 되지 않는다 */
  id: string;
  date: string; // YYYY-MM-DD
  kind: EvKind;
  title: string;
  sub: string;
  href: string;
  overdue?: boolean;
  owner?: string;
  /** 회사 밖(폰 캘린더·클라우드)으로 나갈 때 쓰는 제목. 메모 글은 넣지 않는다 */
  out: string;
}

export function buildEvents(input: { projects: Project[]; orders: ResolvedOrder[]; bids?: ResolvedBid[]; today: string; /** 받을 돈은 대표만 — 직원 역할이면 빼고 부른다 */ money?: boolean }): Ev[] {
  const { projects, orders, today } = input;
  const out: Ev[] = [];
  projects.forEach((p) => {
    if (isDate(p.deadline) && p.stage !== "완료") out.push({ id: "p-" + p.id, date: p.deadline, kind: "설치·납기", title: p.client, sub: `${p.name} · ${p.stage}`, href: openProject(p.id), overdue: p.deadline < today, owner: p.owner, out: `[납기] ${p.client} ${p.name}` });
    if (input.money) (p.bills ?? []).forEach((b) => { if (b.due && !b.paid) out.push({ id: "m-" + b.id, date: b.due, kind: "입금 예정", title: p.client, sub: `${b.name}${b.issued ? "" : " · 세금계산서 전"}`, href: moneyHref(p.id), overdue: b.due < today, owner: p.owner, out: `[입금 예정] ${p.client} ${b.name}` }); });
    openDues(p).forEach((n) => out.push({ id: "n-" + n.id, date: n.due, kind: "다시 볼 일", title: p.client, sub: gist(n.text, 60), href: openProject(p.id), overdue: n.due < today, owner: n.by ?? p.owner, out: `[다시 보기] ${p.client}` }));
  });
  orders.forEach((o) => {
    if (o.status === "완료" || o.status === "설치대기" || !isDate(o.due)) return;
    const p = projects.find((x) => x.id === o.projectId), client = p?.client ?? "-";
    out.push({ id: "o-" + o.id, date: o.due, kind: "제작 납기", title: `${client} · ${o.partner}`, sub: o.item, href: "/ax/production", overdue: o.due < today, owner: p?.owner, out: `[제작] ${o.partner} · ${o.item}` });
  });
  input.bids?.forEach((b) => { if (!b.record?.result && isDate(b.deadline)) out.push({ id: "b-" + b.id, date: b.deadline, kind: "입찰 마감", title: b.institution, sub: b.project, href: "/ax/bids", overdue: b.deadline < today, out: `[입찰 마감] ${b.institution} ${b.project}` }); });
  return out.sort((a, b) => a.date.localeCompare(b.date) || EV_KINDS.indexOf(a.kind) - EV_KINDS.indexOf(b.kind));
}

/* ------------------------------ 폰 캘린더 파일 ------------------------------ */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
/** 한 줄은 75바이트까지 — 한글은 3바이트라 글자 단위로 센다 */
function fold(line: string): string {
  const enc = new TextEncoder(); let out = "", n = 0;
  for (const c of line) { const w = enc.encode(c).length; if (n + w > 74) { out += "\r\n "; n = 1; } out += c; n += w; }
  return out;
}
/** 전날 오전 9시(납기·마감) / 당일 오전 9시(다시 볼 일)에 폰이 알린다. 앱에는 서버가 없어 알림을 보낼 수 없지만, 캘린더는 할 수 있다 */
export function toIcs(events: Ev[], now: Date = new Date(), alarm = true): string {
  const d = (iso: string) => iso.replace(/-/g, ""), next = (iso: string) => { const x = new Date(iso + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const seq = Math.floor((now.getTime() - Date.UTC(2026, 0, 1)) / 60000); // 다시 넣으면 새 날짜로 바뀌게
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SHINE DESIGN//AX//KO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:샤인디자인 일정"];
  for (const e of events) {
    L.push("BEGIN:VEVENT", `UID:${e.id}@shine-ax`, `DTSTAMP:${stamp}`, `SEQUENCE:${Math.max(0, seq)}`, `DTSTART;VALUE=DATE:${d(e.date)}`, `DTEND;VALUE=DATE:${d(next(e.date))}`, `SUMMARY:${esc(e.out)}`, "TRANSP:TRANSPARENT");
    if (alarm) L.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.out)}`, `TRIGGER:${e.kind === "다시 볼 일" ? "PT9H" : "-PT15H"}`, "END:VALARM");
    L.push("END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}
