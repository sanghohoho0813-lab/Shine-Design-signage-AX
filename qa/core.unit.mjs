/* 핵심 규칙 단위 테스트 (v20) — 저장 형식 정규화 · 합치기 · 오늘 할 일 · 활동 기록 · 날짜.
   실행: npm run qa:unit   (자세히: VERBOSE=1) */
process.env.TZ = "Asia/Seoul"; // 하루가 밀리는 버그는 UTC보다 빠른 시간대에서만 보인다
import { loadLib, suite } from "./ts-load.mjs";
const L = await loadLib("date", "state", "merge", "todo", "activity", "evidence", "data");
const { ok, finish } = suite();
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clone = (x) => JSON.parse(JSON.stringify(x));

/* ------------------------------- 날짜 ------------------------------- */
const am8 = new Date("2026-09-15T08:00:00+09:00"); // UTC로는 9월 14일 23시
ok("date: 8am KST is today, not yesterday (UTC bug)", L.localDate(am8) === "2026-09-15" && am8.toISOString().slice(0, 10) === "2026-09-14");
ok("date: dayOf converts ISO to local day, keeps plain dates", L.dayOf("2026-09-14T23:00:00.000Z") === "2026-09-15" && L.dayOf("2026-09-14") === "2026-09-14" && L.dayOf("x") === "");
ok("date: addDays across month/year", L.addDays("2026-12-31", 1) === "2027-01-01" && L.addDays("2026-03-01", -1) === "2026-02-28");
ok("date: daysBetween", L.daysBetween("2026-09-15", "2026-09-18") === 3 && L.daysBetween("2026-09-15", "2026-09-10") === -5);
ok("date: mondayOf — Sunday belongs to the week before", L.mondayOf("2026-09-15") === "2026-09-14" && L.mondayOf("2026-09-14") === "2026-09-14" && L.mondayOf("2026-09-20") === "2026-09-14");
ok("date: dday labels", L.dday("2026-09-15", "2026-09-15").label === "D-Day" && L.dday("2026-09-10", "2026-09-15").label === "D+5" && L.dday("2026-09-18", "2026-09-15").label === "D-3" && L.dday("미정") === null);

/* ------------------------------ 정규화 ------------------------------ */
const D = L.defaultState();
ok("state: serialize → normalize is lossless", eq(L.normalizeState(JSON.parse(L.serializeState(D))), D));
ok("state: junk input rejected", L.normalizeState(null) === null && L.normalizeState([]) === null && L.normalizeState("x") === null);
const partial = L.normalizeState({ projects: [{ id: "pc-1", client: "A" }, { nope: 1 }, null, { id: "pc-1", client: "dup" }] });
ok("state: half-broken projects repaired, invalid and duplicate rows dropped", partial.projects.length === 1 && partial.projects[0].name === "이름 없는 프로젝트" && partial.projects[0].stage === "문의" && partial.projects[0].budget === 0 && partial.projects[0].owner === "미배정");
const weird = L.normalizeProject({ id: "x", client: "A", name: "B", stage: "없는단계", risk: "??", budget: "abc", costs: { design: "5", material: -3 }, notes: "문자열", stageLog: [{ at: 1 }, { at: "2026-09-01T00:00:00Z", stage: "문의" }], archived: true });
ok("state: wrong types coerced to safe values", weird.stage === "문의" && weird.risk === "낮음" && weird.budget === 0 && weird.costs.design === 5 && weird.costs.material === 0 && weird.costs.etc === 0 && !("notes" in weird) && weird.stageLog.length === 1 && !("archived" in weird));
ok("state: unknown project fields survive (forward compatible)", L.normalizeProject({ id: "x", future: { a: 1 } }).future.a === 1);
ok("state: legacy doneActions → actionStates", L.normalizeState({ projects: [], doneActions: ["risk-p1"] }).actionStates["risk-p1"].state === "done");
ok("state: missing projects = seed, empty array stays empty", L.normalizeState({}).projects.length === D.projects.length && L.normalizeState({ projects: [] }).projects.length === 0);
ok("state: bad enums fall back", (() => { const s = L.normalizeState({ projects: [], role: "god", fontScale: "zz", dataMode: 1, deliveryStage: "X", pilotStartedAt: "not a date", team: ["  ", ""] }); return s.role === "ceo" && s.fontScale === "md" && s.dataMode === "demo" && s.deliveryStage === "DEMO" && s.pilotStartedAt === null && s.team.length === 3; })());
const oldSeed = clone(D.projects).map((p) => ({ ...p, deadline: "2020-01-01" }));
oldSeed[1].deadlineLog = [{ from: "a", to: "2020-01-01", reason: "r", at: "2020-01-01T00:00:00Z" }];
const re = L.normalizeState({ projects: oldSeed }).projects;
ok("state: untouched demo seeds get fresh dates, edited ones don't", re[0].deadline === D.projects[0].deadline && re[1].deadline === "2020-01-01");
ok("backup: only our files accepted", L.parseBackup("{}") === null && L.parseBackup("not json") === null && L.parseBackup('{"projects":[]}') !== null);

