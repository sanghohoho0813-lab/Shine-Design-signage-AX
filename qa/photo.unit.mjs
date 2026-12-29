/* 현장 사진 · zip 단위 테스트 (v24).  실행: npm run qa:unit   (자세히: VERBOSE=1) */
process.env.TZ = "Asia/Seoul";
import { deflateRawSync } from "zlib";
import { loadLib, suite } from "./ts-load.mjs";
const L = await loadLib("photo", "zip", "data", "state", "merge", "activity", "evidence");
const { ok, finish } = suite();
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const iso = (d) => new Date(d + "T10:00:00+09:00").toISOString();
const ph = (id, x = {}) => ({ id: "ph-" + id, at: iso("2026-09-10"), taken: iso("2026-09-10"), kind: "현장", w: 1600, h: 1200, ...x });
const P = (x = {}) => ({ id: "pc-1", client: "하남도서관", name: "층별/안내*사인", category: "공공", stage: "설치", deadline: "미정", budget: 0, owner: "a", risk: "낮음", ...x });
const concat = (parts) => { const n = parts.reduce((s, p) => s + p.length, 0); const o = new Uint8Array(n); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
const T = new TextEncoder(), D = new TextDecoder();

/* -------------------------------- zip -------------------------------- */
ok("crc32: known vector", L.crc32(T.encode("123456789")) === 0xcbf43926);
const files = [{ name: "shine-ax-data.json", data: T.encode('{"a":"가"}') }, { name: "사진/하남/준공 (ph-a1).jpg", data: new Uint8Array([255, 216, 0, 1, 2, 3]) }, { name: "빈 파일.txt", data: new Uint8Array() }];
const zip = concat(L.makeZip(files));
const back = await L.readZip(zip);
ok("zip: round trip keeps names (한글) and bytes", back.length === 3 && back[1].name === files[1].name && eq([...back[1].data], [255, 216, 0, 1, 2, 3]) && D.decode(back[0].data) === '{"a":"가"}' && back[2].data.length === 0);
const hurt = zip.slice(); hurt[hurt.indexOf(255)] ^= 1;
ok("zip: one flipped byte → whole file refused", (await L.readZip(hurt)) === null);
ok("zip: cut off, empty, or not a zip → null, never a crash", (await L.readZip(zip.slice(0, zip.length - 30))) === null && (await L.readZip(new Uint8Array())) === null && (await L.readZip(T.encode("{}"))) === null && !L.isZip(T.encode("{}")) && L.isZip(zip));
// 다른 프로그램이 다시 묶은 파일(deflate)
{
  const data = T.encode("hello hello hello hello"), raw = new Uint8Array(deflateRawSync(data));
  const z = concat(L.makeZip([{ name: "x.txt", data: raw }])), v = new DataView(z.buffer);
  const c = z.length - 22 - 46 - 5;
  v.setUint16(c + 10, 8, true); v.setUint32(c + 16, L.crc32(data), true); v.setUint32(c + 24, data.length, true);
  const r = await L.readZip(z);
  ok("zip: re-compressed by another program still opens", r && D.decode(r[0].data) === "hello hello hello hello");
}

/* ------------------------------- 규칙 ------------------------------- */
ok("kind: follows the stage", L.kindForStage("문의") === "현장" && L.kindForStage("디자인") === "현장" && L.kindForStage("제작") === "제작" && L.kindForStage("설치") === "설치" && L.kindForStage("완료") === "준공");
ok("order: 현장→제작→설치→준공, then by time taken", L.inOrder([ph("d", { kind: "준공" }), ph("b", { taken: iso("2026-09-12") }), ph("c", { kind: "설치" }), ph("a")]).map((x) => x.id).join() === "ph-a,ph-b,ph-c,ph-d");
const now = Date.parse(iso("2026-09-15"));
ok("taken: file time used when believable, otherwise now", L.takenAt(Date.parse(iso("2026-09-01")), now) === iso("2026-09-01") && L.takenAt(0, now) === iso("2026-09-15") && L.takenAt(now + 9e8, now) === iso("2026-09-15"));
ok("size: long side capped, small ones not enlarged", eq(L.fitSize(4000, 3000, 1600), { w: 1600, h: 1200 }) && eq(L.fitSize(3000, 4000, 1600), { w: 1200, h: 1600 }) && eq(L.fitSize(300, 200, 1600), { w: 300, h: 200 }) && L.fitSize(10000, 1, 100).h === 1);
ok("normalize: bad rows dropped, unsafe id refused, kind falls back", L.normalizePhoto(null) === null && L.normalizePhoto({ id: "../x", at: iso("2026-09-10") }) === null && L.normalizePhoto({ id: "ph-a", at: "x" }) === null && L.normalizePhoto({ id: "ph-a", at: iso("2026-09-10"), kind: "?", w: "z" }).kind === "현장" && eq(L.normalizePhoto(ph("a", { caption: "로비", by: "b", edited: iso("2026-09-11") })), { id: "ph-a", at: iso("2026-09-10"), taken: iso("2026-09-10"), kind: "현장", w: 1600, h: 1200, caption: "로비", by: "b", edited: iso("2026-09-11") }));
ok("state: project keeps photos through save and load", L.normalizeProject(P({ photos: [ph("a"), { x: 1 }] })).photos.length === 1 && !("photos" in L.normalizeProject(P({ photos: "x" }))));

/* ------------------------------- 합치기 ------------------------------- */
const cap = ph("a", { caption: "고친 설명", edited: iso("2026-09-12") });
ok("merge: both sides' photos kept, later caption wins", (() => { const m = L.mergeProject(P({ photos: [ph("a"), ph("b")] }), P({ photos: [cap, ph("c")] })); return m.photos.length === 3 && m.photos.find((x) => x.id === "ph-a").caption === "고친 설명"; })());
ok("merge: deleted photo stays deleted", L.mergeProject(P({ deletedPhotos: ["ph-a"] }), P({ photos: [ph("a"), ph("b")] })).photos.map((x) => x.id).join() === "ph-b");
ok("merge: photos uploaded together keep their order — merging the same file again changes nothing", (() => { const a = P({ photos: [ph("c"), ph("a"), ph("b")] }), m = L.mergeProject(P(), a); return m.photos.map((x) => x.id).join() === "ph-c,ph-a,ph-b" && eq(L.mergeProject(m, a).photos, m.photos); })());
ok("merge: same thing twice adds nothing", (() => { const m = L.mergeProject(P({ photos: [ph("a")] }), P({ photos: [cap] })); return eq(L.mergeProject(m, P({ photos: [cap] })).photos, m.photos); })());

/* -------------------------------- 이름 -------------------------------- */
const path = L.photoPath(P(), ph("a1", { kind: "준공", caption: "1층: 로비" }));
ok("zip name: readable, safe on Windows, id recoverable", path === "사진/하남도서관_층별 안내 사인/준공_2026-09-10_1층 로비 (ph-a1).jpg" && L.idFromPath(path) === "ph-a1" && L.idFromPath("사진/a.jpg") === null && L.idFromPath("x (ph-../..).jpg") === null, path);

/* -------------------------------- 치우기 -------------------------------- */
const raw = (ids, extra = {}) => JSON.stringify({ projects: [{ photos: ids.map((id) => ({ id })), ...extra }] });
ok("sweep: 'deleted' list is not a use", eq([...L.photoRefs(raw(["ph-a"], { deletedPhotos: ["ph-b"] }), [])], ["ph-a"]));
ok("sweep: recovery copies count, even ones that can't be parsed", eq([...L.photoRefs(raw(["ph-a"]), [raw(["ph-c"]), '{"projects":[{"photos":[{"id":"ph-d"'])].sort(), ["ph-a", "ph-c", "ph-d"]));
ok("sweep: unreadable or missing state → null, nothing is touched", L.photoRefs(null, []) === null && L.photoRefs("{broken", []) === null && L.photoRefs("{}", []) === null && eq(L.sweepPlan([{ id: "ph-x" }], null, now), { mark: [], clear: [], drop: [] }));
const day = 86400000;
ok("sweep: a day counted from when it stopped being used, however old the photo", eq(L.sweepPlan([{ id: "ph-a" }, { id: "ph-b" }, { id: "ph-c", gone: now - day / 2 }, { id: "ph-d", gone: now - 2 * day }, { id: "ph-e", gone: now - 2 * day }], new Set(["ph-a", "ph-e"]), now), { mark: ["ph-b"], clear: ["ph-e"], drop: ["ph-d"] }));

/* -------------------------------- 종이 -------------------------------- */
ok("board: pages and cut height", eq(L.chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]) && L.cutHeight([ph("a")], 4) === 67 && L.cutHeight([ph("a"), ph("b", { w: 1200, h: 1600 })], 4) === 99 && L.cutHeight([ph("b", { w: 1200, h: 1600 })], 6) === 60 && L.cutHeight([ph("w", { w: 1600, h: 300 })], 4) === 40);

/* -------------------------------- 기록 -------------------------------- */
const acts = L.projectActivity(P({ photos: [ph("a", { caption: "비밀번호 1234" }), ph("b"), ph("c", { kind: "준공" })] })).filter((a) => a.kind === "photo");
ok("activity: one line per upload and kind, captions left out", acts.length === 2 && acts[0].title === "현장 사진 2장" && !JSON.stringify(acts).includes("1234"));

finish();
