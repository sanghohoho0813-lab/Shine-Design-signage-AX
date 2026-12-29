/* 견적서 규칙 단위 테스트 (v23) — 금액 · 상태 · 지난 단가 · 엑셀 붙여넣기 · 합치기 · 할 일.
   실행: npm run qa:unit   (자세히: VERBOSE=1) */
process.env.TZ = "Asia/Seoul";
import { loadLib, suite } from "./ts-load.mjs";
const L = await loadLib("quote", "data", "state", "merge", "todo", "activity", "evidence", "kpi", "weekly", "undo", "order");
const { ok, finish } = suite();
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const at = (d, t = "10:00:00") => `${d}T${t}+09:00`;
const iso = (d, t) => new Date(at(d, t)).toISOString();
const line = (name, qty, price, x = {}) => ({ id: "l" + name, name, spec: "", qty, unit: "EA", price, ...x });
const Q = (id, x = {}) => ({ id, no: "SD-260915-01", rev: 1, issued: "2026-09-15", validDays: 30, to: "하남도서관", person: "김주무관", title: "층별 안내사인", lines: [line("층별안내사인", 4, 1250000)], discount: 0, vat: "separate", delivery: "", payment: "", note: "", createdAt: iso("2026-09-15"), updatedAt: iso("2026-09-15"), ...x });
const P = (id, x = {}) => ({ id, client: "하남도서관", name: "층별 안내사인", category: "공공", stage: "디자인", deadline: "2026-12-01", budget: 0, owner: "박실장", risk: "낮음", updatedAt: iso("2026-09-15"), stageLog: [{ stage: "문의", at: iso("2026-09-10") }], ...x });
const T = "2026-09-15";

/* ------------------------------- 금액 ------------------------------- */
ok("total: VAT separate — supply + 10%", eq(L.quoteTotals(Q("a")), { lines: 5000000, discount: 0, supply: 5000000, vat: 500000, total: 5500000 }));
ok("total: VAT included — total is what was typed, parts add back up", (() => { const t = L.quoteTotals(Q("a", { vat: "included", lines: [line("x", 3, 333333)] })); return t.total === 999999 && t.supply + t.vat === 999999 && t.supply === 909090; })());
ok("total: VAT drops below-1-won, never rounds up", L.quoteTotals(Q("a", { lines: [line("x", 1, 1234567)] })).vat === 123456);
ok("total: discount can't exceed the lines or go negative", L.quoteTotals(Q("a", { discount: 9e9 })).total === 0 && L.quoteTotals(Q("a", { discount: -5 })).supply === 5000000);
ok("total: fractional quantity (3.5㎡) rounds to whole won", L.lineAmount({ qty: 3.5, price: 33333 }) === 116666 || L.lineAmount({ qty: 3.5, price: 33333 }) === 116667);
ok("round down: discount that lands on 만원", (() => { const q = Q("a", { lines: [line("x", 1, 12345678)] }); const d = L.roundDownDiscount(q, 10000); return d === 5678 && L.quoteTotals({ ...q, discount: d }).supply === 12340000; })());
ok("round down: already round → 0", L.roundDownDiscount(Q("a"), 10000) === 0);
ok("margin floor: supply for 30% margin really gives ≥30%", (() => { const s = L.supplyForMargin(3500000, 30); return s === 5000000 && (s - 3500000) / s >= 0.3 && L.supplyForMargin(0) === 0 && (L.supplyForMargin(3511111) - 3511111) / L.supplyForMargin(3511111) >= 0.3; })());
ok("korean number: 공문 표기", L.koreanNumber(45000000) === "사천오백만" && L.koreanNumber(5500000) === "오백오십만" && L.koreanNumber(110000000) === "일억일천만" && L.koreanNumber(10000) === "일만" && L.koreanNumber(123456789) === "일억이천삼백사십오만육천칠백팔십구" && L.koreanNumber(100000001) === "일억일" && L.koreanNumber(0) === "영");

