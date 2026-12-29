/* 받을 돈 단위 테스트 (v30).  실행: npm run qa:unit   (자세히: VERBOSE=1) */
process.env.TZ = "Asia/Seoul";
import { loadLib, suite } from "./ts-load.mjs";
const L = await loadLib("bill", "undo", "tomb", "data", "state", "merge", "todo", "schedule", "activity");
const { ok, finish } = suite();
const at = (d, t = "10:00:00") => new Date(`${d}T${t}+09:00`).toISOString();
const T = "2026-09-15";
const P = (id, x = {}) => ({ id, client: "기관" + id, name: "사업 " + id, category: "a", stage: "제작", deadline: "2026-10-01", budget: 30000000, owner: "박실장", risk: "낮음", updatedAt: at("2026-09-14"), stageLog: [{ stage: "승인", at: at("2026-09-01") }], ...x });
const B = (id, amount, x = {}) => ({ id, at: at("2026-09-10"), name: "잔금", amount, ...x });
const Q = (supply, payment = "") => ({ id: "q", no: "n", rev: 1, issued: "2026-08-20", validDays: 30, to: "a", person: "", title: "t", lines: [{ name: "사인", spec: "", qty: 1, unit: "식", price: supply }], discount: 0, vat: "separate", delivery: "", payment, note: "", createdAt: at("2026-08-20"), updatedAt: at("2026-08-20"), sent: { on: "2026-08-20", at: at("2026-08-20"), how: "이메일" } });

ok("total: the sent quote with VAT; an amount changed after it wins; nothing without either", L.contractTotal(P("1", { quotes: [Q(30000000)] })).amount === 33000000 && L.contractTotal(P("1", { quotes: [Q(28000000)] })).amount === 33000000 && L.contractTotal(P("1", { quotes: [Q(28000000)] })).from === "견적금액" && L.contractTotal(P("1", { budget: 0 })) === null);
const pl = (t) => { const p = L.planFromTerms(t); return p && p.map((x) => `${x.name}${x.pct}`).join("/"); };
ok("terms: read from how quotes are actually written", pl("계약 시 30%, 검수 완료 후 70%") === "계약금30/잔금70" && pl("선금 50% / 잔금 50%") === "계약금50/잔금50" && pl("계약금 30%·중도금 40%·잔금 30%") === "계약금30/중도금40/잔금30" && pl("검수 완료 후 일괄") === "일괄100" && pl("계약금 20%, 1차 30%, 2차 30%, 준공 20%") === "계약금20/중도금 1차30/중도금 2차30/잔금20", [pl("계약 시 30%, 검수 완료 후 70%"), pl("계약금 20%, 1차 30%, 2차 30%, 준공 20%")].join(" | "));
ok("terms: when they don't add up to 100 nothing is assumed", pl("계약 시 30%") === null && pl("하자보증 3%, 잔금 100%") === null && pl("납품 후 30일 이내") === null && pl("") === null);
ok("split: adds up to the won, whatever the rounding", [33000000, 10000001, 7, 99999999].every((n) => L.PLANS.every((p) => { const xs = L.splitAmount(n, p); return xs.reduce((s, x) => s + x.amount, 0) === n && xs.every((x) => Number.isInteger(x.amount) && x.amount >= 0); })) && L.splitAmount(33000000, L.PLANS[1]).map((x) => x.amount).join() === "9900000,23100000");
ok("state: late only when a day was promised", L.billState({ due: "2026-09-14" }, T) === "지남" && L.billState({ due: T }, T) === "발행 전" && L.billState({ issued: T }, T) === "입금 대기" && L.billState({}, T) === "발행 전" && L.billState({ due: "2026-01-01", paid: T }, T) === "입금");
const b0 = B("b", 1000, { due: T, issued: T });
ok("paid in part: what came in is closed, the rest stays with its day and invoice", (() => { const r = L.payBill(b0, T, 400, "n", at(T)); return r.length === 2 && r[0].paid === T && r[0].amount === 400 && r[1].id === "n" && r[1].amount === 600 && !r[1].paid && r[1].due === T && r[1].issued === T && r[1].name === "잔금 (나머지)" && L.payBill(r[1], T, 100, "m", at(T))[1].name === "잔금 (나머지)"; })());
ok("paid in full or more: one line; the difference is kept, zero changes nothing", L.payBill(b0, T, 1000, "n", at(T)).length === 1 && !("received" in L.payBill(b0, T, 1000, "n", at(T))[0]) && L.payBill(b0, T, 1100, "n", at(T))[0].received === 1100 && L.payBill(b0, T, 0, "n", at(T))[0] === b0);

