/* ---------------------------------------------------------------------------
   활동 기록 (v20) — 흩어져 있던 이력(단계·납기·메모·금액·발주·입찰·문의·처리)을
   한 줄기 시간순으로 모은다. 프로젝트 타임라인 · Evidence Log · 주간 점검이 같은 원천을 쓴다.
   새로 저장하는 것은 없다. 이미 남은 기록을 읽기만 한다.
--------------------------------------------------------------------------- */
import type { Project } from "./data";
import type { ActionLogItem, ActionRecord, BaselineSnapshot, BidRecord, Inquiry, OrderRecord, WeeklyReview } from "./state";
import { ACTION_LABELS } from "./state";
import { dayOf, shortDate } from "./date";

export type ActivityKind =
  | "create" | "stage" | "back" | "done" | "deadline" | "note" | "change" | "archive" | "closeout" | "draft" | "quote" | "photo" | "bill" | "proof"
  | "action" | "order" | "bid" | "inquiry" | "baseline" | "review";

export interface Activity {
  at: string;
  kind: ActivityKind;
  /** 한 줄 제목 — 타임라인 */
  title: string;
  /** 보조 설명(사유·메모 본문) */
  detail?: string;
  by?: string;
  projectId?: string;
  client?: string;
  /** 고객이 한 일(문의 접수와 그로 생긴 등록) — '우리가 쓴 날'로 세지 않는다 */
  external?: boolean;
  /** 금액이 들어 있는 줄 — 직원 역할에는 보이지 않는다 */
  money?: boolean;
  /** 할 일 처리일 때 그 할 일의 id — 같은 일을 여러 번 눌러도 한 건으로 세기 위해 */
  taskId?: string;
}

export const ACTIVITY_LABELS: Record<ActivityKind, string> = {
  create: "등록", stage: "단계", back: "되돌림", done: "완료", deadline: "납기", note: "기록", change: "변경", archive: "보관",
  closeout: "증빙", draft: "견적", quote: "견적", photo: "사진", bill: "입금", proof: "시안", action: "처리", order: "발주", bid: "입찰", inquiry: "문의", baseline: "Baseline", review: "주간 점검",
};

const MONEY_FIELDS = ["견적금액", "원가 합계"];

