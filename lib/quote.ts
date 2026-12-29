/* ---------------------------------------------------------------------------
   견적서 (v23) — 고객에게 내는 문서. 내부 원가(costs)와는 다른 자료다.

   · 금액은 언제나 원 단위 정수. 합계는 저장하지 않고 줄에서 매번 계산한다
   · 프로젝트의 '견적금액(budget)'은 공급가액이다 — 원가도 부가세 별도라 Margin이 맞는다
   · 보낸 견적서는 고치지 않는다. 무엇을 보냈는지가 바뀌면 기록이 아니다 → 수정본(다음 차수)을 만든다
   순수 함수 — 화면·저장·브라우저를 모른다.
--------------------------------------------------------------------------- */
import type { Project, Quote, QuoteLine } from "./data";
import { parseAmount } from "./amount";
import { addDays, dayOf, daysBetween, isDate } from "./date";
import { parseCsv } from "./csv";

export const SEND_HOW = ["이메일", "카톡·문자", "직접 전달", "공문·나라장터"] as const;
export const VALID_DAYS = 30;
/** 보낸 뒤 이 일수 동안 아무 기록이 없으면 답을 확인하라고 알린다 */
export const REPLY_DAYS = 5;
/** 쓰기 시작한 뒤 이 일수가 지나도 못 보냈으면 알린다 */
export const DRAFT_DAYS = 2;

/** 사인 견적에서 되풀이되는 품목 이름 — 이름만 제안한다. 단가는 회사가 쓴 값에서만 온다 */
export const LINE_NAMES = ["종합안내사인", "층별안내사인", "실명사인", "유도사인", "외부 간판", "지주간판", "파사드 사인", "점자안내판", "시트 그래픽", "디자인·시안비", "현장 실측비", "기존 사인 철거비", "운반비", "설치비"];
export const UNITS = ["EA", "식", "SET", "㎡", "m", "개소", "인", "대"];

/* ------------------------------- 계산 ------------------------------- */
export const lineAmount = (l: Pick<QuoteLine, "qty" | "price">) => Math.round(l.qty * l.price);

export interface QuoteTotals {
  /** 줄 금액의 합 (할인 전, 단가에 적은 기준 그대로) */
  lines: number;
  discount: number;
  /** 공급가액 — 프로젝트 견적금액으로 들어가는 값 */
  supply: number;
  vat: number;
  total: number;
}
export function quoteTotals(q: Pick<Quote, "lines" | "discount" | "vat">): QuoteTotals {
  const lines = q.lines.reduce((s, l) => s + lineAmount(l), 0);
  const discount = Math.min(Math.max(0, q.discount), lines);
  const net = lines - discount;
  if (q.vat === "included") {
    const supply = Math.round(net / 1.1);
    return { lines, discount, supply, vat: net - supply, total: net };
  }
  // 부가세의 원 미만은 버린다(세금계산서 관행)
  const vat = Math.floor(net / 10);
  return { lines, discount, supply: net, vat, total: net + vat };
}

/** '만원 미만 절사' — 지금 합계를 그 단위로 내리려면 할인이 얼마여야 하는지 */
export function roundDownDiscount(q: Pick<Quote, "lines" | "vat">, unit: number): number {
  const lines = q.lines.reduce((s, l) => s + lineAmount(l), 0);
  return lines - Math.floor(lines / unit) * unit;
}

/** 원가에서 목표 Margin을 지키려면 공급가액이 최소 얼마여야 하는지. 만원 단위로 올린다 */
export function supplyForMargin(cost: number, marginPct = 30): number {
  if (cost <= 0) return 0;
  return Math.ceil(cost / (1 - marginPct / 100) / 10000) * 10000;
}