/* ------------------------------ 합치기 ------------------------------ */
const P = (id, extra = {}) => ({ id, client: "C" + id, name: "N" + id, category: "x", stage: "문의", deadline: "2026-10-01", budget: 0, owner: "박실장", risk: "낮음", updatedAt: "2026-09-10T00:00:00Z", stageLog: [{ stage: "문의", at: "2026-09-10T00:00:00Z" }], ...extra });
const S = (projects, extra = {}) => ({ ...L.defaultState(), projects, ...extra });
const base = P("pc-1");
const mine = S([{ ...base, stage: "견적", updatedAt: "2026-09-12T00:00:00Z", stageLog: [...base.stageLog, { stage: "견적", at: "2026-09-12T00:00:00Z", by: "권유진" }], notes: [{ id: "n1", at: "2026-09-12T01:00:00Z", kind: "통화", text: "내 메모" }] }, P("pc-2")]);
const theirs = S([{ ...base, stage: "디자인", budget: 100, contact: { phone: "010" }, updatedAt: "2026-09-11T00:00:00Z", stageLog: [...base.stageLog, { stage: "디자인", at: "2026-09-11T00:00:00Z", by: "박실장" }], notes: [{ id: "n2", at: "2026-09-11T01:00:00Z", kind: "현장", text: "실장 메모" }] }, P("pc-3")], { team: ["박실장", "새사람"], theme: "deep-teal", me: "박실장" });
const r = L.mergeStates(mine, theirs);
const m1 = r.state.projects.find((p) => p.id === "pc-1");
ok("merge: newer side wins for values", m1.stage === "견적" && m1.budget === 0);
ok("merge: both histories kept, in time order", eq(m1.stageLog.map((l) => l.stage), ["문의", "디자인", "견적"]) && eq(m1.notes.map((n) => n.text), ["실장 메모", "내 메모"]));
ok("merge: info only the other side has is kept", m1.contact?.phone === "010");
ok("merge: union of projects", r.state.projects.length === 3 && r.summary.added.length === 1 && r.summary.updated.length === 1 && r.summary.notes === 1);
ok("merge: personal settings stay mine, team unioned", r.state.theme === "shine" && r.state.me === null && r.state.team.includes("새사람") && r.state.team[0] === "권유진");
const chg = (field, from, to, d, by) => ({ at: `2026-09-${d}T00:00:00Z`, field, from, to, by });
const f1 = L.mergeProject(
  { ...base, stage: "견적", owner: "박실장", updatedAt: "2026-09-12T00:00:00Z", stageLog: [...base.stageLog, { stage: "견적", at: "2026-09-12T00:00:00Z" }] },
  { ...base, budget: 4500, owner: "이팀장", deadline: "2026-11-01", updatedAt: "2026-09-11T00:00:00Z", changeLog: [chg("견적금액", "없음", "4500", 11), chg("담당", "박실장", "이팀장", 11)], deadlineLog: [{ from: "2026-10-01", to: "2026-11-01", reason: "r", at: "2026-09-11T00:00:00Z" }] },
);
ok("merge: field by field — my stage move and their price/owner/deadline edits all survive", f1.stage === "견적" && f1.budget === 4500 && f1.owner === "이팀장" && f1.deadline === "2026-11-01");
const f2 = L.mergeProject({ ...base, risk: "낮음", updatedAt: "2026-09-14T00:00:00Z", changeLog: [chg("리스크", "높음", "낮음", 14)] }, { ...base, risk: "높음", riskNote: "지연", updatedAt: "2026-09-13T00:00:00Z", changeLog: [chg("리스크", "낮음", "높음", 13)] });
ok("merge: both changed the same field → later one", f2.risk === "낮음" && f2.changeLog.length === 2);
const again = L.mergeStates(r.state, theirs);
ok("merge: idempotent — second merge changes nothing", !again.summary.any && eq(again.state.projects, r.state.projects), JSON.stringify(again.summary));
const rev = L.mergeStates(theirs, mine).state.projects.find((p) => p.id === "pc-1");
ok("merge: same result whichever side merges", rev.stage === m1.stage && eq(rev.stageLog, m1.stageLog) && eq(rev.notes, m1.notes));
ok("merge: with itself is a no-op", !L.mergeStates(mine, clone(mine)).summary.any);
ok("merge: permanently deleted projects don't come back", !L.mergeStates(S([], { deletedIds: ["pc-3"] }), theirs).state.projects.some((p) => p.id === "pc-3"));
const arch = L.mergeStates(S([base]), S([{ ...base, archived: { at: "2026-09-13T00:00:00Z", reason: "중복 등록" }, updatedAt: "2026-09-13T00:00:00Z" }]));
ok("merge: archive on the other device carries over", !!arch.state.projects[0].archived);
const unarch = L.mergeStates(S([{ ...base, archived: { at: "2026-09-11T00:00:00Z", reason: "x" }, updatedAt: "2026-09-11T00:00:00Z" }]), S([{ ...base, updatedAt: "2026-09-14T00:00:00Z" }]));
ok("merge: later restore beats earlier archive", !unarch.state.projects[0].archived);
ok("merge: same client+name with different ids flagged as twins", L.mergeStates(S([P("pc-a", { client: "하남시", name: "안내" })]), S([P("pc-b", { client: "하남시", name: "안내" })])).summary.twins.length === 1);
ok("merge: v19 records without updatedAt fall back to log time", L.lastTouched({ ...base, updatedAt: undefined }) === "2026-09-10T00:00:00Z");
const bidA = S([], { bidStates: { b: { status: "준비", log: [{ status: "준비", at: "2026-09-01T00:00:00Z" }] } }, bidChecks: { b: { x: true, y: false } }, actionStates: { a: { state: "done", at: "2026-09-02T00:00:00Z" } } });
const bidB = S([], { bidStates: { b: { status: "결과대기", result: "낙찰", log: [{ status: "낙찰", at: "2026-09-05T00:00:00Z" }] } }, bidChecks: { b: { y: true } }, actionStates: { a: { state: "todo", at: "2026-09-01T00:00:00Z" } } });
const bm = L.mergeStates(bidA, bidB).state;
ok("merge: bids — latest result, both logs, checks OR-ed; actions — latest", bm.bidStates.b.result === "낙찰" && bm.bidStates.b.log.length === 2 && bm.bidChecks.b.x && bm.bidChecks.b.y && bm.actionStates.a.state === "done");
ok("merge: inputs are not mutated", mine.projects[0].notes.length === 1 && theirs.projects[0].stageLog.length === 2);