/* ------------------------------- 상태 ------------------------------- */
const sent = (on, x = {}) => ({ on, at: iso(on), how: "이메일", ...x });
ok("status: draft → sent → expired by the printed date", L.quoteStatus(Q("a"), T) === "작성 중" && L.quoteStatus(Q("a", { sent: sent(T) }), "2026-10-15") === "보냄" && L.quoteStatus(Q("a", { sent: sent(T) }), "2026-10-16") === "기간 지남");
ok("valid until: counted from the issue date printed on paper, not the day it was sent", L.validUntil(Q("a", { sent: sent("2026-09-20") })) === "2026-10-15");
const two = P("p", { quotes: [Q("a", { sent: sent("2026-09-11") }), Q("b", { rev: 2, sent: sent("2026-09-14") }), Q("c", { rev: 3 })] });
ok("current: an open draft first, otherwise the latest sent", L.currentQuote(two).id === "c" && L.currentQuote({ quotes: two.quotes.slice(0, 2) }).id === "b" && L.lastSent(two).id === "b" && L.currentQuote({}) === null);
ok("sent time: back-dated entries use that day, not today", L.sentAt(Q("a", { sent: { on: "2026-09-11", at: iso("2026-09-15"), how: "이메일" } })) === new Date("2026-09-11T12:00:00").toISOString() && L.sentAt(Q("a", { sent: sent(T) })) === iso(T));
const wait = P("p", { stage: "견적", updatedAt: iso("2026-09-08"), stageLog: [{ stage: "문의", at: iso("2026-09-01") }], quotes: [Q("a", { updatedAt: iso("2026-09-08"), sent: sent("2026-09-08") })] });
ok("waiting: days since sent, reset by a later call", L.waitingReply(wait, T, iso("2026-09-08")).quiet === 7 && L.waitingReply(wait, T, iso("2026-09-13")).quiet === 2 && L.waitingReply(wait, T, iso("2026-09-13")).days === 7);
ok("waiting: not while a revision is being written, nor after approval", L.waitingReply({ ...wait, quotes: [...wait.quotes, Q("b")] }, T) === null && L.waitingReply({ ...wait, stage: "승인" }, T) === null);

/* ------------------------------ 새로 쓰기 ------------------------------ */
ok("no: next number of the day, skipping used ones", L.nextQuoteNo([{ quotes: [Q("a", { no: "SD-260915-01" }), Q("b", { no: "SD-260915-07" }), Q("c", { no: "SD-260914-20" })] }], T) === "SD-260915-08" && L.nextQuoteNo([], T) === "SD-260915-01");
const old = P("old", { client: "다른기관", quotes: [Q("z", { delivery: "계약 후 30일", payment: "검수 후 일괄", note: "다른기관만의 사정", vat: "included", sent: sent("2026-09-01") })] });
const nq = L.newQuote(P("n", { contact: { name: "이주무관" } }), [old], T, "new", "박실장");
ok("new: takes client, title, contact; carries terms but never another client's remarks", nq.to === "하남도서관" && nq.person === "이주무관" && nq.delivery === "계약 후 30일" && nq.payment === "검수 후 일괄" && nq.vat === "included" && nq.note === "" && nq.rev === 1 && nq.by === "박실장" && nq.lines.length === 1);
const rv = L.reviseQuote(two.quotes[1], two, [two], T, "r");
ok("revise: same content, new number and round, not sent", rv.rev === 4 && rv.id === "r" && !rv.sent && rv.no === "SD-260915-02" && rv.lines[0].price === 1250000 && rv.lines[0].id !== two.quotes[1].lines[0].id && rv.issued === T);
ok("no: a device letter keeps two devices apart before merging", L.nextQuoteNo([], T, "K") === "SD-260915-01K" && L.nextQuoteNo([{ quotes: [Q("a", { no: "SD-260915-03A" })] }], T, "K") === "SD-260915-04K");
ok("no: same number on two quotes is reported", eq(L.sameNo([P("a", { client: "가", quotes: [Q("1")] }), P("b", { client: "나", quotes: [Q("2"), Q("3", { no: "x" })] })]), [{ no: "SD-260915-01", who: ["가", "나"] }]));
ok("problems: blocks empty, nameless, priceless", L.quoteProblems(Q("a")).length === 0 && L.quoteProblems(Q("a", { lines: [] })).length === 1 && L.quoteProblems(Q("a", { to: " " }))[0].includes("받는 곳") && L.quoteProblems(Q("a", { lines: [line("", 1, 100)] }))[0].includes("이름이 없습니다") && L.quoteProblems(Q("a", { lines: [line("설치비", 1, 0)] }))[0].includes("설치비") && L.quoteProblems(Q("a", { lines: [line("설치비", 0, 10)] }))[0].includes("수량"));
ok("problems: trailing blank row is ignored", L.quoteProblems(Q("a", { lines: [line("설치비", 1, 10), line("", 1, 0)] })).length === 0 && L.filledLines({ lines: [line("설치비", 1, 10), line("", 1, 0)] }).length === 1);

