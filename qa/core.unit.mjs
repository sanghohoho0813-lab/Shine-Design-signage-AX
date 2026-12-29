/* 핵심 규칙 단위 테스트 (v20) — 저장 형식 정규화 · 합치기 · 오늘 할 일 · 활동 기록 · 날짜.
   실행: npm run qa:unit   (자세히: VERBOSE=1) */
process.env.TZ = "Asia/Seoul"; // 하루가 밀리는 버그는 UTC보다 빠른 시간대에서만 보인다
import { loadLib, suite } from "./ts-load.mjs";
const L = await loadLib("date", "state", "merge", "todo", "activity", "evidence", "data", "weekly", "search", "undo", "csv");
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
const setup = { stage: "설치", at: at("2026-07-01") };
const fin = P("d", { stage: "완료", stageLog: [setup, { stage: "완료", at: at("2026-09-10") }], closeout: { "납품 확인서": at(T) } });
ok("todo: completed but documents missing → 증빙, stops after 30 days or when complete", build([fin]).includes("doc-d") && !build([{ ...fin, stageLog: [setup, { stage: "완료", at: at("2026-08-01") }] }]).includes("doc-d") && !build([{ ...fin, closeout: Object.fromEntries(L.CLOSEOUT_DOCS.map((d) => [d, at(T)])) }]).includes("doc-d"));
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