const DIGIT = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
const SMALL = ["", "십", "백", "천"];
const BIG = ["", "만", "억", "조", "경"];
/** 45,000,000 → 사천오백만. 견적서의 '일금 ○○원정' */
export function koreanNumber(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "영";
  let rest = Math.round(n), out = "";
  for (let g = 0; rest > 0 && g < BIG.length; g++) {
    const four = rest % 10000;
    rest = Math.floor(rest / 10000);
    if (!four) continue;
    let part = "";
    // 위변조를 막기 위해 '일'을 생략하지 않는다: 일천·일백 (공문 금액 표기)
    for (let i = 3; i >= 0; i--) { const d = Math.floor(four / 10 ** i) % 10; if (d) part += DIGIT[d] + SMALL[i]; }
    out = part + BIG[g] + out;
  }
  return out;
}

/** 견적서 화면 주소 */
export const sheetHref = (projectId: string, quoteId?: string) => `/ax/quotes/sheet?p=${encodeURIComponent(projectId)}${quoteId ? `&q=${encodeURIComponent(quoteId)}` : ""}`;

/* ------------------------------- 상태 ------------------------------- */
export type QuoteStatus = "작성 중" | "보냄" | "기간 지남";
/** 유효기간은 문서에 찍힌 작성일부터 센다 — 화면과 종이가 다른 날짜를 말하지 않게 */
export const validUntil = (q: Pick<Quote, "issued" | "validDays">) => addDays(q.issued, q.validDays);
export function quoteStatus(q: Quote, today: string): QuoteStatus {
  if (!q.sent) return "작성 중";
  return validUntil(q) < today ? "기간 지남" : "보냄";
}
/** 보낸 견적 중 가장 최근 것 */
/** 나중에 보낸 것이 앞. 같은 날이면 차수가 높은 것이 나중이다 — 다음 날 몰아서 기록해도 순서가 뒤집히지 않게 */
export const bySent = (a: Quote, b: Quote) => (a.sent!.on !== b.sent!.on ? (a.sent!.on < b.sent!.on ? 1 : -1) : b.rev - a.rev || (a.sent!.at < b.sent!.at ? 1 : -1));
export const lastSent = (p: Pick<Project, "quotes">): Quote | null => (p.quotes ?? []).filter((q) => q.sent).sort(bySent)[0] ?? null;
export const draftOf = (p: Pick<Project, "quotes">): Quote | null => [...(p.quotes ?? [])].reverse().find((q) => !q.sent) ?? null;
/** 화면에서 먼저 열 견적 — 쓰던 것이 있으면 그것, 없으면 마지막에 보낸 것 */
export const currentQuote = (p: Pick<Project, "quotes">): Quote | null => draftOf(p) ?? lastSent(p);

/** 보낸 시각. 며칠 전 날짜로 적었으면 그날 정오로 본다(시각은 모른다) */
export function sentAt(q: Pick<Quote, "sent">): string | null {
  if (!q.sent) return null;
  return dayOf(q.sent.at) === q.sent.on ? q.sent.at : new Date(q.sent.on + "T12:00:00").toISOString();
}
/** 처음 견적서를 보낸 시각 — '문의 → 견적 제출 소요일'의 끝점 */
export function firstSentAt(p: Pick<Project, "quotes">): string | null {
  return (p.quotes ?? []).map(sentAt).filter((x): x is string => !!x).sort()[0] ?? null;
}

/** 견적을 보내고 답을 기다리는 중인지. 승인 이후거나 새 수정본을 쓰는 중이면 아니다 */
export function waitingReply(p: Project, today: string, lastTouch?: string | null): { quote: Quote; days: number; quiet: number; expired: boolean } | null {
  if (p.stage !== "견적" || draftOf(p)) return null;
  const q = lastSent(p);
  if (!q?.sent) return null;
  const days = daysBetween(q.sent.on, today);
  // 보낸 뒤에 통화·메모가 있었으면 그날부터 다시 센다
  const touched = lastTouch ? dayOf(lastTouch) : q.sent.on;
  const quiet = daysBetween(touched > q.sent.on ? touched : q.sent.on, today);
  return { quote: q, days, quiet, expired: validUntil(q) < today };
}