const ps = [P("1", { bills: [B("b1", 100, { due: "2026-09-10" }), B("b2", 200, { due: "2026-09-30", issued: T }), B("b3", 400), B("b4", 50, { paid: "2026-09-02" }), B("b5", 60, { paid: "2026-08-02", received: 55 })] }), P("2", { stage: "완료", bills: [B("c1", 800, { due: "2026-11-05" })] })];
const arch = [P("9", { archived: { at: at(T), reason: "끝난 일 정리" }, bills: [B("d1", 1000, { due: "2026-08-01" })] }), P("8", { archived: { at: at(T), reason: "발주 취소" }, bills: [B("e1", 9999, { due: "2026-08-01" })] })];
const rows = L.billRows(ps, arch, T), sum = L.moneySummary(rows, T);
ok("summary: money still owed on a tidied-away job counts; a cancelled order does not", sum.open === 100 + 200 + 400 + 800 + 1000 && sum.late === 1100 && sum.lateN === 2, JSON.stringify(sum));
ok("summary: this month's due, undated, and what came in this month", sum.month === 200 && sum.undated === 400 && sum.got === 50 && sum.gotN === 1);
const flow = L.monthFlow(rows, T, 4);
ok("a cancelled order: what already came in still counts, what was owed does not", (() => { const s = L.moneySummary(L.billRows([], [P("7", { archived: { at: at(T), reason: "발주 취소" }, bills: [B("x", 990, { paid: "2026-09-03" }), B("y", 10, { due: "2026-09-01" })] })], T), T); return s.got === 990 && s.open === 0 && s.lateN === 0; })());
ok("months: due and received by month, past promises left out", flow.map((f) => f.month).join() === "2026-09,2026-10,2026-11,2026-12" && flow[0].due === 200 && flow[0].got === 50 && flow[2].due === 800);
ok("not split yet: approved or later with an amount, nothing else", L.unplanned([P("1"), P("2", { stage: "견적" }), P("3", { budget: 0 }), ps[0]]).map((p) => p.id).join() === "1");

const todo = (x = {}) => L.buildTodo({ projects: ps, archived: arch, inquiries: [], bids: [], orders: [], team: ["박실장"], today: T, ...x }).filter((t) => /^(bill|inv)-/.test(t.id));
ok("to-do: overdue money, a finished job without an invoice, money in without an invoice; staff see none", todo().map((t) => t.id).sort().join() === "bill-b1,bill-d1,inv-b4,inv-b5,inv-c1" && !L.needsInvoice({ stage: "제작" }, B("old", 1, { paid: "2026-05-01" }), T) && !L.needsInvoice({ stage: "완료" }, B("ok", 1, { paid: T, issued: T }), T) && todo({ staff: true }).length === 0);
ok("to-do: no amount in the line that goes into the evidence log", !todo().some((t) => /\d{3,}원|1,000/.test(t.label)));
const ev = L.buildEvents({ projects: ps, orders: [], today: T, money: true });
ok("schedule: money only when asked for, and no amount in the calendar file", ev.some((e) => e.id === "m-b2") && !L.buildEvents({ projects: ps, orders: [], today: T }).some((e) => e.kind === "입금 예정") && !/200|800/.test(L.toIcs(ev.filter((e) => e.kind === "입금 예정"), new Date(at(T)), false).replace(/\d{8}/g, "").replace(/SEQUENCE.*/g, "")));
ok("activity: hidden from staff as a whole line, no amount in it", L.projectActivity(ps[0]).filter((a) => a.kind === "bill").every((a) => a.money && !/\d{3}/.test(a.title)));