/* ----------------------------- 주간 점검 ----------------------------- */
const W = "2026-09-14"; // 월요일
const acts = [
  { at: at("2026-09-14", "00:10:00"), kind: "create", title: "a", by: "박실장" },
  { at: at("2026-09-15"), kind: "stage", title: "b", by: "박실장" },
  { at: at("2026-09-20", "23:50:00"), kind: "note", title: "c", by: "이팀장" },
  { at: at("2026-09-21", "00:05:00"), kind: "note", title: "next week" },
  { at: at("2026-09-13", "23:59:00"), kind: "note", title: "prev week" },
  { at: at("2026-09-16"), kind: "inquiry", title: "고객이 넣은 문의", external: true },
  { at: at("2026-09-15"), kind: "action", title: "x → 확인", taskId: "x" },
  { at: at("2026-09-15"), kind: "action", title: "x → 완료", taskId: "x" },
];
const ws = L.weekStats(acts, W);
ok("weekly: week runs Mon 00:00 – Sun 24:00 local time", ws.created === 1 && ws.moved === 1 && ws.notes === 1);
ok("weekly: one task handled in three clicks counts once", ws.handled === 1);
ok("weekly: a customer inquiry alone isn't 'we used it that day'", ws.days === 3, String(ws.days));
ok("weekly: people counted", eq(ws.people, [{ name: "박실장", count: 2 }, { name: "이팀장", count: 1 }]));
ok("weekly: active weeks since pilot start, not elapsed days", L.activeWeeks(acts, at("2026-09-14")) === 2 && L.activeWeeks(acts, at("2026-09-01")) === 3 && L.activeWeeks(acts, null) === 0 && L.activeWeeks([], at("2026-01-01")) === 0);
const ag = L.agenda([
  P("late", { deadline: "2026-09-10", updatedAt: at(T) }), P("risk", { risk: "높음", riskNote: "도장 지연", updatedAt: at(T) }), P("ok", { updatedAt: at(T) }),
  P("soon", { deadline: "2026-09-18", stage: "견적", updatedAt: at(T) }), P("soon2", { deadline: "2026-09-18", stage: "설치", updatedAt: at(T) }), P("quiet", { updatedAt: at("2026-09-01"), stageLog: [{ stage: "문의", at: at("2026-09-01") }] }), P("none", { owner: "미배정", updatedAt: at(T) }), P("done", { stage: "완료", deadline: "2026-09-01" }),
], ["박실장"], T);
ok("weekly agenda: order = late, risk, due-soon-but-early-stage, quiet, unassigned; healthy and done left out", eq(ag.map((a) => a.id), ["late", "risk", "soon", "quiet", "none"]), ag.map((a) => a.id).join());
ok("weekly agenda: reason text is concrete", ag[0].reasons[0] === "납기 5일 지남" && ag[1].reasons[0] === "리스크: 도장 지연");
const up = L.upcoming([P("a", { deadline: "2026-09-22" }), P("b", { deadline: "2026-09-15" }), P("c", { deadline: "2026-09-23" })], [{ projectId: "a", partner: "빛나라", item: "i", due: "2026-09-17", status: "제작중" }, { projectId: "a", partner: "x", item: "i", due: "2026-09-17", status: "완료" }], T);
ok("weekly upcoming: today … +7 days, open orders included, sorted", eq(up.map((u) => u.date), ["2026-09-15", "2026-09-17", "2026-09-22"]));
const ol = L.ownerLoad([P("a", { deadline: "2026-09-10" }), P("b", { owner: "미배정" })], ["박실장", "이팀장"], T);
ok("weekly owners: unassigned grouped, idle members still listed", eq(ol.map((o) => [o.name, o.active, o.late]), [["박실장", 1, 1], ["이팀장", 0, 0], ["배정 필요", 1, 0]]));
ok("weekly rate: handled ÷ (handled + untouched), null when nothing was suggested", L.handledRate(new Set(["a"]), ["b", "c", "a"]) === 33 && L.handledRate(new Set(), []) === null && L.handledRate(new Set(["a"]), []) === 100);
const rh = L.replyHours([{ createdAt: "2026-09-15", statusLog: [{ status: "접수", at: at("2026-09-15", "09:00:00") }, { status: "검토중", at: at("2026-09-15", "12:00:00") }] }, { createdAt: "2026-09-16", statusLog: [{ status: "접수", at: at("2026-09-16") }] }], W);
ok("weekly reply time: average of answered, waiting counted apart", rh.avg === 3 && rh.waiting === 1);
const rv = (week) => ({ week, at: at(T), decision: "x", stage: "PILOT", use: { days: 1, handled: 0, rate: null, notes: 0 }, values: {} });
const started = at("2026-09-02");
ok("weekly due: Tue with last week unreviewed → last week", eq(L.dueReview([], started, T), { week: "2026-09-07", last: true }));
ok("weekly due: Tue, last week done → nothing; Fri → this week; Fri done → nothing", L.dueReview([rv("2026-09-07")], started, T) === null && eq(L.dueReview([rv("2026-09-07")], started, "2026-09-18"), { week: W, last: false }) && L.dueReview([rv("2026-09-07"), rv(W)], started, "2026-09-18") === null);
ok("weekly due: pilot started this week → don't ask about last week", L.dueReview([], at("2026-09-14"), T) === null && L.dueReview([], null, T) === null);
const txt = L.weeklyText({ monday: W, stats: ws, agenda: ag, upcoming: up, decision: "도장 재작업\n- 견적 발송\n\n" });
ok("weekly text: readable, no empty bullets", txt.startsWith("[샤인디자인 주간 점검] 9.14(월) ~ 9.20(일)") && txt.includes("- 도장 재작업\n- 견적 발송") && !/^- ?$/m.test(txt), txt.split("\n").slice(-3).join("|"));
const mr = L.mergeStates(S([], { weeklyReviews: [rv(W)] }), S([], { weeklyReviews: [{ ...rv(W), at: at("2026-09-16"), decision: "나중" }, rv("2026-09-07")] })).state.weeklyReviews;
ok("merge: weekly reviews — one per week, later one kept", mr.length === 2 && mr[1].decision === "나중" && mr[0].week === "2026-09-07");