/** 프로젝트 한 건에서 나온 활동 */
export function projectActivity(p: Project): Activity[] {
  const base = { projectId: p.id, client: p.client };
  const out: Activity[] = [];
  p.stageLog?.forEach((l, i) => {
    if (i === 0) out.push({ ...base, at: l.at, by: l.by, kind: "create", ...(p.fromInquiry ? { external: true } : {}), title: p.fromInquiry ? "고객 문의로 등록" : p.isBid ? "낙찰로 등록" : `'${l.stage}' 단계로 등록` });
    else if (l.back) out.push({ ...base, at: l.at, by: l.by, kind: "back", title: `'${l.stage}' 단계로 되돌림`, detail: l.reason });
    else out.push({ ...base, at: l.at, by: l.by, kind: l.stage === "완료" ? "done" : "stage", title: l.stage === "완료" ? "완료 처리" : `'${l.stage}' 단계로 이동`, detail: l.reason });
  });
  p.deadlineLog?.forEach((l) => out.push({ ...base, at: l.at, by: l.by, kind: "deadline", title: `납기 ${l.from} → ${l.to}`, detail: l.reason }));
  p.notes?.forEach((n) => out.push({ ...base, at: n.at, by: n.by, kind: "note", title: n.kind, detail: n.text }));
  p.changeLog?.forEach((c) => out.push({ ...base, at: c.at, by: c.by, kind: "change", title: c.from || c.to ? `${c.field} ${c.from} → ${c.to}` : `${c.field} 수정`, ...(MONEY_FIELDS.includes(c.field) ? { money: true } : {}) }));
  // 금액은 싣지 않는다 — 보낸 견적금액은 변경 이력(견적금액)에 따로 남는다
  p.quotes?.forEach((q) => {
    out.push({ ...base, at: q.createdAt, by: q.by, kind: "draft", title: `${q.rev}차 견적서 쓰기 시작` });
    // 기록한 시각에 남긴다. 보낸 날을 지난주로 적었다고 지난주에 앱을 쓴 것이 되지는 않는다
    if (q.sent) out.push({ ...base, at: q.sent.at, by: q.sent.by, kind: "quote", title: `${q.rev}차 견적서 보냄${q.sent.on !== dayOf(q.sent.at) ? ` (${shortDate(q.sent.on)})` : ""}`, detail: `${q.sent.how} · ${q.no}` });
  });
  // 한 번에 올린 사진은 한 줄로. 사진 설명은 증빙·CSV에 싣지 않는다(메모와 같은 규칙)
  const shots = new Map<string, { at: string; by?: string; kind: string; n: number }>();
  p.photos?.forEach((x) => { const k = `${x.at}|${x.kind}`; const s = shots.get(k); if (s) s.n++; else shots.set(k, { at: x.at, by: x.by, kind: x.kind, n: 1 }); });
  shots.forEach((x) => out.push({ ...base, at: x.at, by: x.by, kind: "photo", title: `${x.kind} 사진 ${x.n}장` }));
  // 시안(v32) — 적은 시각에 남긴다. 이름과 요청 내용은 detail에만(증빙·CSV에는 싣지 않는다)
  p.proofs?.forEach((x) => {
    out.push({ ...base, at: x.made, by: x.by, kind: "proof", title: `시안 ${x.rev}차 보냄 (${shortDate(x.on)})`, detail: [x.how, x.note].filter(Boolean).join(" · ") });
    if (x.answer) out.push({ ...base, at: x.answer.at, by: x.answer.by, kind: "proof", title: `시안 ${x.rev}차 ${x.answer.ok ? "승인" : "수정 요청"} (${shortDate(x.answer.on)})`, ...(x.answer.who || x.answer.note ? { detail: [x.answer.who, x.answer.note].filter(Boolean).join(" · ") } : {}) });
  });
  // 받을 돈(v30) — 마지막으로 손댄 시각만 안다. 금액은 싣지 않고, 직원에게는 줄째 보이지 않는다
  p.bills?.forEach((b) => out.push({ ...base, at: b.at, by: b.by, kind: "bill", money: true, title: b.paid ? `${b.name} 입금 (${shortDate(b.paid)})` : b.issued ? `${b.name} 세금계산서 발행 (${shortDate(b.issued)})` : `${b.name} 받을 돈 등록` }));
  if (p.archived) out.push({ ...base, at: p.archived.at, by: p.archived.by, kind: "archive", title: "보관함으로 옮김", detail: p.archived.reason });
  Object.entries(p.closeout ?? {}).forEach(([doc, at]) => { if (at.length > 10) out.push({ ...base, at, kind: "closeout", title: `${doc} 확인` }); });
  return out;
}

export function orderActivity(orders: { id: string; projectId: string; partner: string; item: string; record?: OrderRecord }[]): Activity[] {
  return orders.flatMap((o) => (o.record?.log ?? []).map((l) => ({ at: l.at, by: l.by, kind: "order" as const, title: `발주 ${o.partner} · ${o.item} → ${l.status}`, projectId: o.projectId })));
}
export function inquiryActivity(qs: Inquiry[]): Activity[] {
  return qs.flatMap((q) =>
    (q.statusLog ?? [{ status: q.axStatus, at: q.createdAt }]).map((l, i) => ({
      // 첫 줄은 고객이 접수한 것, 그 뒤는 우리가 응대한 것이다(이름을 안 골랐어도)
      ...(i === 0 ? { external: true } : {}),
      at: l.at, by: "by" in l ? l.by : undefined, kind: "inquiry" as const, title: `문의 ${q.id.toUpperCase()} · ${q.clientType} · ${l.status}`, projectId: "pi-" + q.id, client: q.org || undefined,
    })),
  );
}
export function bidActivity(states: Record<string, BidRecord>, name: (id: string) => string): Activity[] {
  return Object.entries(states).flatMap(([id, b]) =>
    b.log.map((l) => ({ at: l.at, by: l.by, kind: "bid" as const, title: `입찰 ${name(id)} → ${l.status}`, detail: l.status === b.result && b.note ? b.note : undefined })),
  );
}