const S = (bills, x = {}) => L.normalizeState({ projects: [P("1", { bills, ...x })], updatedAt: at(T) });
const one = (s) => s.projects.find((p) => p.id === "1");
ok("save: broken lines are dropped, broken days are dropped from the line, the rest survives", (() => { const x = one(S([B("ok", 100, { due: "다음달", paid: "2026-09-01", received: "50" }), B("neg", -5), { id: "x" }, null, B("", 5), B("nan", "abc")])).bills; return x.length === 1 && !("due" in x[0]) && x[0].paid === "2026-09-01" && x[0].received === 50 && one(L.normalizeState(JSON.parse(JSON.stringify(S([B("ok", 100)]))))).bills.length === 1; })());
const m = (a, b) => one(L.mergeStates(a, b).state);
const paid = S([B("b", 100, { at: at("2026-09-12"), paid: "2026-09-12" })]), unpaid = S([B("b", 100)]), gone = S([], { deletedBills: ["b"] });
ok("merge: the later change wins both ways; a deleted line does not come back; two phones' lines add up", m(paid, unpaid).bills[0].paid && m(unpaid, paid).bills[0].paid && !m(gone, unpaid).bills && !m(unpaid, gone).bills && m(S([B("a", 1)]), S([B("c", 2)])).bills.length === 2 && L.mergeStates(paid, paid).summary.any === false);
ok("undo: takes back only this step, not a note written meanwhile", (() => { const before = P("1", { bills: [b0] }), after = { ...before, bills: L.payBill(b0, T, 400, "n", at(T)) }, now = { ...after, notes: [{ id: "k", at: at(T), kind: "메모", text: "x" }] }; const r = L.revertChange(before, after, now); return JSON.stringify(r.bills) === JSON.stringify([b0]) && r.notes.length === 1; })());
const msg = L.billMessage({ p: ps[0], b: { ...b0, issued: "2026-09-01", due: "2026-09-10" }, state: "지남", late: 5 }, { name: "㈜샤인디자인", tel: "02-1" });
ok("message: polite, says the invoice day, and doesn't invent an account number", msg.includes("1,000원(부가세 포함)") && msg.includes("2026.09.01에 발행") && msg.includes("지나쳐 주세요") && !msg.includes("계좌"));
const csv = L.billsCsv([{ p: P("1", { client: '=1+1,"가"' }), b: b0, state: "입금 대기", late: 0 }]);
ok("csv: opens in a spreadsheet without running a formula", csv.split("\r\n")[1].startsWith(`"'=1+1,""가"""`) && csv.includes("금액(부가세 포함)"), csv.split("\r\n")[1]);
/* 두 기기에서 같은 프로젝트를 따로 나눴다 — 저절로 지우지 않고, 겹쳤다고 알린다 */
const Q33 = [Q(30000000)];
const plan = (dev, parts, t, edit = (x) => x) => S(L.splitAmount(33000000, parts).map((x, i) => edit({ id: `${dev}${i}`, at: at(T, t), plan: dev, ...x }, i)), { quotes: Q33 });
const paidFirst = (x, i) => (i ? x : { ...x, paid: T, at: at(T, "12:00:00"), paidAt: at(T, "12:00:00") });
const both = (a, b) => [one(L.mergeStates(a, b).state), one(L.mergeStates(b, a).state)], total = (r) => r.reduce((n, b) => n + b.amount, 0);
ok("merge: two sets are both kept and pointed out, payments intact, whichever way round", both(plan("a", L.PLANS[1], "09:00:00", paidFirst), plan("b", L.PLANS[3], "11:00:00")).every((p) => p.bills.length === 5 && p.bills.some((b) => b.paid) && L.billConflict(p)?.kind === "plan" && L.billConflict(p).sets.length === 2) && !L.billConflict(one(plan("a", L.PLANS[1], "09:00:00"))));
ok("conflict: gone once what is left adds up, even with a line from each set; extra work is not a conflict", (() => { const p = both(plan("a", L.PLANS[1], "09:00:00", paidFirst), plan("b", L.PLANS[1], "11:00:00"))[0]; const keep = (ids, more = []) => L.billConflict({ ...p, bills: [...p.bills.filter((b) => ids.includes(b.id)), ...more] }); return keep(["a0", "b1"]) === null && keep(["a0", "a1"], [B("x", 5000000, { name: "추가 공사" })]) === null && keep(["a0", "a1", "b1"]) !== null; })());
ok("merge: undoing a split here does not delete the split made there", both(S(undefined, { deletedBills: ["a0", "a1"], quotes: Q33 }), plan("b", L.PLANS[1], "11:00:00", paidFirst)).every((p) => p.bills.length === 2 && p.bills[0].paid));
const whole = { ...b0, issued: undefined };
const part = (id, t) => S(L.payBill(whole, T, 400, id, at(T, t)));
ok("merge: a payment here and an invoice there on the same line both survive", both(part("ra", "09:00:00"), S([{ ...whole, issued: T, at: at(T, "11:00:00"), issuedAt: at(T, "11:00:00") }])).every((p) => { const x = p.bills.find((b) => b.id === "b"); return x.paid === T && x.amount === 400 && x.issued === T && total(p.bills) === 1000 && !L.billConflict(p); }));
ok("merge: the same part payment noted twice → both remainders kept and pointed out", both(part("ra", "09:00:00"), part("rb", "11:00:00")).every((p) => p.bills.length === 3 && L.billConflict(p)?.kind === "rest" && L.billConflict(p).rows.length === 2));
ok("merge: paid in full there after a part here → the leftover remainder is pointed out", both(part("ra", "09:00:00"), S([L.payBill(whole, T, 1000, "z", at(T, "11:00:00"))[0]])).every((p) => L.receivedOf(p.bills.find((b) => b.id === "b")) === 1000 && L.billConflict(p)?.kind === "rest"));
ok("part payments in a row on one phone are not a conflict", (() => { const r1 = L.payBill(whole, T, 400, "r", at(T, "09:00:00")), r2 = L.payBill(r1[1], T, 100, "rr", at(T, "10:00:00")); return L.billConflict({ bills: [r1[0], ...r2], budget: 0 }) === null && total([r1[0], ...r2]) === 1000; })());
ok("merge: a payment here and a corrected amount there → still paid, and what really came in is kept", both(S([L.payBill(whole, T, 1000, "z", at(T, "09:00:00"))[0]]), S([{ ...whole, amount: 1200, at: at(T, "11:00:00"), amountAt: at(T, "11:00:00") }])).every((p) => p.bills[0].paid === T && p.bills[0].amount === 1200 && L.receivedOf(p.bills[0]) === 1000));
ok("merge: a payment written before this version (no clock on it) isn't lost to an unrelated later edit", both(S([{ ...whole, at: at(T, "10:00:00"), paid: T }]), S([{ ...whole, issued: T, at: at(T, "11:00:00"), issuedAt: at(T, "11:00:00") }])).every((p) => p.bills[0].paid === T && p.bills[0].issued === T));
ok("merge: an invoice issued there for the whole line covers the remainder split off here", both(part("ra", "09:00:00"), S([{ ...whole, issued: T, at: at(T, "11:00:00"), issuedAt: at(T, "11:00:00") }])).every((p) => p.bills.every((b) => b.issued === T)));
/* 지운 표시 — 지운 사람이 본 모습까지만 지운다 */
const two = L.splitAmount(33000000, L.PLANS[1]).flatMap((x, i) => ["a", "b"].map((d) => ({ id: d + i, at: at(T, "09:00:00"), plan: d, ...x }))), kill = (keep) => S(two.filter((b) => b.plan === keep), { quotes: Q33, deletedBills: two.filter((b) => b.plan !== keep).map((b) => L.tomb(b, !!b.paid)) });
ok("tombs: two people each keep the other set → neither is lost, it is asked again, and it settles", (() => { const [p] = both(kill("a"), kill("b")); const again = one(L.mergeStates(S(p.bills, { quotes: Q33, deletedBills: p.deletedBills }), kill("b")).state); return p.bills.length === 4 && L.billConflict(p).kind === "plan" && again.bills.length === 4; })());
ok("tombs: deleting a line doesn't delete a payment the deleter never saw; deleting a paid line knowingly does", (() => { const paidThere = S(two.map((b) => (b.id === "b0" ? { ...b, paid: T, at: at(T, "08:59:00"), paidAt: at(T, "08:59:00") } : b)), { quotes: Q33 }); const knew = S(two.filter((b) => b.id !== "b0"), { quotes: Q33, deletedBills: ["b0|" + at(T, "09:30:00") + "|" + at(T, "09:30:00")] }); return both(kill("a"), paidThere).every((p) => p.bills.some((b) => b.id === "b0" && b.paid) && !p.bills.some((b) => b.id === "b1")) && both(knew, paidThere).every((p) => !p.bills.some((b) => b.id === "b0")); })());
ok("tombs: each keeps a different set, and one of them has a payment on it → both whole sets come back, no balance is lost", (() => { const A = S(two.filter((b) => b.plan === "a").map((b) => (b.id === "a0" ? { ...b, paid: T, at: at(T, "10:00:00"), paidAt: at(T, "10:00:00") } : b)), { quotes: Q33, deletedBills: two.filter((b) => b.plan === "b").map((b) => L.tomb(b, false)) }); return both(A, kill("b")).every((p) => p.bills.length === 4 && p.bills.find((b) => b.id === "a0").paid && L.billConflict(p).kind === "plan"); })());
ok("tombs: two people deleting two different extra lines is just two deletions", (() => { const x = [...L.splitAmount(33000000, L.PLANS[1]).map((y, i) => ({ id: "m" + i, at: at(T, "09:00:00"), plan: "m", ...y })), B("e1", 5, { at: at(T, "09:00:00") }), B("e2", 6, { at: at(T, "09:00:00") })]; const del = (id) => S(x.filter((b) => b.id !== id), { quotes: Q33, deletedBills: [L.tomb(x.find((b) => b.id === id), false)] }); return both(del("e1"), del("e2")).every((p) => p.bills.map((b) => b.id).sort().join() === "m0,m1"); })());
ok("tombs: having once deleted it while paid doesn't mean the later payment was seen", (() => { const old = "b|" + at(T, "10:00:00") + "|" + at(T, "10:00:00"); const A = S([{ ...whole, at: at(T, "10:10:00"), paid: T, paidAt: at(T, "10:10:00") }], { deletedBills: [old] }), C = S(undefined, { deletedBills: L.mergeTombs([old], [L.tomb({ ...whole, at: at(T, "10:20:00") }, false)]) }); return both(A, C).every((p) => p.bills?.[0]?.paid === T); })());
ok("merge: paid in part here, in full there later → the line is whole again, and only the remainder is in question", both(part("ra", "09:00:00"), S([L.payBill(whole, T, 1000, "z", at(T, "11:00:00"))[0]])).every((p) => { const x = p.bills.find((b) => b.id === "b"); return x.amount === 1000 && x.received === undefined && L.billConflict({ ...p, bills: [x] }) === null; }));
ok("merge: an invoice for the whole line reaches a remainder of a remainder", (() => { const r1 = L.payBill(whole, T, 400, "r", at(T, "09:00:00")), r2 = L.payBill(r1[1], T, 100, "rr", at(T, "09:30:00")); return both(S([r1[0], ...r2]), S([{ ...whole, issued: T, at: at(T, "11:00:00"), issuedAt: at(T, "11:00:00") }])).every((p) => p.bills.length === 3 && p.bills.every((b) => b.issued === T)); })());
ok("page: a cancelled order is asked about only when money actually came in twice", (() => { const lost = { at: at(T), reason: "발주 취소" }, f = (bills) => L.conflicted([], [P("7", { quotes: Q33, archived: lost, bills })]).length; return f(two) === 0 && f(two.map((b) => (b.id.endsWith("0") ? { ...b, paid: T } : b))) === 1; })());
ok("tombs: marks written by the previous version (id only) still delete", both(S(two.filter((b) => b.plan === "a"), { quotes: Q33, deletedBills: ["b0", "b1"] }), S(two, { quotes: Q33 })).every((p) => p.bills.length === 2));
ok("resolved by hand: the kept lines become one set, so a bigger contract later is not called a conflict", (() => { const p = L.onePlan({ ...P("1", { quotes: Q33 }), bills: [two.find((b) => b.id === "a0"), two.find((b) => b.id === "b1")] }, at(T, "12:00:00")); return new Set(p.bills.map((b) => b.plan)).size === 1 && L.billConflict({ ...p, bills: p.bills.map((b) => (b.id === "b1" ? { ...b, amount: 40000000 } : b)) }) === null; })());
/* 무작위로 — 두 기기에서 나누고·받고·고치고·지우고·되돌리며 아무 때나 합친다.
   사람이 알고 지우거나 되돌리지 않은 입금은 금액까지 그대로 남고, 양쪽이 같은 모습으로 모이고, 다 사라지는 일은 없다 */
{
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return Math.floor((seed / 0x80000000) * n); };
  let lost = 0, split = 0, moved = 0, wiped = 0, pays = 0; const st = (p) => L.normalizeState({ projects: [p], updatedAt: at(T) });
  for (let round = 0; round < 400; round++) {
    let clock = 0, n = 0; const now = () => new Date(Date.parse(at(T, "08:00:00")) + ++clock * 1000).toISOString();
    const dev = [0, 1].map(() => P("1", { quotes: Q33 })), prev = [null, null], paid = new Map();
    const sync = (i) => { const had = dev.every((p) => p.bills?.length); dev[i] = one(L.mergeStates(st(dev[i]), st(dev[1 - i])).state); prev[i] = null; if (had && !dev[i].bills?.length) wiped++; };
    for (let step = 0; step < 18; step++) {
      const i = rnd(2), p = dev[i], t = now(), open = (p.bills ?? []).filter((b) => !b.paid), b = open[rnd(open.length || 1)], any = p.bills?.[rnd(p.bills?.length || 1)], undoing = [...paid];
      const set = (q) => { prev[i] = { before: p, after: q, paid: undoing }; dev[i] = q; }, put = (f) => set({ ...p, bills: p.bills.flatMap((x) => (x.id === b.id ? f(x) : [x])) });
      const kill = (xs) => { const ids = xs.map((x) => x.id), left = p.bills.filter((x) => !ids.includes(x.id)); set(L.onePlan({ ...p, bills: left.length ? left : undefined, deletedBills: L.mergeTombs(p.deletedBills, xs.map((x) => L.tomb(x, !!x.paid))) }, t)); xs.filter((x) => x.paid).forEach((x) => paid.delete(x.id)); };
      const act = rnd(10), clash = L.billConflict(p);
      if (!p.bills?.length) set({ ...p, bills: L.splitAmount(33000000, L.PLANS[rnd(4)]).map((x) => ({ id: "k" + n++, at: t, plan: `s${step}${i}`, ...x })) });
      else if (act === 0 && b) { put((x) => L.payBill(x, T, x.amount, "", t)); paid.set(b.id, b.amount); pays++; }
      else if (act === 1 && b && b.amount > 10) { const g = 1 + rnd(b.amount - 1); put((x) => L.payBill(x, T, g, "k" + n++, t)); paid.set(b.id, g); pays++; }
      else if (act === 2 && b) put((x) => [{ ...x, issued: T, at: t, issuedAt: t }]);
      else if (act === 3 && b) put((x) => [{ ...x, due: "2026-10-0" + (1 + rnd(9)), at: t }]);
      else if (act === 4 && b) put((x) => [{ ...x, amount: x.amount + 1 + rnd(1000), at: t, amountAt: t }]);
      else if (act === 5 && any && p.bills.length > 1) kill([any]);
      else if (act === 6 && clash) kill(clash.kind === "plan" ? clash.sets.slice(1).flat() : clash.rows.slice(1));
      else if (act === 7 && prev[i]) { const u = prev[i]; dev[i] = L.settleUndo(L.revertChange(u.before, u.after, p), p, t); prev[i] = null; const was = new Map(u.paid); p.bills?.filter((x) => x.paid && !dev[i].bills?.find((y) => y.id === x.id)?.paid).forEach((x) => paid.delete(x.id)); /* 눈앞의 입금을 되돌렸다 = 알고 없앴다 */ dev[i].bills?.filter((x) => x.paid && !p.bills?.find((y) => y.id === x.id)?.paid).forEach((x) => paid.set(x.id, was.get(x.id) ?? x.amount)); /* 되살린 입금 */ }
      else sync(i);
    }
    sync(0); sync(1); sync(0);
    const [x, y] = dev.map((p) => new Map((p.bills ?? []).map((b) => [b.id, JSON.stringify(Object.entries(b).sort())])));
    if (x.size !== y.size || [...x].some(([k, v]) => y.get(k) !== v)) split++;
    if (L.mergeStates(st(dev[0]), st(dev[1])).summary.any) moved++;
    for (const [id] of paid) if (!dev[0].bills?.find((b) => b.id === id)?.paid) lost++;
  }
  ok("merge, 400 random histories: no payment is lost unless someone knowingly removed it, both phones end up the same, it settles, and nothing is ever wiped out", lost === 0 && split === 0 && moved === 0 && wiped === 0 && pays > 1000, `lost ${lost} of ${pays} · different ${split} · unsettled ${moved} · wiped ${wiped}`);
}
/* 되돌리기 → 그 사이 다른 기기가 되돌리기 전 모습을 받아 갔다 */
const beforeU = P("1", { bills: [b0] }), paidU = { ...beforeU, bills: L.payBill(b0, T, 400, "br", at(T, "11:00:00")) };
const undone = L.settleUndo(L.revertChange(beforeU, paidU, paidU), paidU, at(T, "11:00:05"));
const back = m(L.normalizeState({ projects: [undone], updatedAt: at(T) }), L.normalizeState({ projects: [paidU], updatedAt: at(T) }));
ok("undo: a payment taken back does not return from another device", undone.bills.length === 1 && !undone.bills[0].paid && back.bills.length === 1 && !back.bills[0].paid && back.bills[0].amount === 1000, JSON.stringify(back.bills));
const delU = { ...beforeU, bills: undefined, deletedBills: [L.tomb(b0, false)] }, und2 = L.settleUndo(L.revertChange(beforeU, delU, delU), delU, at(T, "12:00:00"));
ok("undo: a line put back after deleting survives the next merge, under its own name", (() => { const r = m(L.normalizeState({ projects: [und2], updatedAt: at(T) }), L.normalizeState({ projects: [delU], updatedAt: at(T) })); return r.bills?.length === 1 && r.bills[0].id === "b" && r.bills[0].amount === 1000; })(), JSON.stringify(und2.bills));
ok("undo: other undos leave the money alone", L.settleUndo(ps[0], ps[0], at(T)) === ps[0]);
finish();