/* ------------------------------- 검색 ------------------------------- */
ok("search: spaces ignored, all words required", L.matchText("하남시 도서관 안내사인", "하남시도서관") && L.matchText("하남시 도서관 안내사인", "안내 하남") && !L.matchText("하남시 도서관", "하남 병원"));
ok("search: 초성 — ㅎㄴㅅ finds 하남시, mixed terms work", L.matchText("하남시 도서관", "ㅎㄴㅅ") && L.matchText("하남시 도서관", "ㄷㅅㄱ 하남") && !L.matchText("구리시", "ㅎㄴ"));
ok("search: case, punctuation and empty query", L.matchText("CI·BI 교체", "ci bi") && L.matchText("anything", "  ") && L.matchText("010-1234-5678", "01012345678"));
const sp = P("s", { client: "가나시청", notes: [{ id: "1", at: at(T), kind: "현장", text: "3층 복도 벽면이 석재라 앵커 대신 접착으로 시공해야 함" }] });
ok("search: title hit vs note hit with a snippet", L.matchProject(sp, "가나") === "title" && L.matchProject(sp, "석재").snippet.includes("석재") && L.matchProject(sp, "없는말") === null);
ok("search: 초성 doesn't match inside long notes", L.matchProject(sp, "ㅇㅋ") === null);
ok("todo: sorted by urgency — waiting customer, late, risk, … documents last", (() => { const ids = L.buildTodo({ projects: [P("a", { stage: "완료", stageLog: [setup, { stage: "완료", at: at(T) }] }), P("b", { risk: "높음", updatedAt: at(T) }), P("c", { deadline: "2026-09-01", updatedAt: at(T), owner: "이팀장" })], inquiries: [{ id: "q1", axStatus: "접수", clientType: "a", projectType: "b", name: "c" }], bids: [], orders: [], team: ["박실장", "이팀장"], today: T }); return eq(ids.map((t) => t.id), ["inq-q1", "late-c", "risk-b", "doc-a"]) && ids[1].owner === "이팀장"; })());

/* ------------------- 코드 리뷰에서 찾은 문제 (v22) — 다시 생기지 않게 ------------------- */
const c1 = { id: "x", at: at(T), kind: "통화", text: "가" }, c2 = { id: "y", at: at(T, "11:00:00"), kind: "메모", text: "나" };
const before = P("u"), moved = { ...before, stage: "디자인", stageLog: [...before.stageLog, { stage: "디자인", at: at(T) }], updatedAt: "z1" };
const later = { ...moved, notes: [c1], budget: 500, updatedAt: "z2" };
const und = L.revertChange(before, moved, later);
ok("undo: reverses only that action — a note and price entered since stay", und.stage === "문의" && und.stageLog.length === 1 && und.notes.length === 1 && und.budget === 500);
const twice = L.revertChange(before, moved, { ...moved, stage: "견적", stageLog: [...moved.stageLog, { stage: "견적", at: at(T, "12:00:00") }] });
ok("undo: if the same field moved on again, the later value stays but the undone step leaves history", twice.stage === "견적" && eq(twice.stageLog.map((l) => l.stage), ["문의", "견적"]));
ok("undo: deleted note comes back even if another was added", eq(L.revertChange({ ...before, notes: [c1] }, { ...before, notes: [], deletedNotes: ["x"] }, { ...before, notes: [c2], deletedNotes: ["x"] }).notes.map((n) => n.id), ["x", "y"]) && !("deletedNotes" in L.revertChange({ ...before, notes: [c1] }, { ...before, notes: [], deletedNotes: ["x"] }, { ...before, notes: [c2], deletedNotes: ["x"] })));
ok("undo: field that didn't exist before is removed", !("archived" in L.revertChange(before, { ...before, archived: { at: "1", reason: "r" } }, { ...before, archived: { at: "1", reason: "r" } })));