/* ----------------------------- 오늘 할 일 ----------------------------- */
const T = "2026-09-15";
const at = (day, h = "10:00:00") => new Date(`${day}T${h}+09:00`).toISOString();
const rec = (state, day) => ({ state, at: at(day) });
ok("todo: done today stays done, reopens tomorrow if still true", L.effectiveState(rec("done", T), T).state === "done" && L.effectiveState(rec("done", "2026-09-14"), T).state === "todo" && L.effectiveState(rec("done", "2026-09-14"), T).reopened);
ok("todo: hold 3 days, skip 14 days, doing never expires", L.effectiveState(rec("hold", "2026-09-13"), T).state === "hold" && L.effectiveState(rec("hold", "2026-09-12"), T).state === "todo" && L.effectiveState(rec("skip", "2026-09-02"), T).state === "skip" && L.effectiveState(rec("skip", "2026-09-01"), T).state === "todo" && L.effectiveState(rec("doing", "2026-01-01"), T).state === "doing");
ok("todo: late-night handling counts as that day (local, not UTC)", L.effectiveState({ state: "done", at: at(T, "00:30:00") }, T).state === "done");
const build = (projects, extra = {}) => L.buildTodo({ projects, inquiries: [], bids: [], orders: [], team: ["박실장"], today: T, ...extra }).map((t) => t.id);
const quiet = P("q", { updatedAt: at("2026-09-08"), stageLog: [{ stage: "문의", at: at("2026-09-08") }] });
ok("todo: quiet for 7 days → 진행 확인", build([quiet]).includes("stale-q") && !build([{ ...quiet, updatedAt: at("2026-09-09") }]).includes("stale-q"));
ok("todo: a note resets the quiet clock", !build([{ ...quiet, notes: [{ id: "n", at: at("2026-09-14"), kind: "통화", text: "x" }] }]).includes("stale-q"));
ok("todo: no timestamps (demo seed) → no guess", !build([P("s", { updatedAt: undefined, stageLog: undefined })]).some((i) => i.startsWith("stale")));
ok("todo: overdue project isn't listed twice as stale", (() => { const ids = build([{ ...quiet, deadline: "2026-09-01" }]); return ids.includes("late-q") && !ids.includes("stale-q"); })());
const fin = P("d", { stage: "완료", stageLog: [{ stage: "완료", at: at("2026-09-10") }], closeout: { "납품 확인서": at(T) } });
ok("todo: completed but documents missing → 증빙, stops after 30 days or when complete", build([fin]).includes("doc-d") && !build([{ ...fin, stageLog: [{ stage: "완료", at: at("2026-08-01") }] }]).includes("doc-d") && !build([{ ...fin, closeout: Object.fromEntries(L.CLOSEOUT_DOCS.map((d) => [d, at(T)])) }]).includes("doc-d"));
const bk = (lastBackupAt, since = null, real = true) => build([P("z", { updatedAt: at(T) })], { backup: { real, lastBackupAt, since } }).filter((i) => i.startsWith("backup"));
ok("todo: backup reminder — after 7 days, weekly new id, never in demo mode", bk(at("2026-09-08")).length === 1 && bk(at("2026-09-09")).length === 0 && bk(null, at("2026-09-14")).length === 0 && bk(null).length === 1 && bk(null, null, false).length === 0);
ok("todo: zero budget doesn't divide by zero", !build([P("m", { budget: 0, costs: { design: 1, material: 0, oem: 0, direct: 0, transport: 0, install: 0, etc: 0 } })]).includes("mg-m"));

