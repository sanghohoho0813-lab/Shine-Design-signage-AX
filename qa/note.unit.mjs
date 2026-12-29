/* 다시 볼 날 · 일정 · 통합 검색 단위 테스트 (v29).  실행: npm run qa:unit   (자세히: VERBOSE=1) */
process.env.TZ = "Asia/Seoul";
import { loadLib, suite } from "./ts-load.mjs";
const L = await loadLib("note", "schedule", "find", "recent", "todo", "client", "state", "merge", "data", "weekly");
const { ok, finish } = suite();
const at = (d, t = "10:00:00") => new Date(`${d}T${t}+09:00`).toISOString();
const T = "2026-09-15"; // 화요일
const P = (id, x = {}) => ({ id, client: "기관" + id, name: "사업 " + id, category: "a", stage: "견적", deadline: "2026-10-01", budget: 0, owner: "박실장", risk: "낮음", updatedAt: at("2026-09-14"), stageLog: [{ stage: "문의", at: at("2026-09-01") }], ...x });
const N = (id, text, x = {}) => ({ id, at: at("2026-09-10"), kind: "통화", text, by: "이팀장", ...x });

/* ------------------------------ 글 속의 날짜 ------------------------------ */
const when = [["다음 주 화요일 재연락", "2026-09-22"], ["다음주 월요일까지", "2026-09-21"], ["다음 주에 다시", "2026-09-21"], ["다다음 주 수요일", "2026-09-30"], ["금요일까지 수정본 요청", "2026-09-18"], ["화요일에 회신 준다고 함", "2026-09-22"], ["월요일 회의", "2026-09-21"], ["이번 주 목요일 방문", "2026-09-17"], ["내일 다시 전화", "2026-09-16"], ["모레 현장", "2026-09-17"], ["3일 뒤 확인", "2026-09-18"], ["2주 뒤 시안", "2026-09-29"], ["일주일 후 재연락", "2026-09-22"], ["9월 22일 착수회의", "2026-09-22"], ["9/22 착수회의", "2026-09-22"], ["10/2(금) 납품", "2026-10-02"], ["1월 5일 이후 예산 확정", "2027-01-05"], ["한 달 뒤 점검", "2026-10-15"]];
const got = when.map(([t, d]) => [t, d, L.parseWhen(t, T)]).filter(([, d, g]) => d !== g);
ok("when: the ways people write a day are read", got.length === 0, JSON.stringify(got));
const none = ["9월 10일 통화함", "지난주 화요일 방문", "공사 3일 걸림", "3층 복도 벽면", "가로 900/600", "1/2 축척", "13/40", "2월 30일", "오늘 통화", "이번 주 월요일 회의함", "", "9.5평", "수량 12/15EA 납품"].map((t) => [t, L.parseWhen(t, T)]).filter(([, d]) => d);
ok("when: past days, sizes and counts are not taken for a date", none.length === 0, JSON.stringify(none));
ok("when: written in December, 'January 5th' is next year", L.parseWhen("1월 5일 재연락", "2026-12-20") === "2027-01-05");
ok("when: the first day mentioned is the one offered", L.parseWhen("내일 통화하고 금요일 방문", T) === "2026-09-16");

/* ------------------------------- 오늘 할 일 ------------------------------- */
const todo = (ps, today = T, x = {}) => L.buildTodo({ projects: ps, inquiries: [], bids: [], orders: [], team: ["박실장", "이팀장"], today, ...x });
const due = P("1", { notes: [N("n1", "김주무관 010-1234-5678 다시 전화\n둘째 줄", { due: T })] });
const t1 = todo([due]).find((t) => t.id === "do-n1");
ok("to-do: appears on the day, first line only, owned by whoever wrote it", t1 && t1.label === "기관1 다시 보기" && t1.why.startsWith("김주무관") && !t1.why.includes("둘째") && t1.owner === "이팀장" && t1.weight === 88);
ok("to-do: what goes into the evidence log never carries the note's words", (t1.log ?? t1.label) === "기관1 다시 보기");
ok("to-do: not before the day; still there, and says how late, after it", !todo([due], "2026-09-14").some((t) => t.id === "do-n1") && todo([due], "2026-09-18").find((t) => t.id === "do-n1").why.includes("3일 지남"));
const doneP = P("1", { notes: [N("n1", "전화", { due: T, done: true, dueAt: at(T) })] });
ok("to-do: finished ones stay visible today and never come back tomorrow", todo([doneP]).some((t) => t.id === "do-n1") && !todo([doneP], "2026-09-16").some((t) => t.id === "do-n1"));
const quiet = (x) => P("2", { updatedAt: at("2026-08-30"), stageLog: [{ stage: "문의", at: at("2026-08-30") }], ...x });
ok("to-do: a project with a day set ahead is not called stalled", todo([quiet({})]).some((t) => t.id === "stale-2") && !todo([quiet({ notes: [N("n2", "재연락", { at: at("2026-08-30"), due: "2026-09-25" })] })]).some((t) => t.id === "stale-2") && todo([quiet({ notes: [N("n2", "재연락", { at: at("2026-08-30"), due: "2026-09-25", done: true, dueAt: at("2026-08-31") })] })]).some((t) => t.id === "stale-2"));

