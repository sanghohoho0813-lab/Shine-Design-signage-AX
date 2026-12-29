/* PILOT 보고서 단위 테스트 (v28).  실행: npm run qa:unit   (자세히: VERBOSE=1) */
process.env.TZ = "Asia/Seoul";
import { loadLib, suite } from "./ts-load.mjs";
const L = await loadLib("report", "activity", "state", "merge", "data");
const { ok, finish } = suite();
const at = (d, t = "10:00:00") => new Date(`${d}T${t}+09:00`).toISOString();
const q = (id, on, x = {}) => ({ id, no: id, rev: 1, issued: on, validDays: 30, to: "a", person: "", title: "t", lines: [], discount: 0, vat: "separate", delivery: "", payment: "", note: "", createdAt: at(on), updatedAt: at(on), sent: { on, at: at(on), how: "이메일", by: "박실장" }, ...x });
const P = (id, x = {}) => ({ id, client: "기관" + id, name: "n", category: "a", stage: "견적", deadline: "미정", budget: 0, owner: "박실장", risk: "낮음", stageLog: [{ stage: "문의", at: at("2026-08-20"), by: "박실장" }], ...x });
const ps = [
  P("1", { quotes: [q("a", "2026-09-04"), q("b", "2026-09-10")], stageLog: [{ stage: "문의", at: at("2026-09-02"), by: "박실장" }], photos: [{ id: "ph-1", at: at("2026-09-05"), taken: at("2026-09-05"), kind: "현장", w: 1, h: 1 }] }),
  P("2", { quotes: [q("c", "2026-09-12")], stageLog: [{ stage: "문의", at: at("2026-09-06"), by: "이팀장" }], costs: { design: 1, material: 0, oem: 0, direct: 0, transport: 0, install: 0, etc: 0 } }),
  P("3", { quotes: [q("old", "2026-08-10")], stageLog: [{ stage: "문의", at: at("2026-08-01") }] }), // PILOT 전에 보낸 것
];
const run = (o = {}) => L.buildReport({ projects: ps, activity: ps.flatMap(L.projectActivity), reviews: [], baselines: [], since: at("2026-09-01"), today: "2026-09-15", ...o });
const r = run();
ok("only what happened after the pilot started is counted", r.counts.quotes === 3 && r.counts.photos === 1 && r.counts.created === 2 && r.days === 15);
ok("lead time: first quote per project, inside the period, with the number of cases", r.lead.n === 2 && r.lead.avg === 4 && r.lead.min === 2 && r.lead.max === 6, JSON.stringify(r.lead));
ok("weeks run from the starting Monday to this one, none skipped", r.weeks.map((w) => w.monday).join() === "2026-08-31,2026-09-07,2026-09-14" && r.weeks[2].stats.days === 0);
ok("people and days used", r.people[0].name === "박실장" && r.people.some((p) => p.name === "이팀장") && r.usedDays === 6, `${r.usedDays} ${JSON.stringify(r.people)}`);
ok("cautions: too short, no baseline, few cases, missing costs — all said", r.cautions.some((c) => c.includes("4주를 채우지")) && r.cautions.some((c) => c.includes("Baseline이 없습니다")) && r.cautions.some((c) => c.includes("잰 건이 2건")) && r.cautions.some((c) => c.includes("3건 중 1건")) && !r.enough);
ok("cautions: the browser-only limit is always there", run({ projects: [], activity: [] }).cautions.at(-1).includes("이 기기에 저장된"));
const base = (d, stage) => ({ at: at(d), stage, values: { "quote-lead": d } });
ok("baseline: the first one taken in the pilot, never a demo snapshot", run({ baselines: [base("2026-09-10", "PILOT"), base("2026-09-03", "PILOT"), base("2026-08-30", "DEMO")] }).baseline.values["quote-lead"] === "2026-09-03" && run({ baselines: [base("2026-08-30", "DEMO")] }).baseline === null);
const rv = (week, rate) => ({ week, at: at(week), decision: "x", stage: "PILOT", use: { days: 1, handled: 1, rate, notes: 0 }, values: {} });
ok("handled rate: average of reviewed weeks; under 30% it calls for a redesign", run({ reviews: [rv("2026-08-31", 20), rv("2026-09-07", 30)] }).rate === 25 && run({ reviews: [rv("2026-08-31", 20)] }).cautions.some((c) => c.includes("30%에 못 미칩니다")) && run({ reviews: [rv("2026-08-31", null)] }).rate === null);
ok("no improvement percentage anywhere", !/개선|향상|단축|증가율/.test(JSON.stringify(r)));
/* 리뷰에서 나온 것 (v28) */
const spam = P("x", { archived: { at: at("2026-09-05"), reason: "스팸·광고" }, stageLog: [{ stage: "문의", at: at("2026-09-03") }], quotes: [q("sp", "2026-09-04")] });
ok("spam and duplicates are not work: not in counts, lead time or missing costs", (() => { const z = run({ projects: [...ps, spam], activity: [...ps, spam].flatMap(L.projectActivity) }); return z.counts.created === r.counts.created && z.counts.quotes === r.counts.quotes && z.lead.n === r.lead.n && z.cautions.some((c) => c.includes("3건 중 1건")); })());
ok("a rehearsal on the morning of the start day is not counted", (() => { const act = [{ at: at("2026-09-01", "09:00:00"), kind: "action", title: "시연", taskId: "t1", by: "박실장" }, { at: at("2026-09-01", "16:00:00"), kind: "action", title: "실제", taskId: "t2", by: "박실장" }]; const z = run({ projects: [], activity: act, since: at("2026-09-01", "15:00:00") }); return z.counts.handled === 1 && z.usedDays === 1 && run({ projects: [], activity: [act[0]], since: at("2026-09-01", "15:00:00") }).activeWeeks === 0; })());
ok("baseline: one taken before the pilot started may hold demo numbers — not used", run({ baselines: [base("2026-08-30", "PILOT"), base("2026-09-08", "PILOT")] }).baseline.values["quote-lead"] === "2026-09-08");
ok("more than a year in, the latest weeks are still there", (() => { const z = run({ projects: [], since: at("2025-07-01"), activity: [{ at: at("2026-09-14"), kind: "action", title: "a", taskId: "t", by: "박실장" }] }); return z.weeks.length === 64 && z.weeks.at(-1).monday === "2026-09-14" && z.counts.handled === 1; })());
const S = (n, u) => L.normalizeState({ projects: [], reportNote: n, updatedAt: at(u) });
const N = (a, b) => L.mergeStates(a, b).state.reportNote;
ok("notes: from old files, a teammate's words only fill what I left blank", (() => { const m = N(S({ good: "내 것", bad: "", next: "옛" }, "2026-09-10"), S({ good: "", bad: "상대", next: "새" }, "2026-09-11")); return m.good === "내 것" && m.bad === "상대" && m.next === "옛" && L.normalizeState({ projects: [] }).reportNote.good === ""; })());
const mine = S({ good: "새로 쓴 글", bad: "", next: "v1", at: { good: at("2026-09-07"), bad: at("2026-09-07") } }, "2026-09-07"), theirs = S({ good: "v1", bad: "지운 글", next: "v1", at: { good: at("2026-09-01"), bad: at("2026-09-01") } }, "2026-09-08");
ok("notes: a file saved later for another reason does not bring back older words, nor what was deleted", [N(mine, theirs), N(theirs, mine)].every((m) => m.good === "새로 쓴 글" && m.bad === "" && m.next === "v1") && L.mergeStates(L.mergeStates(mine, theirs).state, theirs).summary.any === false);
finish();
