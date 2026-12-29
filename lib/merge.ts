/* ---------------------------------------------------------------------------
   데이터 합치기 (v20) — 서버가 없는 동안 여러 탭·여러 기기의 기록을 하나로.

   쓰이는 곳
   · 같은 브라우저의 두 탭이 동시에 바꿨을 때 (store) — 늦게 쓴 탭이 앞 탭을 통째로 덮지 않게
   · 팀원이 보내 준 백업 파일 (설정 > 데이터 > 팀 데이터 합치기)

   규칙
   · 이력(단계·납기·메모·변경·처리 기록)은 버리지 않고 양쪽을 모두 남긴다
   · 값(단계·금액·담당)은 프로젝트별로 더 나중에 바뀐 쪽을 쓴다
   · 완전히 지운 프로젝트(deletedIds)는 되살아나지 않는다
   · 테마·글자 크기·역할·'지금 쓰는 사람' 같은 개인 설정은 내 것을 유지한다
   순수 함수 — 같은 입력이면 같은 결과, 두 번 합쳐도 늘어나지 않는다(qa/unit.mjs가 검사).
--------------------------------------------------------------------------- */
import type { Project } from "./data";
import { mergeBills } from "./bill";
import { mergeProofs } from "./proof";
import type { PersistedState, ReportNote } from "./state";
import { NOTE_KEYS, isReal } from "./state";
import { mergePhotos } from "./photo";
import { mergeQuotes, sameNo } from "./quote";

type WithAt = { at: string };

/** 두 이력을 합친다. 시각과 내용이 모두 같은 줄만 같은 기록으로 본다 */
function unionLog<T extends WithAt>(a: T[] | undefined, b: T[] | undefined): T[] | undefined {
  if (!a?.length) return b?.length ? b : a;
  if (!b?.length) return a;
  const key = (x: T) => ("id" in x && x.id && "text" in x ? `#${String(x.id)}` : JSON.stringify(Object.entries(x).sort(([m], [n]) => (m < n ? -1 : 1))));
  const seen = new Set(a.map(key));
  const extra = b.filter((x) => !seen.has(key(x)));
  if (!extra.length) return a;
  return [...a, ...extra].sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0));
}

/** 이 프로젝트가 마지막으로 바뀐 시각. v19 이전 기록에는 updatedAt이 없어 이력에서 찾는다 */
export function lastTouched(p: Project): string {
  let t = p.updatedAt ?? "";
  for (const l of [p.stageLog, p.deadlineLog, p.notes, p.changeLog, p.photos]) for (const x of l ?? []) if (x.at > t) t = x.at;
  if (p.archived && p.archived.at > t) t = p.archived.at;
  for (const q of p.quotes ?? []) if (q.updatedAt > t) t = q.updatedAt;
  for (const b of p.bills ?? []) if (b.at > t) t = b.at;
  for (const x of p.proofs ?? []) if (x.at > t) t = x.at;
  return t;
}

const lastAt = <T extends WithAt>(xs: T[] | undefined, pick: (x: T) => boolean = () => true) => (xs ?? []).reduce((t, x) => (pick(x) && x.at > t ? x.at : t), "");

/** 한 프로젝트를 둘이 고쳤을 때 — 필드마다 '그 필드를 마지막에 고친 쪽'을 쓴다.
    통째로 최신 쪽을 고르면, 내가 단계만 옮긴 사이 실장이 넣은 견적금액이 사라진다. */
