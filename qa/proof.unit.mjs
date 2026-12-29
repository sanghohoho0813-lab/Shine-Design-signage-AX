/* 시안·승인 단위 테스트 (v32).  실행: npm run qa:unit   (자세히: VERBOSE=1) */
process.env.TZ = "Asia/Seoul";
import { loadLib, suite } from "./ts-load.mjs";
const L = await loadLib("proof", "data", "state", "merge", "todo", "activity", "evidence", "undo", "tomb", "order", "weekly", "note");
const { ok, finish } = suite();
const at = (d, t = "10:00:00") => new Date(`${d}T${t}+09:00`).toISOString();
const T = "2026-09-15";
const F = (rev, on, x = {}) => ({ id: `pf-1-${rev}`, at: at(on), made: at(on), rev, on, how: "카톡·문자", ...x });
const ans = (okay, on, x = {}) => ({ ok: okay, on, at: at(on), ...x });
const P = (proofs, x = {}) => ({ id: "1", client: "하남도서관", name: "안내사인", category: "a", stage: "디자인", deadline: "2026-10-20", budget: 0, owner: "이팀장", risk: "낮음", updatedAt: at("2026-09-14"), stageLog: [{ stage: "디자인", at: at("2026-09-01") }], ...(proofs ? { proofs } : {}), ...x });

ok("whose turn: the customer after sending, us after a change request, nobody once approved or installed", L.proofWait(P([F(1, "2026-09-11")]), T).turn === "고객" && L.proofWait(P([F(1, "2026-09-11")]), T).days === 4 && L.proofWait(P([F(1, "2026-09-01", { answer: ans(false, "2026-09-10") })]), T).turn === "우리" && L.proofWait(P([F(1, "2026-09-01", { answer: ans(false, "2026-09-10") })]), T).days === 5 && L.proofWait(P([F(1, "2026-09-01", { answer: ans(true, "2026-09-10") })]), T) === null && L.proofWait(P([F(1, "2026-09-01")], { stage: "설치" }), T) === null && L.proofWait(P(), T) === null);
const three = P([F(1, "2026-09-01", { answer: ans(true, "2026-09-02", { who: "김주무관" }) }), F(2, "2026-09-12")]);
ok("approved: the highest approved round; a newer one under review is said out loud", L.approvedProof(three).rev === 1 && L.proofGate(three).line === "1차 (2026.09.02 승인)" && L.proofGate(three).warn.includes("2차") && L.proofGate(three).warn.includes("승인본은 1차"));
ok("gate: silent for projects that don't record proofs; warns when nothing is approved", L.proofGate(P()).warn === null && L.proofGate(undefined).warn === null && L.proofGate(P([F(1, T)])).warn.includes("승인된 시안이 아직 없습니다") && L.proofGate(P([F(1, T, { answer: ans(true, T) })])).warn === null);
const o = { id: "mc-1", projectId: "1", item: "채널간판", partner: "대성금속", orderDate: T, due: "2026-09-30", cost: 1000, status: "발주 전", qc: "-", installLink: "미정" };
ok("order sheet: says which proof was approved, on paper and in the message; nothing when there is none", L.orderMessage(L.orderSheet(o, three, false), o, { name: "a", tel: "1" }).includes("승인 시안: 1차 (2026.09.02 승인)") && !L.orderMessage(L.orderSheet(o, P([F(1, T)]), false), o, { name: "a", tel: "1" }).includes("승인 시안"));

const todo = (p, today = T) => L.buildTodo({ projects: [p], inquiries: [], bids: [], orders: [], team: ["이팀장"], today });
ok("to-do: after three days, once, and pointing at the proof", (() => { const t = todo(P([F(1, "2026-09-12")])); const x = t.find((i) => i.id === "pf-pf-1-1"); return x && x.href.endsWith("&view=proof") && x.why.includes("3일째 답 없음") && !todo(P([F(1, "2026-09-13")])).some((i) => i.id.startsWith("pf-")); })());
ok("to-do: a change request nobody acted on; not both at once, and no 'stalled' line beside it", (() => { const t = todo(P([F(1, "2026-08-30", { answer: ans(false, "2026-09-01") })], { updatedAt: at("2026-09-01") })); return t.some((i) => i.id.startsWith("pr-")) && !t.some((i) => i.id.startsWith("pf-") || i.id.startsWith("stale-")); })());
ok("to-do: quiet when a day to look again is set", !todo(P([F(1, "2026-09-01")], { notes: [{ id: "n", at: at("2026-09-05"), kind: "통화", text: "국장 휴가", due: "2026-09-21" }] })).some((i) => /^p[fr]-/.test(i.id)));
ok("weekly: on the agenda with the days", L.agenda([P([F(2, "2026-09-10")])], ["이팀장"], T)[0].reasons.join().includes("2차 시안 보내고 5일째 답 없음"));