/* --------------------------- 활동 · 증빙 --------------------------- */
const act = L.projectActivity(P("t", { stageLog: [{ stage: "문의", at: at("2026-09-01") }, { stage: "디자인", at: at("2026-09-02"), by: "이팀장" }, { stage: "문의", at: at("2026-09-03"), back: true, reason: "시안 재요청" }, { stage: "완료", at: at("2026-09-04") }], notes: [{ id: "n", at: at("2026-09-05"), kind: "통화", text: "010-1234-5678로 다시 연락" }] }));
ok("activity: create / stage / back / done / note recognised", eq(act.map((a) => a.kind), ["create", "stage", "back", "done", "note"]) && act[1].by === "이팀장" && act[2].detail === "시안 재요청");
const ev = L.buildEvidence({ projects: [P("t", { notes: [{ id: "n", at: at(T), kind: "통화", text: "010-1234-5678" }] })], orders: [], inquiries: [], baselines: [], bidStates: {}, bidName: (x) => x, actionStates: { "risk-p1": rec("done", T), "qc-m1": rec("done", T) }, actionLog: [{ id: "risk-p1", label: "하남시 일정 확인", state: "done", at: at("2026-09-08") }, { id: "risk-p1", label: "하남시 일정 확인", state: "done", at: at(T) }] });
ok("evidence: note text (phone numbers) never exported", !JSON.stringify(ev).includes("1234") && ev.some((e) => e.note.includes("통화 기록")));
ok("evidence: weekly repeats of the same task are both kept", ev.filter((e) => e.note.includes("하남시 일정 확인 → 완료")).length === 2);
ok("evidence: pre-v20 action records still appear", ev.some((e) => e.note.startsWith("검수 m1")));
const csv = L.evidenceCsv([{ type: "ACTION", at: "x", note: '=HYPERLINK("http://evil")' }], []);
ok("evidence CSV: spreadsheet formulas neutralised, quotes escaped", csv.includes(`"'=HYPERLINK(""http://evil"")"`), csv.split("\n")[1]);

finish();