export function mergeProject(mine: Project, theirs: Project): Project {
  const [win, lose] = lastTouched(mine) >= lastTouched(theirs) ? [mine, theirs] : [theirs, mine];
  const from = (a: string, b: string) => (a === b ? win : a > b ? mine : theirs);
  const byChange = (field: string) => from(lastAt(mine.changeLog, (c) => c.field === field), lastAt(theirs.changeLog, (c) => c.field === field));
  const out: Project = { ...win };
  out.stage = from(lastAt(mine.stageLog), lastAt(theirs.stageLog)).stage;
  out.deadline = from(lastAt(mine.deadlineLog), lastAt(theirs.deadlineLog)).deadline;
  out.budget = byChange("견적금액").budget;
  out.owner = byChange("담당").owner;
  const risk = byChange("리스크");
  out.risk = out.stage === "완료" ? "낮음" : risk.risk;
  const set = <K extends keyof Project>(k: K, v: Project[K] | undefined) => { if (v !== undefined) out[k] = v; else delete out[k]; };
  set("riskNote", risk.riskNote ?? win.riskNote);
  // 한쪽에만 있는 정보는 살린다 — 나중에 고친 사람이 연락처를 비워 둔 채였다고 지우지 않는다
  set("costs", byChange("원가 합계").costs ?? win.costs ?? lose.costs);
  out.client = byChange("발주처").client;
  out.name = byChange("사업명").name;
  out.category = byChange("분야").category;
  const c = byChange("연락처").contact, other = c === mine.contact ? theirs.contact : mine.contact;
  set("contact", c || other ? { ...other, ...Object.fromEntries(Object.entries(c ?? {}).filter(([, v]) => v)) } : undefined);
  // 증빙 체크 — 문서마다 '켠 시각'과 '끈 시각' 중 나중 것
  const later = (a?: Record<string, string>, b?: Record<string, string>) => { const o = { ...a }; for (const [k, v] of Object.entries(b ?? {})) if (v > (o[k] ?? "")) o[k] = v; return o; };
  const on = later(mine.closeout, theirs.closeout), off = later(mine.closeoutOff, theirs.closeoutOff);
  const kept = Object.fromEntries(Object.entries(on).filter(([k, v]) => v > (off[k] ?? "")));
  set("closeout", mine.closeout || theirs.closeout ? kept : undefined);
  set("closeoutOff", Object.keys(off).length ? off : undefined);
  set("stageLog", unionLog(mine.stageLog, theirs.stageLog));
  set("deadlineLog", unionLog(mine.deadlineLog, theirs.deadlineLog));
  // 한쪽에서 지운 메모는 되살리지 않는다
  const dead = Array.from(new Set([...(mine.deletedNotes ?? []), ...(theirs.deletedNotes ?? [])]));
  set("deletedNotes", dead.length ? dead : undefined);
  // 같은 기록의 '다시 볼 날'을 두 기기가 다르게 정했으면(처리했으면) 나중 것
  const due = new Map((theirs.notes ?? []).map((n) => [n.id, n]));
  const notes = unionLog(mine.notes, theirs.notes)?.filter((n) => !dead.includes(n.id)).map((n) => { const o = due.get(n.id); if (!o || (o.dueAt ?? "") <= (n.dueAt ?? "")) return n; const { due: _d, done: _x, ...rest } = n; void _d; void _x; return { ...rest, dueAt: o.dueAt, ...(o.due ? { due: o.due } : {}), ...(o.done ? { done: true } : {}) }; });
  set("notes", notes?.length || mine.notes || theirs.notes ? notes ?? [] : undefined);
  set("changeLog", unionLog(mine.changeLog, theirs.changeLog));
  const deadQ = Array.from(new Set([...(mine.deletedQuotes ?? []), ...(theirs.deletedQuotes ?? [])]));
  set("deletedQuotes", deadQ.length ? deadQ : undefined);
  set("quotes", mergeQuotes(mine.quotes, theirs.quotes, deadQ));
  const deadB = Array.from(new Set([...(mine.deletedBills ?? []), ...(theirs.deletedBills ?? [])]));
  const bills = mergeBills(mine.bills, theirs.bills, deadB);
  set("deletedBills", bills.dead.length ? bills.dead : undefined);
  set("bills", bills.rows);
  const deadF = Array.from(new Set([...(mine.deletedProofs ?? []), ...(theirs.deletedProofs ?? [])]));
  const proofs = mergeProofs(mine.proofs, theirs.proofs, deadF);
  set("deletedProofs", proofs.dead.length ? proofs.dead : undefined);
  set("proofs", proofs.rows);
  const deadP = Array.from(new Set([...(mine.deletedPhotos ?? []), ...(theirs.deletedPhotos ?? [])]));
  set("deletedPhotos", deadP.length ? deadP : undefined);
  set("photos", mergePhotos(mine.photos, theirs.photos, deadP));
  return out;
}