/* ------------------------------ 저장 · 합치기 ------------------------------ */
const S = (n, u = T) => L.normalizeState({ projects: [P("1", { notes: [n] })], updatedAt: at(u) });
ok("save: a broken date drops the date, never the note", (() => { const n = S(N("n", "글", { due: "다음주", done: "yes", dueAt: 3 })).projects.find((p) => p.id === "1").notes[0]; return n.text === "글" && !("due" in n) && !("done" in n) && !("dueAt" in n); })());
const open_ = S(N("n", "글", { due: T, dueAt: at("2026-09-10") })), closed = S(N("n", "글", { due: T, done: true, dueAt: at(T) })), moved = S(N("n", "글", { due: "2026-09-30", dueAt: at("2026-09-16") }));
const note = (a, b) => L.mergeStates(a, b).state.projects.find((p) => p.id === "1").notes;
ok("merge: done on one phone is done on both; a later change of day wins, either way round", [note(open_, closed), note(closed, open_)].every((x) => x.length === 1 && x[0].done) && [note(closed, moved), note(moved, closed)].every((x) => x[0].due === "2026-09-30" && !x[0].done));

/* ------------------------------ 일정 · 캘린더 ------------------------------ */
const orders = [{ id: "o1", projectId: "1", partner: "대성금속", item: "채널간판", due: "2026-09-20", status: "제작중", custom: true }, { id: "o2", projectId: "1", partner: "x", item: "y", due: "2026-09-20", status: "완료", custom: true }];
const bids = [{ id: "b1", institution: "○○시", project: "안내사인", deadline: "2026-09-25", status: "준비중" }, { id: "b2", institution: "끝", project: "z", deadline: "2026-09-25", status: "제출", record: { result: "낙찰" } }];
const ev = L.buildEvents({ projects: [due, P("3", { stage: "완료" }), P("4", { deadline: "미정" })], orders, bids, today: T });
ok("schedule: deadlines, production, bids and promised days; finished and undated ones left out", ev.map((e) => e.id).join() === "n-n1,o-o1,b-b1,p-1", ev.map((e) => e.id).join());
const ics = L.toIcs(ev, new Date(at(T)));
ok("calendar file: note text, amounts and phone numbers never leave", !ics.includes("010-1234") && !ics.includes("김주무관") && ics.includes("[다시 보기] 기관1"));
ok("calendar file: valid shape — CRLF, ≤75 bytes a line, all-day with an exclusive end, one alarm each", ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75) && !/[^\r]\n/.test(ics) && ics.includes("DTSTART;VALUE=DATE:20260925\r\nDTEND;VALUE=DATE:20260926") && (ics.match(/BEGIN:VEVENT/g) ?? []).length === 4 && (ics.match(/BEGIN:VALARM/g) ?? []).length === 4);
ok("calendar file: the same job keeps its id and a later export outranks the earlier one", (() => { const later = L.toIcs(ev, new Date(at("2026-09-16"))); const id = (s) => s.match(/UID:.*/g).join(), seq = (s) => Number(s.match(/SEQUENCE:(\d+)/)[1]); return id(ics) === id(later) && seq(later) > seq(ics); })());
ok("calendar file: month and year ends, commas and semicolons", (() => { const s = L.toIcs([{ id: "x", date: "2026-12-31", kind: "설치·납기", title: "", sub: "", href: "", out: "가,나;다\\라" }], new Date(at(T)), false); return s.includes("DTEND;VALUE=DATE:20270101") && s.includes("SUMMARY:가\\,나\\;다\\\\라") && !s.includes("VALARM"); })());

/* -------------------------------- 검색 -------------------------------- */
const q1 = { id: "q", no: "SD-260915-A01", rev: 1, issued: T, validDays: 30, to: "기관1", person: "", title: "종합안내", lines: [{ name: "유도사인", spec: "", qty: 1, unit: "EA", price: 990000 }], discount: 0, vat: "separate", delivery: "", payment: "", note: "", createdAt: at(T), updatedAt: at(T) };
const ps = [P("1", { client: "하남도서관", contact: { name: "김주무관", phone: "031-790-7788" }, quotes: [q1], notes: [N("m", "벽면이 석재라 접착 시공")] }), P("2", { client: "하남도서관", stage: "완료" }), P("3", { client: "구리보건소", name: "하남점 이전" })];
const arch = [P("9", { client: "옛기관", archived: { at: at(T), reason: "중복 등록" } })];
const find = (q, staff = false) => L.findAx({ projects: ps, archived: arch, clients: L.buildClients(ps, arch, T), orders: [{ ...orders[0], cost: 1 }], bids, staff }, q);
ok("find: last four digits of a phone number, with the number to call", (() => { const h = find("7788"); return h[0].id === "p1" && h[0].tel === "0317907788"; })());
ok("find: client name first, then work under way, then finished", find("하남").filter((h) => h.group === "프로젝트").map((h) => h.id).join() === "p1,p2,p3", find("하남").map((h) => h.id).join());
ok("find: quote number, quoted item, partner, bid, vault, note — each in its own group", find("260915-A01").some((h) => h.group === "견적서") && find("유도사인").some((h) => h.group === "견적서") && find("대성").some((h) => h.group === "발주") && find("○○시").some((h) => h.group === "입찰") && find("옛기관").some((h) => h.group === "보관함") && find("석재")[0].sub.includes("석재"));
ok("find: staff never see quotes; nobody sees an amount in a result", !find("유도사인", true).some((h) => h.group === "견적서") && !JSON.stringify(find("하남")).includes("990"));
ok("find: a client shows up as such only when there is more than one job", find("하남도서관").some((h) => h.group === "거래처") && !find("구리").some((h) => h.group === "거래처"));
ok("recent: in the order opened, then whatever moved last; finished ones only if opened", L.recentProjects(ps, ["2", "없는것"], 3).map((p) => p.id).join() === "2,1,3" && L.recentProjects(ps, [], 5).every((p) => p.stage !== "완료"));
finish();
