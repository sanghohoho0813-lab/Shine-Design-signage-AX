/* ---------------------------------------------------------------------------
   받을 돈 (v30) — 견적은 보이는데 입금은 통장을 열어야 보였다. 계약금·중도금·잔금을 프로젝트에 붙여
   언제 얼마를 받기로 했고, 세금계산서를 냈는지, 들어왔는지를 한 줄로 본다. 순수 함수.

   · 금액은 부가세를 더한 '받을 총액'이다 — 통장에 찍히는 값과 견줘야 하니까
   · 통장·홈택스와 이어지지 않는다. 사람이 눌러 적은 것만 센다
   · 약속한 날이 없으면 '늦었다'고 하지 않는다
--------------------------------------------------------------------------- */
import { STAGES, isLost, isVoid, type Bill, type Project } from "./data";
import { dayOf, daysBetween, isDate } from "./date";
import { lastSent, quoteTotals } from "./quote";
import { mergeRows } from "./tomb";

export type BillState = "입금" | "지남" | "입금 대기" | "발행 전";
export function billState(b: Pick<Bill, "paid" | "issued" | "due">, today: string): BillState {
  if (b.paid) return "입금";
  if (b.due && b.due < today) return "지남";
  return b.issued ? "입금 대기" : "발행 전";
}
export const receivedOf = (b: Pick<Bill, "paid" | "amount" | "received">) => (b.paid ? b.received ?? b.amount : 0);

/** 받을 총액 — 보낸 견적서의 합계. 그 뒤에 견적금액을 따로 고쳤으면 고친 금액(+부가세)이 맞다 */
export function contractTotal(p: Pick<Project, "quotes" | "budget">): { amount: number; from: "견적서" | "견적금액" } | null {
  const q = lastSent(p), t = q ? quoteTotals(q) : null;
  if (t && t.total > 0 && (!p.budget || p.budget === t.supply)) return { amount: t.total, from: "견적서" };
  return p.budget > 0 ? { amount: p.budget + Math.floor(p.budget / 10), from: "견적금액" } : null;
}

export interface Part { name: string; pct: number }
export const PLANS: Part[][] = [
  [{ name: "일괄", pct: 100 }],
  [{ name: "계약금", pct: 30 }, { name: "잔금", pct: 70 }],
  [{ name: "계약금", pct: 50 }, { name: "잔금", pct: 50 }],
  [{ name: "계약금", pct: 30 }, { name: "중도금", pct: 40 }, { name: "잔금", pct: 30 }],
];
export const planLabel = (ps: Part[]) => (ps.length === 1 ? "한 번에" : ps.map((x) => `${x.name} ${x.pct}%`).join(" · "));
/** 견적서의 결제 조건("계약 시 30%, 검수 후 70%") → 나누는 방법. 합이 100이 아니면 읽지 않는다 */
export function planFromTerms(text: string): Part[] | null {
  const hits = [...text.matchAll(/([^\d%,·/]*?)(\d{1,3})\s*%/g)].map((m) => ({ word: m[1], pct: Number(m[2]) }));
  if (!hits.length) return /일괄|전액|완불/.test(text) ? PLANS[0] : null;
  if (hits.reduce((s, h) => s + h.pct, 0) !== 100 || hits.some((h) => !h.pct)) return null;
  if (hits.length === 1) return PLANS[0];
  let mid = 0; const mids = hits.length - 2;
  return hits.map((h, i) => ({ pct: h.pct, name: i === 0 ? (/계약|선금|선급|착수|발주/.test(h.word) || hits.length > 1 ? "계약금" : "1차") : i === hits.length - 1 ? "잔금" : mids > 1 ? `중도금 ${++mid}차` : "중도금" }));
}
/** 원 단위까지 맞춘다 — 반올림해서 남거나 모자라는 돈은 마지막 줄이 진다 */
export function splitAmount(total: number, parts: Part[]): { name: string; amount: number }[] {
  let left = total;
  return parts.map((x, i) => { const a = i === parts.length - 1 ? left : Math.min(left, Math.round((total * x.pct) / 100)); left -= a; return { name: x.name, amount: a }; });
}

