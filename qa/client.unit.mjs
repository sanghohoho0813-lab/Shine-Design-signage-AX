/* 거래처 단위 테스트 (v26).  실행: npm run qa:unit   (자세히: VERBOSE=1) */
process.env.TZ = "Asia/Seoul";
import { loadLib, suite } from "./ts-load.mjs";
const L = await loadLib("client", "todo", "data", "state");
const { ok, finish } = suite();
const at = (d) => new Date(d + "T10:00:00+09:00").toISOString();
const P = (id, client, stage, d, x = {}) => ({ id, client, name: "사업 " + id, category: "a", stage, deadline: "미정", budget: 1000000, owner: "박실장", risk: "낮음", updatedAt: at(d), stageLog: [{ stage: "문의", at: at("2025-01-02") }, { stage, at: at(d) }], ...x });
const T = "2026-09-15";

ok("key: 법인 표기·띄어쓰기는 같은 곳, 다른 이름은 다른 곳", L.clientKey("㈜대성 금속") === L.clientKey("대성금속(주)") && L.clientKey("주식회사 대성금속") === "대성금속" && L.clientKey("하남시청") !== L.clientKey("하남시") && L.clientKey(" ") === "");
const cs = L.buildClients([
  P("1", "하남도서관", "완료", "2025-12-01", { contact: { name: "옛담당" } }), P("2", "하남 도서관", "완료", "2026-01-10", { contact: { name: "김주무관", phone: "031-1" }, budget: 5000000 }),
  P("3", "구리시립미술관", "견적", "2026-09-10"), P("4", "구리시립미술관", "완료", "2025-03-01"),
  P("5", "문의만한곳", "문의", "2025-01-02"),
], [P("6", "하남도서관", "견적", "2025-06-01", { archived: { at: at("2025-06-02"), reason: "다른 업체로 결정" } }), P("7", "중복기관", "문의", "2026-01-01", { archived: { at: at("2026-01-02"), reason: "중복 등록" } })], T);
const h = L.findClient(cs, "하남도서관");
ok("group: spelling variants together, lost work included, duplicates not", h.projects.length === 3 && h.done.length === 2 && h.active.length === 0 && !L.findClient(cs, "중복기관"));
ok("contact: the most recent one", h.contact.name === "김주무관" && h.contact.phone === "031-1");
ok("won: only projects that reached approval", h.won === 6000000 && L.findClient(cs, "구리시립미술관").won === 1000000);
ok("recall: finished long ago and silent since → yes; work under way or never finished → no", h.recall === 248 && L.findClient(cs, "구리시립미술관").recall === null && L.findClient(cs, "문의만한곳").recall === null, String(h.recall));
ok("recall: one note or call resets it", L.buildClients([P("1", "가", "완료", "2025-12-01", { notes: [{ id: "n", at: at("2026-09-01"), kind: "통화", text: "안부" }] })], [], T)[0].recall === null);
ok("order: work under way first, then most recent", cs[0].name === "구리시립미술관");
ok("months: reads like speech", L.months(185) === "6개월" && L.months(365) === "1년" && L.months(430) === "1년 2개월");
const todo = (ps, real = true) => L.buildTodo({ projects: ps, inquiries: [], bids: [], orders: [], team: ["박실장"], today: T, backup: { real, lastBackupAt: at(T), since: at(T) } });
const two = [P("1", "가기관", "완료", "2026-01-01"), P("2", "나기관", "완료", "2025-11-01")];
ok("to-do: one client a day, the longest silent, at the bottom of the list; never for demo data", (() => { const t = todo(two).filter((x) => x.id.startsWith("cl-")); return t.length === 1 && t[0].label.includes("나기관") && t[0].weight === 20 && !todo(two, false).some((x) => x.id.startsWith("cl-")); })());
finish();
