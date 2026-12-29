/* ---------------------------------------------------------------------------
   주간 점검 (v21) — 월요일 5분 회의를 위한 계산.
   새로 묻는 것은 '결정한 것' 한 칸뿐이고, 나머지는 이미 남은 기록에서 센다.
   PILOT 조건은 "4주 연속 사용"이다. 날짜가 지났는지가 아니라 그 주에 기록이 있었는지를 본다.
   순수 함수 — 지난 주의 '지금 상태'는 알 수 없으므로 계산하지 않고, 점검할 때 저장한 값만 보여준다.
--------------------------------------------------------------------------- */
import type { Project } from "./data";
import type { Inquiry, WeeklyReview } from "./state";
import type { Activity } from "./activity";
import type { ResolvedOrder } from "./production";
import { addDays, dayOf, dday, isDate, mondayOf, shortDate } from "./date";
import { quietDays, STALE_DAYS } from "./todo";
import { REPLY_DAYS, waitingReply } from "./quote";
import { nextDue } from "./note";
import { PROOF_DAYS, proofWait } from "./proof";
import { lastTouched } from "./merge";

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
export const weekLabel = (monday: string) => `${shortDate(monday)}(월) ~ ${shortDate(addDays(monday, 6))}(일)`;
const withDow = (iso: string) => `${shortDate(iso)}(${DOW[new Date(iso + "T00:00:00").getDay()]})`;

export interface WeekStats {
  created: number;
  moved: number;
  done: number;
  back: number;
  deadlines: number;
  notes: number;
  /** 보낸 견적서 (v23) */
  quotes: number;
  /** 처리한 할 일 — 같은 일을 확인·실행중·완료로 세 번 눌러도 한 건 */
  handled: number;
  /** 기록이 하나라도 있는 날 수 */
  days: number;
  people: { name: string; count: number }[];
  total: number;
}