/** 겹친 기록이 있는 프로젝트 — 화면의 합계에 들어가는 것만 */
export const conflicted = (projects: Project[], archived: Project[]) => [
  ...projects,
  // 취소된 일은 이미 받은 돈만 합계에 든다 — 받은 돈이 두 벌일 때만 묻는다
  ...archived.filter((p) => !isVoid(p) && (!isLost(p) || new Set((p.bills ?? []).filter((b) => b.paid && b.plan).map((b) => b.plan)).size > 1)),
].filter((p) => billConflict(p));
/** 사람이 골라 겹침이 풀렸으면 남은 줄을 한 묶음으로 — 나중에 금액이 늘어도 다시 '두 벌'이라고 하지 않게 */
export function onePlan(p: Project, at: string): Project {
  const keys = new Set((p.bills ?? []).map((b) => b.plan).filter(Boolean));
  if (keys.size < 2 || billConflict(p)) return p;
  const plan = [...keys].sort()[0];
  return { ...p, bills: p.bills!.map((b) => (b.plan && b.plan !== plan ? { ...b, plan, at } : b)) };
}

export interface BillRow { p: Project; b: Bill; state: BillState; /** 약속한 날에서 며칠 지났는지 */ late: number }
/** 살아 있는 프로젝트와, 치웠지만 받을 돈이 남았을 수 있는 프로젝트. 취소된 일은 이미 들어온 돈만 센다(통장과 맞아야 한다). 스팸·중복은 뺀다 */
const counted = (projects: Project[], archived: Project[]) => [...projects, ...archived.filter((p) => !isVoid(p)).map((p) => (isLost(p) ? { ...p, bills: p.bills?.filter((b) => b.paid) } : p))];
/** 계산서를 챙길 것 — 일이 끝났거나, 돈은 들어왔는데(두 달 안) 낸 기록이 없다. 옛일을 한꺼번에 적을 때 목록이 넘치지 않게 두 달로 끊는다 */
export const needsInvoice = (p: Pick<Project, "stage">, b: Bill, today: string) => !b.issued && (b.paid ? daysBetween(b.paid, today) <= 60 : p.stage === "완료");

export function billRows(projects: Project[], archived: Project[], today: string): BillRow[] {
  return counted(projects, archived).flatMap((p) => (p.bills ?? []).map((b) => { const state = billState(b, today); return { p, b, state, late: state === "지남" ? daysBetween(b.due!, today) : 0 }; }))
    .sort((a, b) => (a.b.due ?? "9999").localeCompare(b.b.due ?? "9999") || a.p.client.localeCompare(b.p.client));
}
/** 승인까지 갔는데 받을 돈을 아직 안 나눈 것 */
export const unplanned = (projects: Project[]) => projects.filter((p) => !p.bills?.length && STAGES.indexOf(p.stage) >= STAGES.indexOf("승인") && contractTotal(p));

export interface MoneySummary { open: number; late: number; lateN: number; month: number; undated: number; got: number; gotN: number }
export function moneySummary(rows: BillRow[], today: string): MoneySummary {
  const m = today.slice(0, 7), s: MoneySummary = { open: 0, late: 0, lateN: 0, month: 0, undated: 0, got: 0, gotN: 0 };
  for (const { b, state } of rows) {
    if (state === "입금") { if (b.paid!.startsWith(m)) { s.got += receivedOf(b); s.gotN++; } continue; }
    s.open += b.amount;
    if (state === "지남") { s.late += b.amount; s.lateN++; }
    else if (!b.due) s.undated += b.amount;
    else if (b.due.startsWith(m)) s.month += b.amount;
  }
  return s;
}
/** 이번 달부터 n달 — 앞으로 들어올 돈과 들어온 돈. 이미 지난 약속은 언제 들어올지 모르니 넣지 않는다 */
export function monthFlow(rows: BillRow[], today: string, n = 6): { month: string; due: number; got: number }[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(y, m - 1 + i, 1), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    return { month: k, due: rows.filter((r) => r.state !== "입금" && r.state !== "지남" && r.b.due?.startsWith(k)).reduce((s, r) => s + r.b.amount, 0), got: rows.filter((r) => r.b.paid?.startsWith(k)).reduce((s, r) => s + receivedOf(r.b), 0) };
  });
}

/** 일부만 들어왔을 때 — 들어온 만큼은 입금으로 닫고 나머지를 새 줄로 남긴다. 다 들어왔으면 한 줄 */
export function payBill(b: Bill, on: string, amount: number, newId: string, at: string): Bill[] {
  const got = Math.max(0, Math.round(amount));
  if (!got) return [b];
  const { received: _r, ...rest } = b; void _r;
  if (got >= b.amount) return [{ ...rest, paid: on, at, paidAt: at, ...(got !== b.amount ? { received: got } : {}) }];
  const base = b.name.replace(/ \(나머지\)$/, "");
  return [{ ...rest, amount: got, paid: on, at, amountAt: at, paidAt: at }, { ...rest, id: newId, name: `${base} (나머지)`, amount: b.amount - got, at, from: b.id, whole: b.amount }];
}