const inqP = P("pi-q", { fromInquiry: true, stageLog: [{ stage: "문의", at: at("2026-09-15") }] });
const inqQ = { id: "q", clientType: "a", createdAt: "2026-09-15", axStatus: "검토중", statusLog: [{ status: "접수", at: at("2026-09-15") }, { status: "검토중", at: at("2026-09-16") }] };
ok("weekly: a customer inquiry and the project it creates are not our activity", L.activeWeeks([...L.projectActivity(inqP), ...L.inquiryActivity([{ ...inqQ, statusLog: [inqQ.statusLog[0]] }])], at("2026-09-01")) === 0);
ok("weekly: our reply counts even when no name was chosen", L.weekStats(L.inquiryActivity([inqQ]), W).days === 1);
const memo = L.agenda([P("r", { risk: "높음", riskNote: "김주무관 010-1234-5678 단가 300만 인하", updatedAt: at(T) })], ["박실장"], T);
ok("weekly text: risk memo stays on screen, never in the shared text", memo[0].reasons[0].includes("김주무관") && !/010|300만|김주무관/.test(L.weeklyText({ monday: W, stats: ws, agenda: memo, upcoming: [], decision: "" })) && L.weeklyText({ monday: W, stats: ws, agenda: memo, upcoming: [], decision: "" }).includes("리스크 높음"));
const orders = [{ id: "m", projectId: "q", partner: "x", item: "i", due: "2026-10-01", status: "제작중", record: { status: "제작중", qc: "-", at: at("2026-09-14"), log: [] } }];
ok("quiet: order progress yesterday means the project isn't stalled", !L.buildTodo({ projects: [quiet], inquiries: [], bids: [], orders, team: ["박실장"], today: T }).some((t) => t.id === "stale-q") && L.agenda([quiet], ["박실장"], T, L.outsideTouches(orders, [])).length === 0);
ok("todo: imported already-finished projects don't nag for documents", !build([P("old", { stage: "완료", stageLog: [{ stage: "완료", at: at(T) }] })]).some((i) => i.startsWith("doc")));
const vaultRow = L.mapProjectRows([["발주처", "사업명"], ["A", "B"]], { team: ["권유진"], existing: [{ client: "A", name: "B", archived: true }] }).rows[0];
ok("csv: a row matching an archived project is skipped and says where it is", vaultRow.status === "error" && vaultRow.notes[0].includes("보관함"));
const onlyChecks = L.mergeStates(S([], { bidChecks: { b: { x: false } } }), S([], { bidChecks: { b: { x: true } }, team: ["권유진", "박실장", "이팀장", "새사람"] }));
ok("merge: a file with only document ticks or a new team member still counts as a change", onlyChecks.summary.any && onlyChecks.summary.other && onlyChecks.state.bidChecks.b.x === true);
const nd = L.mergeProject({ ...base, notes: [], deletedNotes: ["x"], updatedAt: "2026-09-12T00:00:00Z" }, { ...base, notes: [c1, c2] });
ok("merge: a deleted note stays deleted, others arrive", eq(nd.notes.map((n) => n.id), ["y"]));
const co = L.mergeProject({ ...base, closeout: {}, closeoutOff: { "준공 사진": "2026-09-12T00:00:00Z" } }, { ...base, closeout: { "준공 사진": "2026-09-11T00:00:00Z", "검수 리포트": "2026-09-11T00:00:00Z" } });
ok("merge: an unticked document isn't ticked again by an older file", !co.closeout["준공 사진"] && !!co.closeout["검수 리포트"]);
const ct = L.mergeProject({ ...base, contact: { phone: "옛번호" }, updatedAt: "2026-09-12T00:00:00Z", notes: [c1] }, { ...base, contact: { phone: "새번호" }, updatedAt: "2026-09-11T00:00:00Z", changeLog: [{ at: "2026-09-11T00:00:00Z", field: "연락처", from: "", to: "" }] });
ok("merge: teammate's phone correction beats my newer unrelated note", ct.contact.phone === "새번호" && ct.notes.length === 1);
ok("merge: a deleted inquiry isn't brought back", L.mergeStates(S([], { deletedIds: ["q"] }), S([], { inquiries: [inqQ] })).state.inquiries.length === 0);
const hid = L.buildEvidence({ projects: [P("t", { changeLog: [{ at: at(T), field: "견적금액", from: "4,500만원", to: "5,000만원" }, { at: at(T), field: "담당", from: "a", to: "b" }] })], orders: [], inquiries: [], baselines: [{ at: at(T), stage: "PILOT", values: { "margin-miss": "50%", "per-head": "1" } }], bidStates: {}, bidName: (x) => x, actionStates: {}, actionLog: [], hideMoney: true });
ok("evidence: staff view has no amounts or margin, other changes remain", !/만원|margin-miss/.test(JSON.stringify(hid)) && hid.some((e) => e.note.includes("담당 a → b")) && hid.some((e) => e.note.includes("per-head")));