/* ------------------------------ 새로 쓰기 ------------------------------ */
/** 문서번호 SD-260915-01K — 같은 날 몇 번째인지 + 기기 글자. 이미 쓴 번호는 건너뛴다.
    기기 글자가 있는 이유: 사무실 PC와 폰이 아직 합치기 전에 같은 날 견적을 쓰면 둘 다 01이 된다 */
export function nextQuoteNo(projects: Pick<Project, "quotes">[], day: string, device = ""): string {
  const head = `SD-${day.slice(2).replace(/-/g, "")}-`;
  const used = projects.flatMap((p) => p.quotes ?? []).map((q) => q.no).filter((n) => n.startsWith(head)).map((n) => parseInt(n.slice(head.length), 10)).filter((n) => n > 0);
  return head + String(Math.max(0, ...used) + 1).padStart(2, "0") + device;
}
/** 문서번호가 겹치는 견적서 — 합치기 미리보기에서 알린다 */
export function sameNo(projects: Project[]): { no: string; who: string[] }[] {
  const m = new Map<string, string[]>();
  projects.forEach((p) => p.quotes?.forEach((q) => { if (q.no) m.set(q.no, [...(m.get(q.no) ?? []), p.client]); }));
  return [...m].filter(([, who]) => who.length > 1).map(([no, who]) => ({ no, who }));
}
const lid = () => "l" + Math.random().toString(36).slice(2, 8);
export const emptyLine = (): QuoteLine => ({ id: lid(), name: "", spec: "", qty: 1, unit: "EA", price: 0 });

/** 새 견적서. 조건(납품·결제·비고)은 이 프로젝트의 지난 견적 → 회사의 마지막 견적 순으로 이어받는다 */
export function newQuote(p: Project, all: Project[], today: string, id: string, by?: string, device = ""): Quote {
  const latest = [...all.flatMap((x) => x.quotes ?? [])].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
  const base = lastSent(p) ?? latest;
  const now = new Date().toISOString();
  return {
    id, no: nextQuoteNo(all, today, device), rev: Math.max(0, ...(p.quotes ?? []).map((q) => q.rev)) + 1,
    issued: today, validDays: base?.validDays ?? VALID_DAYS,
    to: p.client, person: p.contact?.name ?? "", title: p.name,
    lines: [emptyLine()], discount: 0, vat: base?.vat ?? "separate",
    // 비고에는 그 건만의 사정이 적힌다 — 다른 프로젝트 것은 가져오지 않는다
    delivery: base?.delivery ?? "", payment: base?.payment ?? "", note: lastSent(p)?.note ?? "",
    createdAt: now, updatedAt: now, ...(by ? { by } : {}),
  };
}
/** 보낸 견적의 수정본 — 내용은 그대로, 번호·차수·날짜는 새로 */
export function reviseQuote(q: Quote, p: Project, all: Project[], today: string, id: string, by?: string, device = ""): Quote {
  const { sent: _s, unsentAt: _u, by: _b, ...rest } = q;
  void _s; void _u; void _b;
  const now = new Date().toISOString();
  return { ...rest, id, no: nextQuoteNo(all, today, device), rev: Math.max(0, ...(p.quotes ?? []).map((x) => x.rev)) + 1, issued: today, lines: q.lines.map((l) => ({ ...l, id: lid() })), createdAt: now, updatedAt: now, ...(by ? { by } : {}) };
}
/** 아무것도 안 적은 줄 — 규격만 적어 둔 줄은 빈 줄이 아니다 */
export const isBlankLine = (l: QuoteLine) => !l.name.trim() && !l.spec.trim() && !l.price;
/** 빈 줄은 문서에 싣지 않는다 */
export const filledLines = (q: Pick<Quote, "lines">) => q.lines.filter((l) => l.name.trim() || l.price > 0);

/** 보내기 전에 막아야 할 것. 비어 있으면 보내도 된다 */
export function quoteProblems(q: Quote): string[] {
  const out: string[] = [];
  const ls = filledLines(q);
  if (!q.to.trim()) out.push("받는 곳이 비어 있습니다");
  if (!ls.length) out.push("품목이 없습니다");
  ls.forEach((l, i) => {
    if (!l.name.trim()) out.push(`${i + 1}번째 줄에 품목 이름이 없습니다`);
    else if (l.price <= 0) out.push(`'${l.name}' 단가가 없습니다`);
    else if (l.qty <= 0) out.push(`'${l.name}' 수량이 없습니다`);
  });
  if (ls.length && quoteTotals(q).total <= 0 && !out.length) out.push("합계가 0원입니다");
  return out;
}