const won = (n: number) => n.toLocaleString("ko-KR") + "원";
/** 입금을 여쭙는 글 — 재촉이 아니라 확인. 계좌번호는 회사 자료에 없어 넣지 않는다 */
export function billMessage(r: BillRow, company: { name: string; tel: string }): string {
  const { p, b } = r;
  return [
    `안녕하세요, ${company.name}입니다.`,
    `${p.name} ${b.name} ${won(b.amount)}(부가세 포함) 건으로 연락드립니다.`,
    ...(b.issued ? [`세금계산서는 ${b.issued.replace(/-/g, ".")}에 발행해 드렸습니다.`] : []),
    ...(b.due ? [r.state === "지남" ? `입금 예정일이 ${b.due.replace(/-/g, ".")}이었는데, 진행 상황을 확인 부탁드립니다.` : `입금 예정일은 ${b.due.replace(/-/g, ".")}입니다.`] : ["입금 예정일을 알려 주시면 감사하겠습니다."]),
    "이미 처리하셨다면 이 메시지는 지나쳐 주세요.",
    `문의 ${company.tel}`,
  ].join("\n");
}

export function billsCsv(rows: BillRow[]): string {
  const cell = (v: string | number) => { const s = String(v); const safe = /^[=+\-@\t]/.test(s) && Number.isNaN(Number(s)) ? "'" + s : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  return [["발주처", "사업명", "구분", "금액(부가세 포함)", "받기로 한 날", "세금계산서", "입금일", "입금액", "상태"], ...rows.map(({ p, b, state }) => [p.client, p.name, b.name, b.amount, b.due ?? "", b.issued ?? "", b.paid ?? "", b.paid ? receivedOf(b) : "", state])].map((r) => r.map(cell).join(",")).join("\r\n");
}

/** 저장값 → Bill. 못 쓰는 줄은 버린다 */
export function normalizeBill(raw: unknown): Bill | null {
  if (typeof raw !== "object" || raw === null) return null;
  const x = raw as Record<string, unknown>, amount = Math.round(Number(x.amount));
  if (typeof x.id !== "string" || !x.id || !Number.isFinite(amount) || amount <= 0) return null;
  const day = (k: string) => (isDate(x[k]) ? { [k]: x[k] } : {});
  const time = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : "");
  const got = Math.round(Number(x.received));
  return { id: x.id, name: typeof x.name === "string" && x.name.trim() ? x.name : "받을 돈", amount, at: time(x.at) || new Date(0).toISOString(), ...(typeof x.by === "string" ? { by: x.by } : {}), ...day("due"), ...day("issued"), ...day("paid"), ...(isDate(x.paid) && Number.isFinite(got) && got > 0 && got !== amount ? { received: got } : {}), // 입금된 줄의 금액은 그때 정해진 것이다(일부 입금이면 나뉜 금액)
    ...(time(x.amountAt) ? { amountAt: time(x.amountAt) } : isDate(x.paid) && time(x.paidAt ?? x.at) ? { amountAt: time(x.paidAt ?? x.at) } : {}),
    // 시각이 없는 옛 기록 — 적혀 있는 입금·계산서는 그 줄을 마지막으로 고친 때의 것으로 본다. '바꾼 적 없음'으로 두면 다른 쪽에 진다
    ...(time(x.paidAt) ? { paidAt: time(x.paidAt) } : isDate(x.paid) && time(x.at) ? { paidAt: time(x.at) } : {}), ...(time(x.issuedAt) ? { issuedAt: time(x.issuedAt) } : isDate(x.issued) && time(x.at) ? { issuedAt: time(x.at) } : {}), ...(typeof x.plan === "string" && x.plan ? { plan: x.plan } : {}), ...(typeof x.from === "string" && x.from ? { from: x.from.split("@")[0] } : {}), ...(Number(x.whole) > 0 ? { whole: Math.round(Number(x.whole)) } : {}) } as Bill;
}
/** 같은 줄을 두 기기에서 고쳤다 — 이름·날짜는 나중에 고친 쪽, 금액·입금·계산서는 각각 나중에 적은 쪽.
    입금을 적은 뒤 다른 쪽에서 금액이 바뀌었으면, 실제로 들어온 돈을 따로 적어 둔다 */