export interface MergeSummary {
  added: { client: string; name: string }[];
  updated: { client: string; name: string }[];
  /** 발주처+사업명이 같은데 id가 다른 건 — 둘이 따로 등록한 같은 프로젝트일 수 있다 */
  twins: { client: string; name: string }[];
  notes: number;
  logs: number;
  inquiries: number;
  bids: number;
  orders: number;
  /** 두 기기에서 같은 문서번호로 쓴 견적서 */
  sameNo: { no: string; who: string[] }[];
  /** 위에 세지 않은 것 — 입찰 서류 체크 · 팀 목록 · Baseline 등이 달라진다 */
  other: boolean;
  /** 하나라도 바뀌는 게 있는지 */
  any: boolean;
}

/** 키 순서에 흔들리지 않는 비교용 문자열 (updatedAt만 다른 것은 바뀐 것으로 치지 않는다) */
const stable = (v: unknown): string => JSON.stringify(v, (k, x) => (k === "updatedAt" ? undefined : x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

const logCount = (p: Project) => (p.stageLog?.length ?? 0) + (p.deadlineLog?.length ?? 0) + (p.changeLog?.length ?? 0);

/** 보고서의 세 줄 — 칸마다 나중에 고친 쪽. 일부러 지운 것도 고친 것이다. 고친 시각이 같거나 없으면(옛 파일) 내가 비워 둔 칸만 채운다 */
export function mergeNote(a: ReportNote, b: ReportNote): ReportNote {
  const out: ReportNote = { good: "", bad: "", next: "" }, at: NonNullable<ReportNote["at"]> = {};
  for (const k of NOTE_KEYS) {
    const ta = a.at?.[k] ?? "", tb = b.at?.[k] ?? "", theirs = ta === tb ? !a[k].trim() : tb > ta;
    out[k] = (theirs ? b : a)[k];
    if (theirs ? tb : ta) at[k] = theirs ? tb : ta;
  }
  return Object.keys(at).length ? { ...out, at } : out;
}

export function mergeStates(mine: PersistedState, theirs: PersistedState, opts: { sameUser?: boolean } = {}): { state: PersistedState; summary: MergeSummary } {
  const deletedIds = Array.from(new Set([...mine.deletedIds, ...theirs.deletedIds]));
  const gone = new Set(deletedIds);
  const summary: MergeSummary = { added: [], updated: [], twins: [], notes: 0, logs: 0, inquiries: 0, bids: 0, orders: 0, sameNo: [], other: false, any: false };

  const byId = new Map(theirs.projects.map((p) => [p.id, p]));
  const names = new Map(mine.projects.filter((p) => isReal(p) && !p.archived).map((p) => [`${p.client}|${p.name}`, p.id]));
  const projects: Project[] = [];
  for (const p of mine.projects) {
    if (gone.has(p.id)) continue;
    const t = byId.get(p.id);
    if (!t) { projects.push(p); continue; }
    const m = mergeProject(p, t);
    const notes = (m.notes?.length ?? 0) - (p.notes?.length ?? 0);
    const logs = logCount(m) - logCount(p);
    if (stable(m) !== stable(p)) summary.updated.push({ client: m.client, name: m.name });
    summary.notes += notes;
    summary.logs += logs;
    projects.push(m);
  }
  const have = new Set(mine.projects.map((p) => p.id));
  const fresh = theirs.projects.filter((p) => !have.has(p.id) && !gone.has(p.id));
  for (const p of fresh) {
    if (!isReal(p)) continue;
    summary.added.push({ client: p.client, name: p.name });
    summary.notes += p.notes?.length ?? 0;
    if (!p.archived && names.has(`${p.client}|${p.name}`)) summary.twins.push({ client: p.client, name: p.name });
  }

  const inqMine = new Map(mine.inquiries.map((q) => [q.id, q]));
  const inquiries = mine.inquiries.filter((q) => !gone.has(q.id)).map((q) => {
    const t = theirs.inquiries.find((x) => x.id === q.id);
    if (!t) return q;
    const statusLog = unionLog(q.statusLog, t.statusLog);
    const last = statusLog?.[statusLog.length - 1];
    return { ...q, statusLog, axStatus: last ? last.status : q.axStatus };
  });
  const newInq = theirs.inquiries.filter((q) => !inqMine.has(q.id) && !gone.has(q.id));
  summary.inquiries = newInq.length;

  const actionStates = { ...mine.actionStates };
  for (const [id, r] of Object.entries(theirs.actionStates)) if (!actionStates[id] || r.at > actionStates[id].at) actionStates[id] = r;

  const bidStates = { ...mine.bidStates };
  for (const [id, r] of Object.entries(theirs.bidStates)) {
    const m = bidStates[id];
    if (!m) { bidStates[id] = r; summary.bids++; continue; }
    const log = unionLog(m.log, r.log) ?? [];
    if (log.length > m.log.length) summary.bids++;
    const newer = (r.log[r.log.length - 1]?.at ?? "") > (m.log[m.log.length - 1]?.at ?? "") ? r : m;
    bidStates[id] = { ...newer, log };
  }
  const bidChecks = { ...mine.bidChecks };
  for (const [id, m] of Object.entries(theirs.bidChecks)) {
    // 체크에는 시각이 없다 — 한 사람이라도 확인한 서류는 확인된 것으로 본다
    const merged = { ...(bidChecks[id] ?? {}) };
    for (const [k, v] of Object.entries(m)) merged[k] = !!merged[k] || !!v;
    bidChecks[id] = merged;
  }
  const union = <T extends { id: string }>(a: T[], b: T[]) => [...a, ...b.filter((x) => !a.some((y) => y.id === x.id))];
  const alive = <T extends { id: string }>(xs: T[]) => xs.filter((x) => !gone.has(x.id));
  const customBids = alive(union(mine.customBids, theirs.customBids));
  summary.bids += customBids.filter((b) => !mine.customBids.some((m) => m.id === b.id)).length;
  // 같은 발주를 둘이 고쳤으면 나중에 고친 쪽 — 사양을 적은 사람의 내용이 사라지지 않게
  const newer = new Map(theirs.customOrders.map((o) => [o.id, o]));
  const customOrders = alive(union(mine.customOrders.map((o) => { const t = newer.get(o.id); return t && (t.updatedAt ?? "") > (o.updatedAt ?? "") ? t : o; }), theirs.customOrders));
  summary.orders += customOrders.filter((o) => !mine.customOrders.some((m) => m.id === o.id)).length;
  const orderStates = { ...mine.orderStates };
  for (const [id, r] of Object.entries(theirs.orderStates)) {
    const m = orderStates[id];
    if (gone.has(id)) continue;
    if (!m) { orderStates[id] = r; summary.orders++; continue; }
    const log = unionLog(m.log, r.log) ?? [];
    if (log.length > m.log.length) summary.orders++;
    orderStates[id] = { ...(r.at > m.at ? r : m), log };
  }
  // 같은 주를 둘이 점검했으면 나중 것
  const reviews = new Map(mine.weeklyReviews.map((r) => [r.week, r]));
  for (const r of theirs.weeklyReviews) { const m = reviews.get(r.week); if (!m || r.at > m.at) { reviews.set(r.week, r); summary.logs++; } }
  const weeklyReviews = [...reviews.values()].sort((a, b) => a.week.localeCompare(b.week));
  const actionLog = unionLog(mine.actionLog, theirs.actionLog) ?? [];
  summary.logs += actionLog.length - mine.actionLog.length;

  const updatedAt = [mine.updatedAt, theirs.updatedAt].filter((x): x is string => !!x).sort().pop() ?? null;
  const state: PersistedState = {
    ...mine,
    projects: [...fresh, ...projects],
    inquiries: [...newInq, ...inquiries],
    actionStates,
    actionLog,
    baselines: unionLog(mine.baselines, theirs.baselines) ?? [],
    weeklyReviews,
    bidStates,
    bidChecks,
    customBids,
    customOrders,
    orderStates,
    team: Array.from(new Set([...mine.team, ...theirs.team])),
    pilotStartedAt: mine.pilotStartedAt ?? theirs.pilotStartedAt,
    deletedIds,
    reportNote: mergeNote(mine.reportNote, theirs.reportNote),
    readAlerts: opts.sameUser ? Array.from(new Set([...mine.readAlerts, ...theirs.readAlerts])) : mine.readAlerts,
    updatedAt,
  };
  // 항목별 개수로 '바뀌는 게 있나'를 판단하면 세지 않는 항목(서류 체크·팀)이 조용히 버려진다 — 결과끼리 견준다
  const counted = !!(summary.added.length || summary.updated.length || summary.notes || summary.logs || summary.inquiries || summary.bids || summary.orders);
  summary.any = stable(state) !== stable(mine);
  summary.other = summary.any && !counted;
  summary.sameNo = sameNo(state.projects.filter(isReal));
  return { summary, state };
}