/* ----------------------------- 지난 단가 ----------------------------- */
export interface PriceHit { name: string; spec: string; unit: string; price: number; on: string; client: string; vat: Quote["vat"] }
const nameKey = (s: string) => s.toLowerCase().replace(/[\s·\-_/(),.]/g, "");
/** 품목 이름 → 가장 최근에 쓴 단가들(최대 3건, 규격이 다르면 따로). 보낸 견적만 — 쓰다 만 값은 회사 단가가 아니다 */
export function priceBook(projects: Project[]): Map<string, PriceHit[]> {
  const m = new Map<string, PriceHit[]>();
  // 차수는 같은 프로젝트 안에서만, 날짜는 프로젝트끼리만 견준다. 두 규칙이 어긋나지 않게 새 차수의 시각을 옛 차수보다 앞서지 않도록 맞춘 뒤 한 값으로 줄 세운다
  const sent = projects.flatMap((p) => {
    let top = "";
    return (p.quotes ?? []).filter((q) => q.sent).sort(bySent).reverse().map((q) => { const k = `${q.sent!.on}|${q.sent!.at}`; top = k > top ? k : top; return { p, q, k: top }; }).reverse();
  }).sort((a, b) => (a.k < b.k ? 1 : a.k > b.k ? -1 : 0));
  for (const { p, q } of sent)
    for (const l of q.lines) {
      if (!l.name.trim() || l.price <= 0) continue;
      const k = nameKey(l.name);
      const list = m.get(k) ?? [];
      if (list.length >= 3 || list.some((h) => nameKey(h.spec) === nameKey(l.spec) && h.unit === l.unit)) continue;
      list.push({ name: l.name.trim(), spec: l.spec, unit: l.unit, price: l.price, on: q.sent!.on, client: p.client, vat: q.vat });
      m.set(k, list);
    }
  return m;
}
export const pricesFor = (book: Map<string, PriceHit[]>, name: string): PriceHit[] => (name.trim() ? book.get(nameKey(name)) ?? [] : []);
/** 지난 단가가 '부가세 포함'으로 적혀 있었는데 지금은 '별도'라면(반대도) 기준을 맞춘다 */
export const priceAs = (h: Pick<PriceHit, "price" | "vat">, vat: Quote["vat"]) => (h.vat === vat ? h.price : vat === "separate" ? Math.round(h.price / 1.1) : Math.round(h.price * 1.1));

/* ----------------------------- 붙여넣기 ----------------------------- */
const COL: Record<string, keyof QuoteLine | "amount"> = {
  품목: "name", 품명: "name", 항목: "name", 내역: "name", 내용: "name", 품목명: "name", 공종: "name", 명칭: "name",
  규격: "spec", 사양: "spec", 재질: "spec", 규격사양: "spec", 사이즈: "spec", 크기: "spec",
  수량: "qty", 단위: "unit",
  단가: "price", 금액: "amount", 공급가액: "amount", 합계: "amount", 공급가: "amount",
};
const HEAD = (s: string) => COL[s.replace(/[\s()·/\-원₩]/g, "")];
/** 합계·소계·부가세 줄은 품목이 아니다 */
const TOTAL_ROW = /^(?:소계|합계|총계|총액|누계|부가세|부가가치세|공급가액|vat)|^계(?:\(.*\))?$/i; // '계'는 혼자일 때만 — 계단 안내사인이 있다

