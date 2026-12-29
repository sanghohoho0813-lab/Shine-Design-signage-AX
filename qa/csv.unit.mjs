/* CSV 가져오기 단위 테스트 (v19) — 브라우저 없이 lib/csv.ts만 빠르게 확인한다.
   실행: npm run qa:unit
   자세히 보려면 VERBOSE=1. */
import { loadLib, suite } from "./ts-load.mjs";
const { parseCsv, detectDelimiter, decodeCsvBytes, parseAmount, normalizeDate, normalizeStage, mapProjectRows, amountHint } = await loadLib("csv", "amount");
const { ok, finish } = suite();
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// 구분자 · 따옴표 · 줄바꿈
ok("delimiter: comma", detectDelimiter("a,b,c\n1,2,3") === ",");
ok("delimiter: tab (Excel copy)", detectDelimiter("발주처\t사업명\t단계\n가\t나\t다") === "\t");
ok("delimiter: semicolon", detectDelimiter("a;b;c\n1;2;3") === ";");
ok("delimiter: commas inside quotes don't count", detectDelimiter('"a,b,c"\td\n') === "\t");
ok("parse: quoted comma, escaped quote, embedded newline", eq(parseCsv('a,b\n"1,000","말 ""큰"" 따옴표\n둘째 줄"\n'), [["a", "b"], ["1,000", '말 "큰" 따옴표\n둘째 줄']]));
ok("parse: CRLF + BOM + blank lines skipped", eq(parseCsv("﻿a,b\r\n1,2\r\n\r\n,\r\n3,4"), [["a", "b"], ["1", "2"], ["3", "4"]]));
ok("parse: TSV keeps commas in cells", eq(parseCsv("발주처\t견적금액\n하남시\t45,000,000"), [["발주처", "견적금액"], ["하남시", "45,000,000"]]));
ok("parse: inch mark mid-cell stays literal", eq(parseCsv('a,b\n12" 모니터,2'), [["a", "b"], ['12" 모니터', "2"]]));

// 인코딩 — '발주처,사업명\n하남시,안내사인' 의 EUC-KR 바이트
const eucKr = Uint8Array.from([0xb9, 0xdf, 0xc1, 0xd6, 0xc3, 0xb3, 0x2c, 0xbb, 0xe7, 0xbe, 0xf7, 0xb8, 0xed, 0x0a, 0xc7, 0xcf, 0xb3, 0xb2, 0xbd, 0xc3, 0x2c, 0xbe, 0xc8, 0xb3, 0xbb, 0xbb, 0xe7, 0xc0, 0xce]);
const dk = decodeCsvBytes(eucKr.buffer);
ok("encoding: EUC-KR bytes decoded as Korean", dk.encoding === "euc-kr" && dk.text === "발주처,사업명\n하남시,안내사인", JSON.stringify(dk));
const du = decodeCsvBytes(new TextEncoder().encode("발주처,사업명\n하남시,안내사인").buffer);
ok("encoding: UTF-8 stays UTF-8", du.encoding === "utf-8" && du.text.startsWith("발주처"));

// 금액
const amounts = { "45,000,000": 45000000, "₩38,000,000": 38000000, "4500만": 45000000, "4,500만원": 45000000, "1.2억": 120000000, "1억 2천만": 120000000, "3억5000만": 350000000, "500백만": 500000000, "-": 0, "": 0, "12.6": 13 };
for (const [k, v] of Object.entries(amounts)) ok(`amount: '${k}' → ${v}`, parseAmount(k) === v, String(parseAmount(k)));
ok("amount: garbage is NaN", Number.isNaN(parseAmount("abc")) && Number.isNaN(parseAmount("2천")) && Number.isNaN(parseAmount("-5")));

// 날짜
const dates = { "2026-11-30": "2026-11-30", "2026.11.30": "2026-11-30", "2026. 11. 30.": "2026-11-30", "2026/1/5": "2026-01-05", "2026년 11월 30일": "2026-11-30", "2026-11-30 00:00:00": "2026-11-30" };
for (const [k, v] of Object.entries(dates)) ok(`date: '${k}' → ${v}`, normalizeDate(k) === v, String(normalizeDate(k)));
ok("date: impossible / partial dates rejected", normalizeDate("2026-02-30") === null && normalizeDate("11/30") === null && normalizeDate("미정") === null);