/* ----------------------------- 지난 단가 ----------------------------- */
const book = L.priceBook([
  P("a", { client: "가기관", quotes: [Q("1", { sent: sent("2026-08-01"), lines: [line("유도 사인", 1, 100000, { spec: "아크릴 5T" }), line("설치비", 1, 700000, { unit: "식" })] })] }),
  P("b", { client: "나기관", quotes: [Q("2", { sent: sent("2026-09-01"), lines: [line("유도사인", 1, 120000, { spec: "아크릴5T" }), line("유도사인", 1, 150000, { spec: "갈바" })] }), Q("3", { lines: [line("유도사인", 1, 999999)] })] }),
]);
/* 같은 날: A의 2차를 09시에, 1차를 뒤늦게 10시에, B를 9시 반에 적었다 — 어떤 순서로 넣어도 답이 같고 A의 1차 단가는 나오지 않는다 */
const qa1 = Q("a1", { rev: 1, sent: { on: T, at: iso(T, "10:00:00"), how: "x" }, lines: [line("유도사인", 1, 111)] }), qa2 = Q("a2", { rev: 2, sent: { on: T, at: iso(T, "09:00:00"), how: "x" }, lines: [line("유도사인", 1, 222)] }), qb = Q("b", { sent: { on: T, at: iso(T, "09:30:00"), how: "x" }, lines: [line("유도사인", 1, 333)] });
ok("prices: a replaced round never comes back, in any input order", [[["A", [qa1, qa2]], ["B", [qb]]], [["B", [qb]], ["A", [qa2, qa1]]]].every((ps) => L.pricesFor(L.priceBook(ps.map(([id, quotes]) => P(id, { quotes }))), "유도사인")[0].price === 222));
const sameDay = L.priceBook([P("a", { quotes: [Q("1", { rev: 3, sent: { on: T, at: iso(T, "09:00:00"), how: "x" }, lines: [line("유도사인", 1, 100000)] })] }), P("b", { quotes: [Q("2", { sent: { on: T, at: iso(T, "17:00:00"), how: "x" }, lines: [line("유도사인", 1, 130000)] })] })]);
ok("price book: same day in two projects — the later one wins, whatever its round number", L.pricesFor(sameDay, "유도사인")[0].price === 130000);
const hits = L.pricesFor(book, "유도  사인");
ok("price book: newest price per spec, spacing ignored, drafts not counted", hits.length === 2 && hits[0].price === 120000 && hits[0].client === "나기관" && hits.some((h) => h.spec === "갈바") && !hits.some((h) => h.price === 999999));
ok("price book: unknown or empty name → nothing", L.pricesFor(book, "없는것").length === 0 && L.pricesFor(book, " ").length === 0);
ok("price book: VAT basis converted", L.priceAs({ price: 110000, vat: "included" }, "separate") === 100000 && L.priceAs({ price: 100000, vat: "separate" }, "included") === 110000 && L.priceAs({ price: 5, vat: "separate" }, "separate") === 5);