/** 엑셀에서 복사한 견적 표 → 줄. 머리글이 있으면 그 순서대로, 없으면 품목·규격·수량·단위·단가 순으로 본다 */
export function parseQuoteRows(text: string): { lines: QuoteLine[]; skipped: { row: number; why: string }[] } {
  const rows = parseCsv(text).map((r) => r.map((c) => c.trim()));
  const lines: QuoteLine[] = [];
  const skipped: { row: number; why: string }[] = [];
  if (!rows.length) return { lines, skipped };
  const hi = rows.findIndex((r) => r.filter((c) => HEAD(c)).length >= 2 && r.some((c) => HEAD(c) === "name"));
  let col: Partial<Record<keyof QuoteLine | "amount", number>>;
  if (hi >= 0) {
    col = {};
    rows[hi].forEach((c, i) => { const k = HEAD(c); if (k && col[k] === undefined) col[k] = i; });
  } else {
    // 머리글이 없을 때 — 첫 칸이 번호(1, 2, 3)뿐이면 한 칸 민다
    const s = rows.length > 1 && rows.every((r, i) => r[0] === "" || r[0] === String(i + 1)) ? 1 : 0;
    const w = Math.max(...rows.map((r) => r.length)) - s;
    col = w >= 5 ? { name: s, spec: s + 1, qty: s + 2, unit: s + 3, price: s + 4 } : w === 4 ? { name: s, spec: s + 1, qty: s + 2, price: s + 3 } : w === 3 ? { name: s, qty: s + 1, price: s + 2 } : { name: s, price: s + 1 };
  }
  const at = (r: string[], k: keyof QuoteLine | "amount") => (col[k] === undefined ? "" : r[col[k]!] ?? "");
  rows.slice(hi + 1).forEach((r, i) => {
    const row = hi + 2 + i;
    const name = at(r, "name");
    if (!name) { if (r.some(Boolean)) skipped.push({ row, why: "품목 이름이 없음" }); return; }
    if (TOTAL_ROW.test(name.replace(/\s/g, ""))) { skipped.push({ row, why: `'${name}' — 합계 줄` }); return; }
    const rawQty = at(r, "qty").replace(/,/g, "");
    // '10EA'처럼 단위가 붙은 수량
    const mq = /^(\d+(?:\.\d+)?)\s*([^\d\s].*)?$/.exec(rawQty);
    const qty = rawQty === "" ? 1 : mq ? Number(mq[1]) : NaN;
    let price = parseAmount(at(r, "price"));
    if (Number.isNaN(qty) || Number.isNaN(price)) { skipped.push({ row, why: `'${name}' — ${Number.isNaN(qty) ? "수량" : "단가"}을 읽지 못함` }); return; }
    const amount = parseAmount(at(r, "amount"));
    if (!price && amount > 0 && qty > 0) price = Math.round(amount / qty);
    lines.push({ id: lid(), name, spec: at(r, "spec"), qty, unit: at(r, "unit") || mq?.[2]?.trim() || "EA", price });
  });
  return { lines, skipped };
}

/* ------------------------------ 보낼 문구 ------------------------------ */
/** 메일·카톡에 붙이는 인사말. 고객에게 가는 글이라 내부 정보(원가·Margin·담당 메모)는 넣지 않는다 */
export function quoteMessage(q: Quote, company: { name: string; tel: string }, owner?: string): string {
  const t = quoteTotals(q);
  return [
    `안녕하세요${q.person ? `, ${q.person}님` : ""}. ${company.name}${owner && owner !== "미배정" ? ` ${owner}` : ""}입니다.`,
    `'${q.title}' ${q.rev > 1 ? `${q.rev}차 ` : ""}견적서를 보내드립니다.`,
    "",
    `· 합계 ${t.total.toLocaleString("ko-KR")}원 (부가세 포함)`,
    `· 견적 유효기간 ${validUntil(q).replace(/-/g, ".")}까지`,
    ...(q.delivery.trim() ? [`· 납품 ${q.delivery.trim()}`] : []),
    "",
    "검토하시고 궁금한 점이나 조정이 필요한 부분은 편하게 말씀해 주세요.",
    `문의 ${company.tel}`,
  ].join("\n");
}