// 단계
const stages = { 견적: "견적", "제작 중": "제작", 디자인단계: "디자인", 설치예정: "설치", 시공: "설치", 완료: "완료", 현장실사: "현장·요구사항", "현장·요구사항": "현장·요구사항", 계약: "승인", 준공: "완료" };
for (const [k, v] of Object.entries(stages)) ok(`stage: '${k}' → ${v}`, normalizeStage(k) === v, String(normalizeStage(k)));
ok("stage: unknown stays null", normalizeStage("보류") === null && normalizeStage("접수대기") === "문의" && normalizeStage("") === null);

// 행 매핑
const team = ["권유진", "박실장", "이팀장"];
const m1 = mapProjectRows(parseCsv("발주처\t사업명\t단계\t납기\t견적금액\t담당자\t리스크\t색상\n하남시\t안내사인\t제작 중\t2026. 12. 1.\t4,500만\t박실장\t상\t파랑\n구리시\t실명사인\t\t\t\t\t\t"), { team, existing: [] });
const a = m1.rows[0].project, b = m1.rows[1].project;
ok("rows: TSV with Korean values maps cleanly", m1.rows[0].status === "ok" && a.stage === "제작" && a.deadline === "2026-12-01" && a.budget === 45000000 && a.risk === "높음" && a.owner === "박실장", JSON.stringify(m1.rows[0]));
ok("rows: blanks fall back to 문의 · 미정 · 미배정 · 낮음 · 0", m1.rows[1].status === "ok" && b.stage === "문의" && b.deadline === "미정" && b.owner === "미배정" && b.risk === "낮음" && b.budget === 0);
ok("rows: unknown header reported, not fatal", eq(m1.unknownHeaders, ["색상"]) && m1.missingRequired.length === 0);
const m2 = mapProjectRows(parseCsv("고객,건명\nA,B\nA,B\n A , B "), { team, existing: [] });
ok("rows: alias headers + in-file duplicate skipped", m2.rows[0].status === "ok" && m2.rows[1].status === "error" && m2.rows[2].status === "error");
const m3 = mapProjectRows(parseCsv("단계,납기\n견적,2026-12-01"), { team, existing: [] });
ok("rows: missing 발주처/사업명 header reported", eq(m3.missingRequired, ["client", "name"]));
const m4 = mapProjectRows(parseCsv("발주처,사업명,디자인비,자재비\nA,B,500만,abc"), { team, existing: [] });
ok("rows: bad cost value rejects the row", m4.rows[0].status === "error");
const m5 = mapProjectRows(parseCsv("발주처,사업명,디자인비\nA,B,500만"), { team, existing: [] });
ok("rows: costs without budget warn about Margin", m5.rows[0].status === "warn" && m5.rows[0].project.costs.design === 5000000);
ok("rows: empty input reports missing header", eq(mapProjectRows([], { team, existing: [] }).missingRequired, ["client", "name"]));

// v20 — 엑셀 일련번호 날짜 · 발주처 연락처 · 입력 폼과 같은 금액 규칙
ok("date: Excel serial 46346 → 2026-11-20", normalizeDate("46346") === "2026-11-20", String(normalizeDate("46346")));
ok("date: serial with time part", normalizeDate("46346.75") === "2026-11-20");
ok("date: 5-digit number outside 2000~2099 rejected", normalizeDate("12345") === null && normalizeDate("99999") === null);
const m6 = mapProjectRows(parseCsv("발주처,사업명,담당자,발주처담당자,연락처,이메일\nA,B,박실장,김주무관,031-123-4567,kim@a.go.kr\nC,D,이팀장,,,"), { team, existing: [] });
ok("rows: client contact kept apart from our owner", m6.rows[0].project.owner === "박실장" && m6.rows[0].project.contact.name === "김주무관" && m6.rows[0].project.contact.phone === "031-123-4567" && m6.rows[0].status === "ok");
ok("rows: no contact → no empty object", !("contact" in m6.rows[1].project));
ok("amount hint: shows won only for 만/억, warns on garbage", amountHint("1.2억").text === "= 120,000,000원" && amountHint("45,000,000") === null && amountHint("어쩌구").bad === true && amountHint("") === null);

finish();