/* ----------------------------- 붙여넣기 ----------------------------- */
const withHead = L.parseQuoteRows("No\t품명\t규격\t수량\t단위\t단가\t금액\n1\t종합안내사인\t1200x2000\t2\tEA\t1,500,000\t3,000,000\n2\t설치비\t\t1\t식\t80만\t800,000\n\t합 계\t\t\t\t\t3,800,000");
ok("paste: header order respected, total row dropped", withHead.lines.length === 2 && withHead.lines[0].name === "종합안내사인" && withHead.lines[0].qty === 2 && withHead.lines[0].price === 1500000 && withHead.lines[1].price === 800000 && withHead.lines[1].unit === "식" && withHead.skipped.length === 1 && withHead.skipped[0].why.includes("합계 줄"));
const noHead = L.parseQuoteRows("유도사인\t아크릴 5T\t10\tEA\t120,000\n실명사인\t포맥스\t24\tEA\t35,000");
ok("paste: no header → 품목·규격·수량·단위·단가", noHead.lines.length === 2 && noHead.lines[1].spec === "포맥스" && noHead.lines[1].qty === 24 && noHead.lines[1].price === 35000);
ok("paste: numbered first column without header is skipped", L.parseQuoteRows("1\t유도사인\t아크릴\t10\tEA\t120000\n2\t실명사인\t포맥스\t24\tEA\t35000").lines[0].name === "유도사인");
ok("paste: '10EA' split, amount ÷ qty when no unit price", (() => { const r = L.parseQuoteRows("품목\t수량\t금액\n유도사인\t10EA\t1,200,000"); return r.lines[0].qty === 10 && r.lines[0].unit === "EA" && r.lines[0].price === 120000; })());
ok("paste: unreadable number is reported, not turned into 0", (() => { const r = L.parseQuoteRows("품목\t수량\t단가\n유도사인\t열개\t100\n실명사인\t2\t협의"); return r.lines.length === 0 && r.skipped.length === 2 && r.skipped[0].why.includes("수량") && r.skipped[1].why.includes("단가"); })());
ok("paste: '계단 안내사인' is an item, '계' alone is a total", (() => { const r = L.parseQuoteRows("품목\t수량\t단가\n유도사인\t1\t100\n계단 안내사인\t2\t200\n계단실 사인\t1\t300\n계\t\t800\n공급가액 합계\t\t800\n부가세(10%)\t\t80"); return r.lines.map((l) => l.name).join() === "유도사인,계단 안내사인,계단실 사인" && r.skipped.length === 3; })());
ok("paste: empty text", L.parseQuoteRows("").lines.length === 0);

/* ------------------------------ 밖으로 나가는 글 ------------------------------ */
const msg = L.quoteMessage(Q("a", { rev: 2, delivery: "계약 후 30일" }), { name: "㈜샤인디자인", tel: "02-000-0000" }, "박실장");
ok("message: greeting, round, total with VAT, validity", msg.includes("김주무관님") && msg.includes("2차 견적서") && msg.includes("5,500,000원 (부가세 포함)") && msg.includes("2026.10.15까지") && msg.includes("박실장") && msg.includes("계약 후 30일"));
ok("message: no owner name when unassigned, no blank contact", (() => { const m = L.quoteMessage(Q("a", { person: "" }), { name: "㈜샤인디자인", tel: "1" }, "미배정"); return m.startsWith("안녕하세요. ㈜샤인디자인입니다."); })());
ok("file title: safe characters only", L.quoteFileTitle(Q("a", { to: "가/나", title: 'A:B*?"사업"' })) === "견적서_가 나_A B 사업 _2026-09-15");