function mergeBill(a: Bill, b: Bill): Bill {
  const base = a.at !== b.at ? (a.at > b.at ? a : b) : JSON.stringify(a) < JSON.stringify(b) ? a : b;
  const later = (k: "amountAt" | "paidAt" | "issuedAt") => ((a[k] ?? "") === (b[k] ?? "") ? base : (a[k] ?? "") > (b[k] ?? "") ? a : b);
  const m = later("paidAt"), i = later("issuedAt"), n0 = later("amountAt");
  // 저쪽에서 일부 입금으로 줄을 나눴는데 이쪽이 그 뒤에 전부 받았다고 적었으면, 줄은 다시 전체 금액이다(나머지 줄은 겹쳤다고 알린다)
  const full = n0 !== m && !!n0.paid && !!m.paid && (m.paidAt ?? "") > (n0.amountAt ?? ""), n = full ? { ...m, amountAt: m.paidAt } : n0;
  const { paid: _p, received: _r, amountAt: _n, paidAt: _m, issued: _i, issuedAt: _t, ...rest } = base; void _p; void _r; void _n; void _m; void _i; void _t;
  const got = m.paid ? m.received ?? m.amount : undefined;
  return { ...rest, amount: n.amount, ...(n.amountAt ? { amountAt: n.amountAt } : {}), ...(m.paid ? { paid: m.paid } : {}), ...(got !== undefined && got !== n.amount ? { received: got } : {}), ...(m.paidAt ? { paidAt: m.paidAt } : {}), ...(i.issued ? { issued: i.issued } : {}), ...(i.issuedAt ? { issuedAt: i.issuedAt } : {}) };
}
/** 합치기 — 모두 살린다. **저절로 지우지 않는다**: 돈 기록을 규칙이 짐작해 버리면 진짜 입금이 사라진다.
    사람이 지운 줄도 '그 사람이 본 모습'까지만 지운다(lib/tomb.ts). 겹친 것은 billConflict가 찾아 화면에 보이고, 사람이 고른다 */
export function mergeBills(a: Bill[] | undefined, b: Bill[] | undefined, dead: string[]): Bill[] | undefined {
  const rows = mergeRows(a, b, dead, { same: mergeBill, marked: (x) => !!x.paid, group: () => "", set: (x) => x.plan ?? null });
  // 한쪽은 일부 입금으로 줄을 나눴고, 다른 쪽은 나누기 전의 줄 전체에 계산서를 냈다 — 그 계산서는 나머지에도 걸려 있다
  const sides = [...(a ?? []), ...(b ?? [])];
  return rows?.map((x) => {
    if (!x.from || x.issued || x.issuedAt) return x;
    // 여러 번 나눴으면 처음 줄까지 거슬러 올라간다
    for (let id: string | undefined = x.from, whole = x.whole ?? Infinity, hops = 0; id && hops < 20; hops++) {
      const up = sides.find((y) => y.id === id && y.issued && y.amount >= whole);
      if (up) return { ...x, issued: up.issued, issuedAt: up.issuedAt ?? up.at };
      const p: Bill | undefined = rows.find((y) => y.id === id);
      id = p?.from; whole = p?.whole ?? Infinity;
    }
    return x;
  });
}
/** 겹친 기록 — ① 따로 나눈 묶음이 둘 이상이고 합이 계약금액을 넘는다  ② 일부 입금의 '나머지'가 겹치거나, 원래 줄이 되돌려졌는데 나머지가 남았다.
    한쪽을 지워 합이 맞으면 저절로 사라진다 */
export type BillConflict = { kind: "plan"; sets: Bill[][] } | { kind: "rest"; name: string; rows: Bill[] };
export function billConflict(p: Pick<Project, "bills" | "quotes" | "budget">): BillConflict | null {
  const bills = p.bills ?? [], planned = bills.filter((b) => b.plan), keys = [...new Set(planned.map((b) => b.plan!))];
  if (keys.length > 1) {
    const total = contractTotal(p);
    if (!total || planned.reduce((n, b) => n + b.amount, 0) > total.amount) return { kind: "plan", sets: keys.map((k) => planned.filter((b) => b.plan === k)) };
  }
  for (const up of bills) {
    const all = bills.filter((b) => b.from === up.id), rows = all.filter((b) => !b.paid), whole = Math.max(0, ...all.map((b) => b.whole ?? 0));
    // 원래 줄은 적어 둔 금액과 실제로 들어온 돈 중 큰 쪽으로 — 여기서 일부만, 저기서 전부 받았다고 적었으면 나머지는 없는 돈이다
    const main = Math.max(up.amount, receivedOf(up));
    if (rows.length && (all.length > 1 || main >= whole) && main + all.reduce((n, b) => n + b.amount, 0) > whole) return { kind: "rest", name: up.name, rows };
  }
  return null;
}
export const billDay = (b: Bill) => dayOf(b.at);