export function weekStats(all: Activity[], monday: string): WeekStats {
  const end = addDays(monday, 6);
  const xs = all.filter((a) => { const d = dayOf(a.at); return d >= monday && d <= end; });
  const n = (k: Activity["kind"]) => xs.filter((a) => a.kind === k).length;
  const people = new Map<string, number>();
  xs.forEach((a) => { if (a.by) people.set(a.by, (people.get(a.by) ?? 0) + 1); });
  return {
    created: n("create"),
    moved: n("stage"),
    done: n("done"),
    back: n("back"),
    deadlines: n("deadline"),
    notes: n("note"),
    quotes: n("quote"),
    handled: new Set(xs.filter((a) => a.kind === "action").map((a) => a.taskId ?? a.title)).size,
    // 고객이 넣은 문의는 우리가 '쓴' 날이 아니다
    days: new Set(xs.filter((a) => !a.external).map((a) => dayOf(a.at))).size,
    people: [...people.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    total: xs.length,
  };
}

/** PILOT 시작 뒤 기록이 있는 주의 수 — '4주 연속 사용'의 근거. 시작한 시각부터 센다: 그날 아침 시연은 사용이 아니다 */
export function activeWeeks(all: Activity[], since: string | null): number {
  if (!since) return 0;
  const weeks = new Set<string>();
  all.forEach((a) => { const d = dayOf(a.at); if (d && a.at >= since && !a.external && a.kind !== "baseline") weeks.add(mondayOf(d)); });
  return weeks.size;
}

export interface AgendaItem {
  id: string;
  client: string;
  name: string;
  /** 왜 얘기해야 하는지 — 급한 순서로 여러 개일 수 있다 */
  reasons: string[];
  /** 회사 밖(카톡)으로 나가도 되는 이유 — 리스크 메모에는 연락처·금액이 섞일 수 있어 뺀다 */
  share: string[];
  owner: string;
  stage: string;
  weight: number;
}
/** 회의에서 볼 프로젝트 — 납기 지남 > 리스크 > 이번 주·다음 주 납기인데 아직 앞 단계 > 멈춤 > 담당 없음 */
export function agenda(projects: Project[], team: string[], today: string, outside?: Map<string, string>): AgendaItem[] {
  return projects
    .filter((p) => p.stage !== "완료")
    .map((p) => {
      const reasons: string[] = [];
      const share: string[] = [];
      const say = (text: string, pub = text) => { reasons.push(text); share.push(pub); };
      let weight = 0;
      const d = dday(p.deadline, today);
      if (d && d.days < 0) { say(`납기 ${-d.days}일 지남`); weight += 100 - d.days; }
      if (p.risk === "높음") { say(p.riskNote ? `리스크: ${p.riskNote}` : "리스크 높음", "리스크 높음"); weight += 80; }
      if (d && d.days >= 0 && d.days <= 7 && !["설치", "제작"].includes(p.stage)) { say(`납기 ${d.label}인데 아직 '${p.stage}'`); weight += 60 - d.days; }
      const wait = waitingReply(p, today, [lastTouched(p), outside?.get(p.id) ?? ""].sort().pop());
      if (wait && (wait.expired || (wait.quiet >= REPLY_DAYS && !nextDue(p, today)))) { say(wait.expired ? "견적 유효기간 지남" : `견적 보내고 ${wait.quiet}일째 답 없음`); weight += 50; }
      const pw = proofWait(p, today), proofLate = !!pw && pw.days >= PROOF_DAYS && !nextDue(p, today);
      if (proofLate) { say(pw!.turn === "고객" ? `${pw!.proof.rev}차 시안 보내고 ${pw!.days}일째 답 없음` : `시안 수정 요청 받고 ${pw!.days}일째`); weight += 55; }
      const q = quietDays(p, today, outside);
      if (q !== null && q >= STALE_DAYS && !wait && !proofLate) { say(`${q}일째 기록 없음`); weight += 20 + Math.min(q, 30); }
      if (p.owner === "미배정" || !team.includes(p.owner)) { say("담당자 없음"); weight += 15; }
      return { id: p.id, client: p.client, name: p.name, reasons, share, owner: p.owner, stage: p.stage, weight };
    })
    .filter((x) => x.reasons.length > 0)
    .sort((a, b) => b.weight - a.weight);
}

export interface Upcoming { date: string; title: string; sub: string; projectId: string; kind: "납기" | "제작" }
/** 앞으로 7일 — 프로젝트 납기와 제작 납기 */
export function upcoming(projects: Project[], orders: ResolvedOrder[], today: string): Upcoming[] {
  const end = addDays(today, 7);
  const inRange = (d: string) => isDate(d) && d >= today && d <= end;
  const out: Upcoming[] = projects.filter((p) => p.stage !== "완료" && inRange(p.deadline)).map((p) => ({ date: p.deadline, title: p.client, sub: `${p.name} · ${p.stage}`, projectId: p.id, kind: "납기" as const }));
  orders
    .filter((o) => o.status !== "완료" && o.status !== "설치대기" && inRange(o.due))
    .forEach((o) => out.push({ date: o.due, title: `${projects.find((p) => p.id === o.projectId)?.client ?? "-"} · ${o.partner}`, sub: `${o.item} · ${o.status}`, projectId: o.projectId, kind: "제작" }));
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface OwnerLoad { name: string; active: number; late: number; quiet: number; soon: number }
export function ownerLoad(projects: Project[], team: string[], today: string, outside?: Map<string, string>): OwnerLoad[] {
  const act = projects.filter((p) => p.stage !== "완료");
  const names = [...team, ...(act.some((p) => !team.includes(p.owner)) ? ["배정 필요"] : [])];
  return names.map((name) => {
    const mine = act.filter((p) => (name === "배정 필요" ? !team.includes(p.owner) : p.owner === name));
    const d = (p: Project) => dday(p.deadline, today)?.days;
    return {
      name,
      active: mine.length,
      late: mine.filter((p) => (d(p) ?? 1) < 0).length,
      quiet: mine.filter((p) => (quietDays(p, today, outside) ?? 0) >= STALE_DAYS).length,
      soon: mine.filter((p) => { const n = d(p); return n !== undefined && n >= 0 && n <= 7; }).length,
    };
  });
}

/** 할 일 확인률 — 이번 주에 손댄 할 일 ÷ (손댄 것 + 아직 아무도 안 본 것). 할 일이 없으면 null */
export function handledRate(handledIds: Set<string>, openIds: string[]): number | null {
  const untouched = openIds.filter((id) => !handledIds.has(id)).length;
  const total = handledIds.size + untouched;
  return total ? Math.round((handledIds.size / total) * 100) : null;
}

/** 문의가 들어와 처음 응대하기까지 걸린 시간(시간). 그 주에 접수된 문의만 */
export function replyHours(inquiries: Inquiry[], monday: string): { avg: number | null; waiting: number } {
  const end = addDays(monday, 6);
  const mine = inquiries.filter((q) => { const at = q.statusLog?.[0]?.at ?? q.createdAt; const d = dayOf(at); return d >= monday && d <= end; });
  const hours = mine
    .map((q) => { const a = q.statusLog?.[0]?.at; const b = q.statusLog?.find((l) => l.status !== "접수")?.at; return a && b ? (Date.parse(b) - Date.parse(a)) / 3600000 : null; })
    .filter((h): h is number => h !== null && h >= 0);
  return { avg: hours.length ? hours.reduce((x, y) => x + y, 0) / hours.length : null, waiting: mine.length - hours.length };
}

/** 카톡에 그대로 붙이는 글. 금액·연락처·메모는 넣지 않는다 (a.share만 쓴다) */
export function weeklyText(input: { monday: string; stats: WeekStats; agenda: AgendaItem[]; upcoming: Upcoming[]; decision: string; company?: string }): string {
  const { stats: s } = input;
  const L = [`[${input.company ?? "샤인디자인"} 주간 점검] ${weekLabel(input.monday)}`];
  const move = [s.created && `새 프로젝트 ${s.created}`, s.moved && `단계 이동 ${s.moved}`, s.quotes && `견적 제출 ${s.quotes}`, s.done && `완료 ${s.done}`, s.deadlines && `납기 변경 ${s.deadlines}`].filter(Boolean);
  L.push(move.length ? move.join(" · ") : "이번 주 움직인 프로젝트 없음");
  if (input.agenda.length) {
    L.push("", "■ 먼저 볼 것");
    input.agenda.slice(0, 7).forEach((a) => L.push(`- ${a.client} (${a.stage}, ${a.owner}): ${a.share.join(" / ")}`));
    if (input.agenda.length > 7) L.push(`  외 ${input.agenda.length - 7}건`);
  }
  if (input.upcoming.length) {
    L.push("", "■ 앞으로 7일");
    input.upcoming.slice(0, 10).forEach((u) => L.push(`- ${withDow(u.date)} ${u.kind === "제작" ? "제작 " : ""}${u.title}`));
    if (input.upcoming.length > 10) L.push(`  외 ${input.upcoming.length - 10}건`);
  }
  if (input.decision.trim()) L.push("", "■ 결정한 것", ...input.decision.trim().split("\n").map((l) => (/^[-·•]/.test(l.trim()) ? l.trim() : `- ${l.trim()}`)).filter((l) => l !== "- "));
  return L.join("\n");
}

/** 점검해야 할 주 — 금요일부터는 이번 주, 그 전에는 지난주가 비어 있으면 지난주. 없으면 null */
export function dueReview(reviews: WeeklyReview[], pilotStartedAt: string | null, today: string): { week: string; last: boolean } | null {
  if (!pilotStartedAt) return null;
  const has = (w: string) => reviews.some((r) => r.week === w);
  const cur = mondayOf(today);
  const prev = addDays(cur, -7);
  if (mondayOf(dayOf(pilotStartedAt)) <= prev && !has(prev)) return { week: prev, last: true };
  const dow = new Date(today + "T00:00:00").getDay();
  if ((dow === 5 || dow === 6 || dow === 0) && !has(cur)) return { week: cur, last: false };
  return null;
}