/* ------------------------------- 저장 ------------------------------- */
ok("normalize: round trip is lossless", eq(L.normalizeQuote(JSON.parse(JSON.stringify(Q("a", { by: "x", sent: sent(T, { by: "y" }), unsentAt: iso(T) })))), Q("a", { by: "x", sent: sent(T, { by: "y" }), unsentAt: iso(T) })));
const bad = L.normalizeQuote({ id: "x", lines: [{ name: "a", qty: "abc", price: -5 }, null, "x"], vat: "?", discount: "x", validDays: 0, sent: { on: "bad", at: "bad" } });
ok("normalize: junk repaired, broken 'sent' is not a sent quote", bad.lines.length === 1 && bad.lines[0].qty === 1 && bad.lines[0].price === 0 && bad.vat === "separate" && bad.validDays === 30 && !bad.sent && L.normalizeQuote({ id: "x" }) === null && L.normalizeQuote(null) === null);
ok("normalize: a project keeps its quotes, bad ones dropped", (() => { const p = L.normalizeProject({ ...P("a"), quotes: [Q("a"), { nope: 1 }] }); return p.quotes.length === 1 && !("quotes" in L.normalizeProject({ ...P("a"), quotes: "x" })); })());
const a = Q("s"), later = { ...a, note: "나중", updatedAt: iso("2026-09-16") };
ok("merge: newer draft wins, both sides' quotes kept", (() => { const r = L.mergeQuotes([a, Q("m")], [later, Q("t", { createdAt: iso("2026-09-17") })]); return r.length === 3 && r.find((q) => q.id === "s").note === "나중"; })());
ok("merge: a sent quote is never overwritten by someone's later draft", L.mergeQuotes([{ ...a, sent: sent(T) }], [later])[0].sent && L.mergeQuotes([later], [{ ...a, sent: sent(T) }])[0].note === "");
ok("merge: cancelling the 'sent' record wins over the older sent copy", !L.mergeQuotes([{ ...a, unsentAt: iso("2026-09-16") }], [{ ...a, sent: sent(T) }])[0].sent && !L.mergeQuotes([{ ...a, sent: sent(T) }], [{ ...a, unsentAt: iso("2026-09-16") }])[0].sent);
ok("merge: sent again after cancelling → sent", L.mergeQuotes([{ ...a, unsentAt: iso("2026-09-16") }], [{ ...a, sent: sent("2026-09-17") }])[0].sent.on === "2026-09-17");
ok("current: two rounds sent the same day but recorded a day late — the higher round is current", L.lastSent({ quotes: [Q("a", { sent: { on: T, at: iso(T, "15:00:00"), how: "x" } }), Q("b", { rev: 2, sent: { on: T, at: iso("2026-09-16"), how: "x" } })] }).id === "b");
ok("merge: a draft deleted on one device but sent from another survives", L.mergeQuotes([Q("a", { sent: sent(T) })], undefined, ["a"])?.length === 1);
ok("merge: a deleted draft stays deleted", L.mergeProject(P("p", { deletedQuotes: ["a"] }), P("p", { quotes: [Q("a"), Q("b")] })).quotes.map((q) => q.id).join() === "b" && !("quotes" in L.mergeProject(P("p", { deletedQuotes: ["a"] }), P("p", { quotes: [Q("a")] }))));
ok("merge: same input twice is stable", (() => { const m = L.mergeProject(two, wait), n = L.mergeProject(m, wait); return eq(m.quotes, n.quotes); })());