/* ------------------- 칸이 빠진 자료 (v25) — 화면이 기대하는 모양을 입구에서 채운다 ------------------- */
const thin = L.normalizeState({ projects: [{ id: "p" }], customOrders: [{ id: "o" }, { nope: 1 }], customBids: [{ id: "b" }], inquiries: [{ id: "q" }], orderStates: { o: { status: "제작중", log: [{}, { status: "제작중", at: at(T) }] }, x: { status: "없는상태", log: [] } }, bidStates: { b: { status: "준비", log: [null, { status: "준비", at: at(T) }] }, y: { status: "?", log: [] } }, weeklyReviews: [{ week: "2026-09-07", at: at(T), use: {}, values: {} }] });
ok("thin rows: every order/bid/inquiry field a screen touches is there", (() => { const o = thin.customOrders[0], b = thin.customBids[0], q = thin.inquiries[0]; return thin.customOrders.length === 1 && [o.item, o.partner, o.due, o.installLink, o.orderDate, b.institution, b.project, b.deadline, q.clientType, q.projectType, q.phone, q.name, q.createdAt].every((v) => typeof v === "string") && o.cost === 0 && b.amount === 0 && o.status === "발주 전" && q.axStatus === "접수"; })());
ok("thin rows: broken history lines dropped, unknown statuses ignored, times filled", thin.orderStates.o.log.length === 1 && thin.orderStates.o.at === at(T) && !thin.orderStates.x && thin.bidStates.b.log.length === 1 && !thin.bidStates.y && thin.weeklyReviews[0].decision === "" && thin.weeklyReviews[0].use.days === 0 && thin.weeklyReviews[0].use.rate === null);
ok("thin rows: filling twice changes nothing", eq(L.normalizeState(JSON.parse(L.serializeState(thin))), thin));

/* ------------------------- v34 · 시연 예시(받을 돈·시안) ------------------------- */
{
  const byId = (st, id) => st.projects.find((x) => x.id === id), born = byId(L.normalizeState({}), "p9"), at = "2026-09-15T03:00:00.000Z";
  const load = (p) => byId(L.normalizeState(clone({ projects: [p] })), p.id), old = L.normalizeState({}).projects.map(({ bills: _b, proofs: _p, ...r }) => r);
  const today = L.localDate();
  ok("demo: money and proofs come with the sample projects, none of them late", born.bills.length === 2 && L.defaultState().projects.flatMap((p) => p.bills ?? []).every((b) => b.paid || !b.due || b.due >= today) && byId(L.defaultState(), "p3").proofs.length === 2);
  ok("demo: every sample split adds up to the contract", L.defaultState().projects.filter((p) => p.bills).every((p) => p.bills.reduce((n, b) => n + b.amount, 0) === p.budget * 1.1 || Math.abs(p.bills.reduce((n, b) => n + b.amount, 0) - p.budget * 1.1) < 1));
  ok("demo: a phone that saved the samples before this version gets them too", byId(L.normalizeState(clone({ projects: old })), "p9").bills.length === 2);
  ok("demo: …but not if someone already worked on that project", !load({ ...old.find((p) => p.id === "p8"), stage: "완료", stageLog: [{ stage: "완료", at }] }).bills && !load({ ...old.find((p) => p.id === "p8"), budget: 1000000 }).bills);
  const stale = { ...born, bills: born.bills.map((b) => ({ ...b, due: "2025-01-10" })) };
  ok("demo: opened months later, the untouched dates move along", load(stale).bills.every((b, i) => b.due === born.bills[i].due));
  const mine = { ...stale, bills: [stale.bills[0], { ...stale.bills[1], paid: "2025-01-12", at }] };
  ok("demo: one edited line and nothing is replaced", load(mine).bills[1].paid === "2025-01-12" && load(mine).bills[0].due === "2025-01-10");
  const { bills: _x, ...none } = born; void _x;
  ok("demo: deleted lines stay deleted", !load({ ...none, deletedBills: born.bills.map((b) => `${b.id}|${b.at}|`) }).bills);
  ok("demo: a sample already put away stays as it was", !load({ ...old.find((p) => p.id === "p8"), archived: { at, reason: "시연 정리" } }).bills);
  ok("demo: your own project is never given sample money", !load({ ...old.find((p) => p.id === "p9"), id: "pc-abc" }).bills);
}
finish();