/** PDF 파일 이름이 되는 문서 제목 — 파일 이름에 못 쓰는 글자는 뺀다 */
export const quoteFileTitle = (q: Pick<Quote, "to" | "title" | "rev" | "issued">) =>
  `견적서_${q.to}_${q.title}${q.rev > 1 ? `_${q.rev}차` : ""}_${q.issued}`.replace(/[\\/:*?"<>|\n\r\t]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);

/* -------------------------------- 저장 -------------------------------- */
const s = (v: unknown, d = "") => (typeof v === "string" ? v : d);
const num = (v: unknown, d = 0) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : d; };
/** 저장값·백업에서 읽은 견적서 한 건 — 모자란 칸은 채우고, 견적서로 볼 수 없으면 null */
export function normalizeQuote(raw: unknown): Quote | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const q = raw as Record<string, unknown>;
  if (typeof q.id !== "string" || !q.id || !Array.isArray(q.lines)) return null;
  const at = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);
  const issued = isDate(q.issued) ? q.issued : dayOf(at(q.createdAt) ?? "") || "2026-01-01";
  const sent = q.sent && typeof q.sent === "object" ? (q.sent as Record<string, unknown>) : null;
  const sentIso = at(sent?.at);
  return {
    id: q.id,
    no: s(q.no),
    rev: Math.max(1, Math.round(num(q.rev, 1))),
    issued,
    validDays: Math.round(num(q.validDays, VALID_DAYS)) || VALID_DAYS,
    to: s(q.to), person: s(q.person), title: s(q.title),
    lines: q.lines.filter((l): l is Record<string, unknown> => !!l && typeof l === "object").map((l) => ({ id: s(l.id) || lid(), name: s(l.name), spec: s(l.spec), qty: num(l.qty, 1), unit: s(l.unit, "EA"), price: Math.round(num(l.price)) })),
    discount: Math.round(num(q.discount)),
    vat: q.vat === "included" ? "included" : "separate",
    delivery: s(q.delivery), payment: s(q.payment), note: s(q.note),
    createdAt: at(q.createdAt) ?? issued + "T00:00:00.000Z",
    updatedAt: at(q.updatedAt) ?? at(q.createdAt) ?? issued + "T00:00:00.000Z",
    ...(typeof q.by === "string" && q.by ? { by: q.by } : {}),
    ...(sent && sentIso ? { sent: { on: isDate(sent.on) ? sent.on : dayOf(sentIso), at: sentIso, how: s(sent.how, "이메일"), ...(typeof sent.by === "string" && sent.by ? { by: sent.by } : {}) } } : {}),
    ...(at(q.unsentAt) ? { unsentAt: at(q.unsentAt)! } : {}),
  };
}

/** 두 기기의 견적서를 합친다. 같은 견적서면 '보낸 것'이 이긴다 — 보낸 뒤에 다른 기기의 초안이 그 내용을 덮으면
    무엇을 보냈는지 알 수 없게 된다. 단, 보낸 기록을 나중에 취소했으면 취소가 이긴다 */
export function mergeQuotes(a: Quote[] | undefined, b: Quote[] | undefined, dead: string[] = []): Quote[] | undefined {
  if (!a && !b) return undefined;
  const m = new Map((a ?? []).map((q) => [q.id, q]));
  for (const t of b ?? []) {
    const mine = m.get(t.id);
    if (!mine) { m.set(t.id, t); continue; }
    if (!!mine.sent !== !!t.sent) {
      const [yes, no] = mine.sent ? [mine, t] : [t, mine];
      m.set(t.id, no.unsentAt && no.unsentAt > yes.sent!.at ? no : yes);
    } else if (t.updatedAt > mine.updatedAt) m.set(t.id, t);
  }
  // 지운 초안은 되살리지 않는다. 보낸 것은 지울 수 없는 기록이라, 다른 기기에서 초안일 때 지웠어도 남는다
  const out = [...m.values()].filter((q) => q.sent || !dead.includes(q.id)).sort((x, y) => (x.createdAt < y.createdAt ? -1 : x.createdAt > y.createdAt ? 1 : 0));
  return out.length ? out : undefined;
}