/* ----------------------------- 할 일 · KPI ----------------------------- */
const todo = (ps) => L.buildTodo({ projects: ps, inquiries: [], bids: [], orders: [], team: ["박실장"], today: T });
const w1 = todo([{ ...wait, updatedAt: iso("2026-09-08"), costs: { design: 1, material: 1, oem: 0, direct: 0, transport: 0, install: 0, etc: 0 } }]);
ok("todo: sent 7 days ago with no contact → check the reply, and not also 'stale'", w1.some((t) => t.id === "qw-p" && t.why.includes("9.8 보냄") && t.why.includes("7일째")) && !w1.some((t) => t.id.startsWith("stale")));
ok("todo: a call yesterday resets it", !todo([{ ...wait, updatedAt: iso("2026-09-14") }]).some((t) => t.id === "qw-p"));
ok("todo: expired quote says so even if touched recently", todo([{ ...wait, updatedAt: iso("2026-09-14"), quotes: [Q("a", { issued: "2026-08-01", sent: sent("2026-08-01") })] }]).some((t) => t.id === "qw-p" && t.why.includes("지남")));
ok("todo: unsent draft after 2 days, links to the sheet; fresh one stays quiet", todo([P("p", { quotes: [Q("d", { createdAt: iso("2026-09-12") })] })]).some((t) => t.id === "qd-p" && t.href.includes("/ax/quotes/sheet?p=p&q=d")) && !todo([P("p", { quotes: [Q("d")] })]).some((t) => t.id === "qd-p"));
ok("todo: staff still hear about a stalled project whose quote is unfinished", (() => { const ps = [P("p", { updatedAt: iso("2026-09-01"), stageLog: [{ stage: "문의", at: iso("2026-09-01") }], quotes: [Q("d", { createdAt: iso("2026-09-01"), updatedAt: iso("2026-09-01") })] })]; const run = (staff) => L.buildTodo({ projects: ps, inquiries: [], bids: [], orders: [], team: ["박실장"], today: T, staff }).map((t) => t.id).join(); return run(true).includes("stale-p") && !run(true).includes("qd-") && run(false).includes("qd-p") && !run(false).includes("stale"); })());
ok("todo: no amounts in the text", !/원/.test(w1.find((t) => t.id === "qw-p").why));
const lead = (p) => L.kpiNow([p], [], () => null)["quote-lead"];
ok("kpi: lead time ends when the quote was first sent, not when the stage moved", lead(P("p", { stageLog: [{ stage: "문의", at: iso("2026-09-10") }, { stage: "견적", at: iso("2026-09-11") }], quotes: [Q("a", { sent: sent("2026-09-14") }), Q("b", { sent: sent("2026-09-20") })] })) === "4.0일");
ok("kpi: without a quote falls back to the stage; back-dated before the inquiry → 0, never negative", lead(P("p", { stageLog: [{ stage: "문의", at: iso("2026-09-10") }, { stage: "견적", at: iso("2026-09-12") }] })) === "2.0일" && lead(P("p", { quotes: [Q("a", { sent: sent("2026-09-01") })] })) === "0.0일");
const acts = L.projectActivity(P("p", { quotes: [Q("a", { by: "박실장", sent: sent(T, { by: "권유진" }) })] }));
ok("activity: started and sent, with who and how, no amount", acts.some((x) => x.kind === "draft" && x.by === "박실장") && acts.some((x) => x.kind === "quote" && x.by === "권유진" && x.detail.includes("이메일")) && !/5,000|5000/.test(JSON.stringify(acts)));
const late = L.projectActivity(P("p", { stageLog: [], quotes: [Q("a", { createdAt: iso(T), sent: { on: "2026-09-01", at: iso(T), how: "이메일" } })] }));
ok("activity: a back-dated quote counts as use today, not in the week it claims", late.find((x) => x.kind === "quote").at === iso(T) && late.find((x) => x.kind === "quote").title.includes("(9.1)") && L.activeWeeks(late, iso("2026-08-25")) === 1);
ok("kpi: an order that was later archived still counts as won", L.kpiNow([{ fromInquiry: true, stage: "승인", budget: 0 }], [{ id: "a" }, { id: "b" }], () => null, {}, 1, [{ stage: "완료" }])["inquiry-conv"] === "100%");
const ag = L.agenda([{ ...wait, updatedAt: iso("2026-09-08") }], ["박실장"], T);
ok("weekly: waiting quote on the agenda once, without a second 'no activity' line", ag[0].reasons.join().includes("견적 보내고 7일째") && !ag[0].reasons.join().includes("기록 없음"));