/** 프로젝트 밖에서 일어난 일(발주 상태·문의 응대)의 마지막 시각 — '멈춘 프로젝트'를 잘못 부르지 않게 (v22) */
export function outsideTouches(orders: { projectId: string; orderDate?: string; record?: OrderRecord }[], inquiries: Inquiry[]): Map<string, string> {
  const m = new Map<string, string>();
  const put = (id: string, at: string | undefined) => { if (at && at > (m.get(id) ?? "")) m.set(id, at); };
  orders.forEach((o) => { put(o.projectId, o.orderDate); put(o.projectId, o.record?.at); });
  inquiries.forEach((q) => put("pi-" + q.id, q.statusLog?.[q.statusLog.length - 1]?.at));
  return m;
}

/** id만 남은 옛 처리 기록을 사람이 읽을 수 있게 */
const legacyLabel = (id: string) =>
  id.replace(/^engine-/, "엔진 ").replace(/^risk-/, "리스크 ").replace(/^mg-/, "Margin ").replace(/^qc-/, "검수 ").replace(/^inq-/, "문의 ").replace(/^bid-/, "입찰 ")
    .replace(/^late-/, "지난 납기 ").replace(/^cost-/, "원가 ").replace(/^own-/, "담당 ").replace(/^stale-/, "멈춤 ").replace(/^doc-/, "증빙 ").replace(/^backup-/, "백업 ").replace(/^cl-/, "거래처 ").replace(/^do-/, "다시 보기 ").replace(/^bill-/, "입금 확인 ").replace(/^inv-/, "세금계산서 ").replace(/^p[fr]-/, "시안 ");

/** v20부터는 actionLog에 처리할 때마다 쌓인다. 그 전 기록은 actionStates의 마지막 상태로 채운다 */
export function actionActivity(log: ActionLogItem[], states: Record<string, ActionRecord>): (Activity & { state: ActionRecord["state"]; taskId: string })[] {
  const logged = new Set(log.map((l) => l.id));
  const old = Object.entries(states).filter(([id]) => !logged.has(id)).map(([id, r]) => ({ id, ...r }) as ActionLogItem);
  return [...old, ...log]
    .filter((l) => l.state !== "todo")
    .map((l) => ({ at: l.at, by: l.by, kind: "action" as const, ...(/^(bill|inv|cost|mg)-/.test(l.id) ? { money: true } : {}), state: l.state, taskId: l.id, title: `${l.label ?? legacyLabel(l.id)} → ${ACTION_LABELS[l.state]}`, detail: l.reason }));
}
export function baselineActivity(bs: BaselineSnapshot[], hideMoney = false): Activity[] {
  return bs.map((b) => ({ at: b.at, kind: "baseline" as const, title: `Baseline 스냅샷 (${b.stage})${b.note ? ` — ${b.note}` : ""} · ${Object.entries(b.values).filter(([k]) => !(hideMoney && k === "margin-miss")).map(([k, v]) => `${k}=${v}`).join(", ")}` }));
}

export function reviewActivity(rs: WeeklyReview[]): Activity[] {
  // 결정 내용은 회사 안 이야기라 제출용 증빙에는 싣지 않는다
  return rs.map((r) => ({ at: r.at, by: r.by, kind: "review" as const, title: `주간 점검 (${r.week} 주) · 사용 ${r.use.days}일 · 할 일 ${r.use.handled}건 처리${r.use.rate === null ? "" : ` · 확인률 ${r.use.rate}%`}` }));
}

export const newestFirst = <T extends { at: string }>(xs: T[]): T[] => [...xs].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