const acts = L.projectActivity(P([F(1, "2026-09-01", { note: "네이비로", made: at("2026-09-03"), answer: ans(true, "2026-09-02", { at: at("2026-09-03", "11:00:00"), who: "김주무관", note: "문구만 변경" }) })])).filter((a) => a.kind === "proof");
ok("history: written when it was recorded, both sending and answer", acts.length === 2 && acts[0].at === at("2026-09-03") && acts[1].title === "시안 1차 승인 (9.2)" && acts[1].detail.includes("김주무관"));
const ev = L.buildEvidence({ projects: [P([F(1, "2026-09-01", { note: "비밀 문구", answer: ans(true, "2026-09-02", { who: "김주무관" }) })])], orders: [], inquiries: [], actionLog: [], actionStates: {}, bidStates: {}, bidName: (x) => x, baselines: [] });
ok("evidence: that it was approved, never by whom or what was said", ev.some((e) => e.note.includes("시안 1차 승인")) && !JSON.stringify(ev).includes("김주무관") && !JSON.stringify(ev).includes("비밀 문구"));

const S = (proofs, x = {}) => L.normalizeState({ projects: [P(proofs, x)], updatedAt: at(T) });
const one = (s) => s.projects.find((p) => p.id === "1"), m = (a, b) => one(L.mergeStates(a, b).state).proofs;
ok("save: broken rounds are dropped, a broken answer drops only the answer", (() => { const x = one(S([F(1, "2026-09-01", { answer: { ok: true, on: "어제" } }), { id: "x", rev: 0, on: T }, { rev: 1 }, null, F(2, T, { on: "내일" })])).proofs; return x.length === 1 && !x[0].answer; })());
const sent = F(1, "2026-09-01"), done = F(1, "2026-09-01", { at: at("2026-09-05"), answer: ans(true, "2026-09-05") });
ok("merge: an answer recorded on one phone reaches the other; the same round written twice is one line; deleted stays deleted", [m(S([sent]), S([done])), m(S([done]), S([sent]))].every((r) => r.length === 1 && r[0].answer.ok) && m(S([sent, F(2, "2026-09-08")]), S([done])).length === 2 && !m(S(undefined, { deletedProofs: ["pf-1-1"] }), S([sent])));
/* 두 기기에서 같은 차수를 따로 적었다 — 둘 다 두고 알린다. 승인은 사라지지 않는다 */
const dA = S([F(1, "2026-09-05", { id: "pf-a", at: at("2026-09-08"), note: "3안" })]), dB = S([F(1, "2026-09-06", { id: "pf-b", at: at("2026-09-06"), answer: ans(true, "2026-09-07", { who: "김주무관" }) })]);
ok("merge: the same round noted on two phones → both lines, and the round reads as approved, not as waiting", [m(dA, dB), m(dB, dA)].every((r) => { const p = P(r); return r.length === 2 && L.twinRevs(p).join() === "1" && L.lastProof(p).id === "pf-b" && L.proofWait(p, T) === null && L.proofGate(p).warn === null && L.nextRev(p) === 2; }));
ok("merge: an answer recorded later on the other phone still arrives", (() => { const ab = L.mergeStates(S([sent]), S([F(1, "2026-09-02", { id: "pf-b" })])).state; const later = S([F(1, "2026-09-02", { id: "pf-b", at: at("2026-09-12"), answer: ans(true, "2026-09-12") })]); return one(L.mergeStates(ab, later).state).proofs.some((x) => x.id === "pf-b" && x.answer?.ok); })());
ok("tombs: each phone deletes the other line of a doubled round → the approval is not lost", (() => { const A = F(1, "2026-09-05", { id: "pf-a" }), C = F(1, "2026-09-06", { id: "pf-b", answer: ans(true, "2026-09-07") }); const r = m(S([A], { deletedProofs: [L.tomb(C, true)] }), S([C], { deletedProofs: [L.tomb(A, false)] })); return r.length === 2 && L.approvedProof(P(r)).id === "pf-b"; })());
ok("tombs: deleting a waiting line doesn't delete an answer that arrived elsewhere", (() => { const w = F(1, "2026-09-05", { id: "pf-a" }); return m(S(undefined, { deletedProofs: [L.tomb({ ...w, at: at("2026-09-09") }, false)] }), S([{ ...w, at: at("2026-09-08"), answer: ans(true, "2026-09-08") }]))?.[0].answer.ok === true; })());
ok("merge: settles", (() => { const ab = L.mergeStates(dA, dB).state, ba = L.mergeStates(dB, ab).state; return !L.mergeStates(ab, ba).summary.any; })());
ok("merge: a round undone here does not delete the one recorded there", m(S(undefined, { deletedProofs: ["pf-a"] }), dB)[0].answer.ok);
ok("undo: an answer taken back doesn't return from another device", (() => { const b = P([sent]), a = P([done]); const u = L.settleUndo(L.revertChange(b, a, a), a, at("2026-09-05", "10:00:05")); return !u.proofs[0].answer && !m(L.normalizeState({ projects: [u], updatedAt: at(T) }), S([done]))[0].answer; })());
const msg = L.proofMessage({ name: "안내사인" }, { rev: 2, note: "바탕을 네이비로" }, { name: "㈜샤인디자인", tel: "02-1" });
ok("message: what changed, what to reply, and what happens after approval", msg.includes("2차 시안") && msg.includes("■ 이번에 바뀐 점") && msg.includes("'승인'이라고") && msg.includes("바꾸기 어려울") && !L.proofMessage({ name: "a" }, { rev: 1, note: "x" }, { name: "b", tel: "1" }, true).includes("바뀐 점"));
finish();