/* ------------------------------- 발주서 (v25) ------------------------------- */
const O = (x = {}) => ({ id: "mc-abcx7k2", projectId: "p", item: "채널간판 1식", partner: "대성금속", orderDate: "2026-09-15", due: "2026-09-30", cost: 6200000, status: "발주 전", qc: "-", installLink: "미정", ...x });
ok("order: outside partner gets a 발주서, our own factory a 제작 지시서", L.orderTitle(O()) === "발주서" && L.orderTitle(O({ partner: "화성 공장 (조립 라인)" })) === "제작 지시서" && L.orderTitle(O({ partner: "자체 제작" })) === "제작 지시서");
ok("order no: from the date and the order's own id", L.orderNo(O()) === "PO-260915-X7K2" && L.orderNo(O({ orderDate: "-" })) === "PO-000000-X7K2");
const withQuote = P("p", { quotes: [Q("a", { lines: [line("종합안내사인", 3, 4120000, { spec: "갈바 1200×2100", unit: "개소" }), line("설치비", 1, 6500000), line("디자인·시안비", 1, 500000)] })] });
const gotQ = L.linesFromQuote(withQuote), got = gotQ.text;
ok("order: quote lines come over without a price, and without what we do ourselves", got === "종합안내사인 · 갈바 1200×2100 · 3개소" && gotQ.skipped.join() === "설치비,디자인·시안비", got);
ok("order: products whose names merely contain 시안·디자인·설치 are kept", ["전시안내사인", "임시안내판", "도시안내사인", "디자인 벤치", "설치미술 안내판", "시안내 표지"].every((n) => !L.isService(n)) && ["설치비", "현장 설치비", "디자인·시안비", "디자인비", "시안 제작비", "운반비", "기존 사인 철거비", "현장 실측비"].every((n) => L.isService(n)));
ok("order: a product that comes 'made and installed' is still a product; a fee is a fee whatever is written after it", ["채널간판 제작·설치", "외부간판 제작 및 설치", "간판 설치", "디자인 및 제작", "디자인 비엔날레 안내사인", "설치 비상구 유도사인", "도면 비치대", "외부 간판 설치비 포함", "채널간판 · 시공비 포함"].every((n) => !L.isService(n)) && ["설치비(야간)", "디자인 및 시안비", "디자인비(BI 포함)", "설치비 별도", "현장 설치", "설치·운반 비용", "디자인 시안 제작", "기존 간판 철거", "시공 인건비"].every((n) => L.isService(n)), [["채널간판 제작·설치", "외부간판 제작 및 설치", "간판 설치", "디자인 및 제작", "디자인 비엔날레 안내사인", "설치 비상구 유도사인", "도면 비치대"].filter(L.isService), ["설치비(야간)", "디자인 및 시안비", "디자인비(BI 포함)", "설치비 별도", "현장 설치", "설치·운반 비용", "디자인 시안 제작", "기존 간판 철거", "시공 인건비"].filter((n) => !L.isService(n))].join(" / "));
ok("order: the quote that was sent is used, not a later unfinished draft", (() => { const r = L.linesFromQuote({ quotes: [Q("a", { lines: [line("사인", 5, 1)], sent: sent(T) }), Q("b", { rev: 2, lines: [line("사인", 20, 1)] })] }); return r.text === "사인 · 5EA" && r.rev === 1 && !r.draft && L.linesFromQuote({ quotes: [Q("b", { rev: 2 })] }).draft && L.linesFromQuote({}) === null; })());
const sh = L.orderSheet(O({ detail: got + "\n\n 색상 7540C ", place: "현장 직납" }), withQuote, false), txt = L.orderMessage(sh, O({ memo: "샘플 먼저" }), { name: "㈜샤인디자인", tel: "02-1" });
ok("order message: same facts as the paper; no cost when switched off, never the customer's price", sh.detail.length === 2 && txt.includes("현장: 하남도서관 층별 안내사인") && txt.includes("납품 장소: 현장 직납") && txt.includes("- 색상 7540C") && txt.includes("샘플 먼저") && !/6,200,000|4,120,000|제작비/.test(txt));
ok("order message: cost shown when asked, marked as VAT separate", L.orderMessage(L.orderSheet(O(), withQuote, true), O(), { name: "a", tel: "1" }).includes("제작비: 6,200,000원 (부가세 별도)"));
const S0 = (orders) => L.normalizeState({ dataMode: "real", projects: [], customOrders: orders });
ok("merge: the later edit of an order sheet wins", L.mergeStates(S0([O({ detail: "옛", updatedAt: "2026-09-15T01:00:00Z" })]), S0([O({ detail: "새", updatedAt: "2026-09-15T02:00:00Z" })])).state.customOrders[0].detail === "새" && L.mergeStates(S0([O({ detail: "내 것", updatedAt: "2026-09-15T03:00:00Z" })]), S0([O({ detail: "새", updatedAt: "2026-09-15T02:00:00Z" })])).state.customOrders[0].detail === "내 것");

finish();
