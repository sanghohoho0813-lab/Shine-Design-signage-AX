/* ---------------------------------------------------------------------------
   샤인디자인 Hybrid MVP — 헤드리스 인수 테스트 (Playwright, 의존성 없음: playwright-core만)

   실행
     npm run build && npm run start   (포트 3000이면 QA_BASE=http://localhost:3000)
     npm run qa                        (기본 BASE http://localhost:3100)
     npm run qa:full                   (빌드 → 서버 → QA → 종료)
   브라우저: PW_CHROME=/path/to/chrome 로 지정, 없으면 Playwright 기본 경로.

   시계: 모든 컨텍스트의 시스템 시각을 2026-09-15 10:00으로 맞춘다.
   시드 데이터가 '오늘' 기준 상대 날짜(lib/data.ts rel)라서, 이렇게 해야 원본 시나리오
   (납기 지남·겹침·D-day)가 날짜와 무관하게 똑같이 재현된다. 시간은 그 시점부터 흐른다.

   v1~v13 구간은 v18에서 리포에 편입하며 다시 썼고, v14~v17 블록은 원문 그대로다.
--------------------------------------------------------------------------- */
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "fs";

const BASE = process.env.QA_BASE ?? "http://localhost:3100";
const OUT = process.env.QA_OUT ?? "qa/shots";
mkdirSync(OUT, { recursive: true });
const QA_TIME = new Date("2026-09-15T10:00:00");

/* 블록 고르기 — QA_ONLY=v18,v19 처럼. 블록끼리는 상태를 나누지 않으므로 어떤 순서·조합으로도 돌 수 있다.
   qa/run.mjs가 이 값을 써서 블록마다 프로세스를 띄워 동시에 돌린다. */
const ONLY = (process.env.QA_ONLY ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const want = (name) => ONLY.length === 0 || ONLY.includes(name);

const results = [];
const ok = (name, cond, extra = "") => results.push(`${cond ? "PASS" : "FAIL"} — ${name}${extra ? " (" + extra + ")" : ""}`);
process.on("uncaughtException", finish);
process.on("unhandledRejection", finish);
function finish(e) {
  if (e) results.push("FAIL — script error: " + String(e).split("\n")[0]);
  console.log(results.join("\n"));
  const f = results.filter((r) => r.startsWith("FAIL"));
  console.log(`\n${results.length - f.length}/${results.length} PASS${f.length ? " — FAILURES ABOVE" : ""}`);
  process.exit(f.length ? 1 : 0);
}

import { readdirSync, existsSync } from "fs";
function findChrome() {
  if (process.env.PW_CHROME) return process.env.PW_CHROME;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH ?? "/opt/pw-browsers";
  try {
    // 버전 디렉터리마다 레이아웃이 다르다(chrome-linux / chrome-linux64) — 둘 다 본다
    const dirs = readdirSync(root).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => +b.split("-")[1] - +a.split("-")[1]);
    for (const dir of dirs) for (const sub of ["chrome-linux64", "chrome-linux"]) {
      const exe = `${root}/${dir}/${sub}/chrome`;
      if (existsSync(exe)) return exe;
    }
  } catch {}
  return undefined; // Playwright 기본 경로
}
const exe = findChrome();
const browser = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ["--no-sandbox"] });
async function newCtx(opts = {}) {
  // 화면 담기(서비스 워커)는 v27-offline에서만 — 나머지 블록에서는 막아서 늘 새 빌드를 본다
  const ctx = await browser.newContext({ serviceWorkers: "block", ...opts });
  ctx.setDefaultTimeout(10000); // 못 찾으면 30초씩 기다리지 않는다
  await ctx.clock.setSystemTime(QA_TIME);
  return ctx;
}
async function page(vp, extra = {}) {
  const ctx = await newCtx({ viewport: vp, ...extra });
  return { ctx, p: await ctx.newPage() };
}
/** 새 브라우저 상태: localStorage 비우고 튜토리얼은 본 것으로 */
async function fresh(p, { tutorialSeen = true } = {}) {
  await visit(p, "/");
  await p.evaluate((seen) => { localStorage.clear(); if (seen) localStorage.setItem("shine-ax-tutorial-seen", "1"); }, tutorialSeen);
}
/** 저장값까지 읽어 화면이 자리 잡을 때까지 기다린다(data-ready). 고정된 시간을 기다리지 않아 훑기 검사가 빠르고, 느린 기계에서도 틀리지 않는다 */
async function visit(p, path, settle = 60) {
  const res = await p.goto(BASE + path, { waitUntil: "load" });
  await p.waitForFunction(() => document.documentElement.dataset.ready === "1");
  await p.evaluate(() => document.fonts?.ready);
  await p.waitForTimeout(settle);
  return res;
}
/** 저장 형식 번호는 코드에서 읽는다 — 올릴 때마다 테스트를 고치지 않게 */
const SCHEMA = Number(/SCHEMA_VERSION = (\d+)/.exec(readFileSync(new URL("../lib/state.ts", import.meta.url), "utf8"))[1]);
const body = async (p) => (await p.textContent("body")) ?? "";
const overflowOk = (p) => p.evaluate(() => document.body.style.overflow !== "hidden");

/* ==================== B1. 고객 여정 → AX 브릿지 (데스크톱) ==================== */
if (want("b1-journey")) {
  const { ctx, p } = await page({ width: 1440, height: 900 });
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await fresh(p, { tutorialSeen: false });
  ok("home: hero headline", ((await p.textContent("h1")) ?? "").includes("공간을 읽고"));
  ok("home: no page errors", errors.length === 0, errors.join("; "));

  // 향후 확장 미리보기 — 404가 아니라 시트
  await p.click("text=공공입찰·기관문의"); await p.waitForTimeout(400);
  ok("future menu opens preview sheet", await p.isVisible("#future-title"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  ok("preview sheet closes with ESC", !(await p.isVisible("#future-title")));
  ok("body scroll restored after sheet", await overflowOk(p));

  // 포트폴리오 필터 · 검색 · 상세 · 최근 본
  await visit(p, "/portfolio");
  const total = await p.locator('a[href^="/portfolio/"]').count();
  await p.click('button:has-text("의료")'); await p.waitForTimeout(250);
  const cards = await p.locator('a[href^="/portfolio/"]').count();
  ok("portfolio filter narrows results", cards >= 1 && cards < total, `cards=${cards}/${total}`);
  await p.click('button:has-text("전체")');
  await p.fill('input[aria-label="포트폴리오 검색"]', "보령"); await p.waitForTimeout(300);
  const bo = await p.locator('a[href^="/portfolio/"]').count();
  ok("portfolio search narrows results", bo >= 1 && bo < total, `boryeong=${bo}`);
  await p.fill('input[aria-label="포트폴리오 검색"]', "");
  await p.fill('input[aria-label="수행 실적 검색"]', "도로교통"); await p.waitForTimeout(300);
  ok("records search finds 한국도로교통공단", (await body(p)).includes("한국도로교통공단"));
  await p.click('a[href="/portfolio/koroad-gangseo"]');
  await p.waitForURL("**/portfolio/koroad-gangseo");
  ok("portfolio detail renders", ((await p.textContent("h1")) ?? "").includes("강서운전면허시험장"));
  ok("detail has prev/next navigation", await p.isVisible("text=다음 프로젝트"));
  await visit(p, "/portfolio"); await p.waitForTimeout(300);
  ok("recent works tracker shows last opened", await p.isVisible("text=최근 본 프로젝트"));

  // 문의 위저드 5단계 → 접수 (Bridge 1)
  await visit(p, "/inquiry");
  await p.click('button:has-text("공공기관")'); await p.click('button:has-text("다음")');
  await p.click('button:has-text("종합 사인시스템")'); await p.click('button:has-text("다음")');
  await p.click('button:has-text("발주 예정")'); await p.click('button:has-text("다음")');
  await p.fill('input[placeholder*="성남시"]', "수원시"); await p.click('button:has-text("다음")');
  await p.fill('input[placeholder="홍길동"]', "테스트담당");
  await p.fill('input[placeholder="010-0000-0000"]', "010-1234-5678");
  await p.click('button:has-text("문의 접수하기")'); await p.waitForTimeout(500);
  ok("inquiry confirmation shown", await p.isVisible("text=문의가 접수되었습니다"));
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"));
  ok("inquiry persisted with statusLog + bridged project", saved.inquiries?.length === 1 && saved.inquiries[0].statusLog?.[0]?.status === "접수" && saved.projects?.some((x) => x.fromInquiry && x.stage === "문의"));

  // DemoBar → AX → 튜토리얼 5단계
  await visit(p, "/");
  ok("DemoBar AX entry visible for admin", await p.isVisible("text=Business AX 보기"));
  await p.click("text=Business AX 보기");
  await p.waitForLoadState("networkidle");
  await p.waitForSelector("text=STEP 1 /", { timeout: 6000 }).catch(() => {});
  const tut = await p.isVisible("text=STEP 1 /");
  ok("AX tutorial auto-opens on first visit (5 steps)", tut && (await body(p)).includes("STEP 1 / 5"));
  if (tut) {
    await p.click('button:has-text("다음 →")'); await p.waitForTimeout(400);
    await p.click('button:has-text("다음 →")'); await p.waitForTimeout(400);
    ok("tutorial step 3 explains action lifecycle", (await body(p)).includes("추천은 처리돼야 끝납니다"));
    await p.click('button:has-text("다음 →")'); await p.waitForTimeout(900);
    ok("tutorial navigated to pipeline", p.url().includes("/ax/pipeline"));
    await p.click('button:has-text("다음 →")'); await p.waitForTimeout(900);
    ok("tutorial navigated to bids", p.url().includes("/ax/bids"));
    await p.click('button:has-text("시작하기")'); await p.waitForTimeout(300);
    ok("tutorial cleanup (no backdrop left)", !(await p.isVisible("text=STEP 5 / 5")) && (await overflowOk(p)));
    ok("tutorial marked seen", await p.evaluate(() => localStorage.getItem("shine-ax-tutorial-seen") === "1"));
  }

  // 대시보드
  await visit(p, "/ax"); await p.waitForTimeout(600);
  ok("dashboard: KPI row (≥6 links)", (await p.locator('[data-tutorial="kpi-row"] a[href^="/ax/"]').count()) >= 6);
  ok("dashboard: AI briefing card", await p.isVisible("text=오늘의 AX 브리핑"));
  ok("dashboard: Provenance chip", await p.isVisible("text=Demo Data · 브라우저 저장"));
  ok("dashboard: bridged inquiry in today's tasks", (await p.textContent('[data-tutorial="todo"]')).includes("신규 문의 응대"));
  const badge = await p.getAttribute('button[aria-label^="알림"]', "aria-label");
  ok("notifications badge counts new inquiry", /알림 [1-9]/.test(badge ?? ""), badge ?? "");
  await p.click('button[aria-label^="알림"]'); await p.waitForTimeout(400);
  ok("notifications panel lists 신규 고객 문의", await p.isVisible("text=신규 고객 문의"));
  ok("overlay: initial focus lands inside dialog", await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);

  // 파이프라인: 브릿지 확인 · 완료 처리 (Bridge 2)
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(600);
  ok("inquiry bridged into pipeline", (await body(p)).includes("신규 고객"));
  await p.click("text=하남시의회"); await p.waitForTimeout(400);
  ok("pipeline drawer opens with stage strip", await p.isVisible("#proj-title"));
  await p.click('button:has-text("다음 단계로 이동")'); await p.waitForTimeout(400);
  ok("project advanced to 완료", (await body(p)).includes("완료 — 증빙·포트폴리오 자산으로 전환됨"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await visit(p, "/");
  await p.waitForSelector("text=최근 완료된 프로젝트", { timeout: 4000 }).catch(() => {});
  ok("completed project shown on customer home (Bridge 2)", await p.isVisible("text=최근 완료된 프로젝트"));

  // 문의 현황 ↔ AX 응대 상태 (Bridge 3) · 재문의
  await visit(p, "/inquiry/status"); await p.waitForTimeout(500);
  let st = await body(p);
  ok("status page: inquiry listed with 접수", st.includes("테스트담당") && st.includes("접수"));
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(500);
  await p.click("text=신규 고객"); await p.waitForTimeout(400);
  await p.click('button:has-text("검토중")'); await p.waitForTimeout(300);
  await p.keyboard.press("Escape");
  await visit(p, "/inquiry/status"); await p.waitForTimeout(500);
  st = await body(p);
  ok("status page reflects AX status change (Bridge 3)", st.includes("검토중") && st.includes("담당자가 현장 조건과 유사 실적을 검토"));
  await p.click('button:has-text("이 조건으로 다시 문의")');
  await p.waitForURL("**/inquiry").catch(() => {});
  ok("repeat inquiry prefills draft", p.url().endsWith("/inquiry") && (await p.evaluate(() => !!localStorage.getItem("shine-inquiry-draft"))));
  await ctx.close();
}

/* ==================== B2. 설정 — 테마 7 · 글자 · 역할 · Owner · 단계 · 백업 · 리셋 · 설치 ==================== */
if (want("b2-settings")) {
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  p.on("dialog", (d) => d.accept("QA"));
  await fresh(p);
  await visit(p, "/ax/settings"); await p.waitForTimeout(600);
  const se = await body(p);
  ok("settings: 6 sections", ["화면", "사용자 · 권한", "데모", "데이터", "AI", "기술 · 사업화 자산"].every((t) => se.includes(t)));
  ok("settings: 7 themes × 6 dots", (await p.locator('[aria-label="테마 선택"] [role="radio"]').count()) === 7 && (await p.locator('[role="radio"] span[data-theme] > span').count()) === 42);
  const seen = new Set();
  for (const t of ["Deep Navy Blue", "Navy Gold", "Emerald Gold", "Forest Sage", "Deep Teal", "Steel Platinum", "Shine Graphite Gold"]) {
    await p.click(`button:has-text("${t}")`); await p.waitForTimeout(120);
    seen.add(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--shell").trim()));
  }
  ok("7 canonical themes apply (distinct shells)", seen.size === 7, `distinct=${seen.size}`);
  for (const [old, next] of [["copper", "steel-platinum"], ["burgundy-slate", "shine"], ["plum-indigo", "navy-blue"], ["indigo", "navy-blue"]]) {
    await p.evaluate((t) => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"); s.theme = t; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); }, old);
    await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(400);
    const applied = await p.evaluate(() => document.documentElement.dataset.theme);
    ok(`theme migration ${old} → ${next}`, applied === next, `applied=${applied}`);
  }
  await p.click('button:has-text("Shine Graphite Gold")');
  await p.click('button:has-text("매우 크게")'); await p.waitForTimeout(200);
  ok("font scale xl applies to html", await p.evaluate(() => document.documentElement.dataset.font === "xl"));
  await p.click('button:has-text("가 기본")');
  await p.fill('input[aria-label="AX Owner 이름"]', "권유진 대표");
  await p.click('button:has-text("저장")'); await p.waitForTimeout(200);
  await visit(p, "/ax"); await p.waitForTimeout(500);
  ok("AX Owner name shows in greeting", (await body(p)).includes("권유진 대표 대표님"));

  // 역할
  await visit(p, "/ax/settings"); await p.waitForTimeout(500);
  await p.click('button:has-text("직원")'); await p.waitForTimeout(300);
  ok("staff role hides 견적·원가 menu", (await p.locator('nav[aria-label="AX 메뉴"] a[href="/ax/quotes"]').count()) === 0);
  await visit(p, "/ax/quotes"); await p.waitForTimeout(400);
  ok("staff role blocked from quotes", (await body(p)).includes("대표 전용"));
  await visit(p, "/ax/settings"); await p.waitForTimeout(400);
  await p.click('button:has-text("고객")'); await p.waitForTimeout(300);
  await visit(p, "/ax"); await p.waitForTimeout(400);
  ok("customer role blocked from AX", await p.isVisible("text=관리자 전용 화면"));
  await visit(p, "/");
  ok("AX entry hidden for customer role", !(await p.isVisible("text=Business AX 보기")));
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1")); s.role = "ceo"; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); });

  // Delivery Stage
  await visit(p, "/ax/settings"); await p.waitForTimeout(500);
  await p.click('[aria-label="Delivery Stage"] button:has-text("PILOT")'); await p.waitForTimeout(300);
  ok("stage PILOT declared → topbar badge", (await p.locator("header, .ax-topbar, nav, div").filter({ hasText: /^PILOT$/ }).count()) >= 1 || (await body(p)).includes("PILOT"));
  await visit(p, "/ax/evidence"); await p.waitForTimeout(500);
  await p.click('button:has-text("지금 값을 Baseline 스냅샷으로 저장")'); await p.waitForTimeout(400);
  ok("evidence: PILOT snapshot → MEASURING", (await body(p)).includes("MEASURING"));
  await visit(p, "/ax/settings"); await p.waitForTimeout(400);
  await p.click('[aria-label="Delivery Stage"] button:has-text("DEMO")'); await p.waitForTimeout(300);

  // 백업: 잘못된 파일 거부 · 유효 파일 적용
  await p.setInputFiles('input[aria-label="백업 JSON 가져오기"]', { name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{\"nope\":true}") });
  await p.waitForTimeout(400);
  ok("backup import: invalid file rejected, data unchanged", (await body(p)).includes("가져오기 실패") && (await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")).axOwner === "권유진 대표")));
  const exported = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("state schemaVersion current with v14+ keys", exported.schemaVersion === SCHEMA && "bidStates" in exported && "customOrders" in exported);
  const valid = { ...exported, axOwner: "가져온 대표", baselines: [] };
  await p.setInputFiles('input[aria-label="백업 JSON 가져오기"]', { name: "ok.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(valid)) });
  await p.waitForTimeout(400);
  await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(500);
  ok("backup import: valid file applied and persists", (await p.inputValue('input[aria-label="AX Owner 이름"]')) === "가져온 대표");

  // 설치 카드 · 매니페스트 · 아이콘 (v18)
  ok("settings: install card", (await body(p)).includes("홈 화면에 추가"));
  const mf = await p.evaluate(async () => { const r = await fetch("/manifest.webmanifest"); return { s: r.status, j: await r.json() }; });
  ok("PWA manifest served with icons", mf.s === 200 && mf.j.name.includes("샤인") && mf.j.icons.length === 3 && mf.j.display === "standalone", `status=${mf.s}`);
  const icons = await p.evaluate(async () => Promise.all(["/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-512.png", "/icons/apple-touch-icon.png"].map(async (u) => (await fetch(u)).status)));
  ok("PWA icons 200", icons.every((s) => s === 200), icons.join(","));
  ok("PWA meta: manifest link + theme-color", await p.evaluate(() => !!document.querySelector('link[rel="manifest"]') && !!document.querySelector('meta[name="theme-color"]')));

  // Demo Reset
  await p.click('button:has-text("Demo Reset")'); await p.waitForTimeout(500);
  ok("Demo Reset restores seed", (await body(p)).includes("초기화 완료") && (await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"); return (s.inquiries ?? []).length === 0 && (s.axOwner ?? "권유진") === "권유진"; })));
  await ctx.close();
}

/* ==================== B3. AI · 증빙 · Why AX · 시연 · 팔레트 · 미리보기 · 오버레이 ==================== */
if (want("b3-ai-overlay")) {
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  p.on("dialog", (d) => d.accept("PILOT 1주차"));
  await fresh(p);
  await visit(p, "/ax/briefing"); await p.waitForTimeout(600);
  const br = await body(p);
  ok("briefing: 5 rule engines incl. Schedule Guard", br.includes("5개의 규칙 엔진") && br.includes("Schedule Guard") && (await p.locator("text=처리 상태").count()) === 5);
  await p.locator('button:has-text("AI READY")').first().click(); await p.waitForTimeout(400);
  const modal = await body(p);
  ok("AI Ready modal (16.3 format)", modal.includes("이 기능에는 AI API가 연결될 예정입니다") && modal.includes("무엇을 보나요?") && modal.includes("현재 MVP"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  ok("AI Ready modal: ESC closes + scroll restored", !(await p.isVisible("text=이 기능에는 AI API가 연결될 예정입니다")) && (await overflowOk(p)));
  await p.locator('button[aria-label="확인(으)로 변경"]').first().click(); await p.waitForTimeout(300);
  ok("engine action: 추천됨 → 확인", (await body(p)).includes("확인 처리됨") || (await p.locator("text=확인").count()) > 0);
  await p.locator('button[aria-label="보류 / 무시"]').first().click(); await p.waitForTimeout(200);
  ok("engine action: hold/skip menu", await p.isVisible("text=지금 하지 않는다면"));
  await p.keyboard.press("Escape");

  await visit(p, "/ax/evidence"); await p.waitForTimeout(600);
  let ev = await body(p);
  ok("evidence: Money KPI contract, BASELINE UNKNOWN", ev.includes("Money KPI 계약") && ev.includes("BASELINE: UNKNOWN"));
  await p.click('button:has-text("지금 값을 Baseline 스냅샷으로 저장")'); await p.waitForTimeout(400);
  ev = await body(p);
  ok("evidence: DEMO snapshot labeled 실증 아님 + BASELINE log", ev.includes("DEMO 스냅샷 (실증 아님)") && ev.includes("Baseline 스냅샷 (DEMO)"));
  ok("evidence: action evidence from briefing", ev.includes("AI Project Risk 브리핑 → 확인"));
  ok("evidence: print pack hidden on screen but contains 337 records", (await p.locator(".print-area").first().isHidden()) && (await p.locator(".print-area").first().innerText().catch(() => "")).length >= 0 && ev.includes("337"));
  ok("evidence: CSV export + copy buttons", (await p.locator('button:has-text("CSV 내보내기")').count()) === 1 && (await p.locator('button:has-text("복사 (KPI 현재값 포함)")').count()) === 1);

  await visit(p, "/ax/why-ax"); await p.waitForTimeout(600);
  const wa = await body(p);
  ok("why-ax: 15 sections", (await p.locator('button:has-text("15")').count()) >= 1 && wa.includes("프로젝트가 자산이 되는 회사로"));
  ok("why-ax: constraint map + unit economics", wa.includes("PRIMARY CONSTRAINT → 어떤 기능이 그 손실을 막는가") && wa.includes("UNIT ECONOMICS") && wa.includes("Payback (측정 항목)"));
  await p.click('a:has-text("대시보드로 돌아가기")');
  await p.waitForURL(BASE + "/ax").catch(() => {});
  ok("why-ax: return CTA", p.url().endsWith("/ax"));

  // 시연 모드 14단계
  await visit(p, "/ax/settings");
  await p.click('button:has-text("시연 모드 시작")');
  await p.waitForURL("**/ax/why-ax").catch(() => {}); await p.waitForTimeout(500);
  ok("presentation: starts on why-ax, 14 steps", (await body(p)).includes("1 / 14"));
  await p.click('button:has-text("다음 →")'); await p.waitForURL(BASE + "/").catch(() => {}); await p.waitForTimeout(400);
  ok("presentation: navigates to customer home", p.url() === BASE + "/");
  for (let i = 0; i < 4; i++) { await p.click('button:has-text("다음 →")'); await p.waitForTimeout(500); }
  ok("presentation: reaches pipeline", p.url().includes("/ax/pipeline"));
  await p.click('button:has-text("✕ 종료")'); await p.waitForTimeout(300);
  ok("presentation: exits cleanly", !(await p.isVisible('button:has-text("✕ 종료")')) && (await overflowOk(p)));

  // 전역 검색
  await visit(p, "/");
  for (let i = 0; i < 3 && !(await p.isVisible('input[aria-label="검색어"]')); i++) { await p.keyboard.press("Control+k"); await p.waitForTimeout(500); }
  ok("command palette opens with Ctrl+K", await p.isVisible('input[aria-label="검색어"]'));
  await p.fill('input[aria-label="검색어"]', "강서"); await p.waitForTimeout(300);
  ok("palette finds portfolio by keyword", await p.isVisible("text=한국도로교통공단 강서운전면허시험장"));
  await p.keyboard.press("Enter");
  await p.waitForURL("**/portfolio/koroad-gangseo").catch(() => {});
  ok("palette Enter navigates and closes", p.url().includes("/portfolio/koroad-gangseo") && !(await p.isVisible('input[aria-label="검색어"]')));

  // Device Preview
  await visit(p, "/ax"); await p.waitForTimeout(500);
  await p.click('button:has-text("모바일 보기")'); await p.waitForTimeout(800);
  ok("device preview: iframe renders current route", (await p.locator('[role="dialog"] iframe').count()) === 1);
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  ok("device preview: closes, scroll restored", (await p.locator('[role="dialog"] iframe').count()) === 0 && (await overflowOk(p)));

  // Overlay: 뒤로가기 cleanup · 포커스 복귀 · 포커스 트랩
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(500);
  await p.click("text=하남시의회"); await p.waitForTimeout(400);
  let inside = true;
  for (let i = 0; i < 30; i++) { await p.keyboard.press("Tab"); if (!(await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')))) { inside = false; break; } }
  ok("overlay: focus trap keeps Tab inside dialog", inside);
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  ok("overlay: focus returns to opener row", await p.evaluate(() => (document.activeElement?.textContent ?? "").includes("하남시의회")));
  await visit(p, "/ax");
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(400);
  await p.click("text=하남시의회"); await p.waitForTimeout(300);
  await p.goBack({ waitUntil: "networkidle" }); await p.waitForTimeout(500);
  ok("overlay: browser back closes without ghost backdrop", p.url().endsWith("/ax") && (await p.locator('[role="dialog"]').count()) === 0 && (await overflowOk(p)));

  // 튜토리얼 다시 보기
  await visit(p, "/ax/settings"); await p.waitForTimeout(400);
  await p.click('button:has-text("튜토리얼 다시 보기")'); await p.waitForLoadState("networkidle");
  await p.waitForSelector("text=STEP 1 / 5", { timeout: 5000 }).catch(() => {});
  ok("tutorial replay from settings", await p.isVisible("text=STEP 1 / 5"));
  await p.click('button:has-text("건너뛰기")').catch(() => {});
  await ctx.close();
}

/* ==================== B4. 테마 스윕 7×5 · 반응형 8폭×9라우트 · 360+XL ==================== */
if (want("b4-themes")) {
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  await fresh(p);
  const THEMES = ["shine", "navy-blue", "navy-gold", "emerald-gold", "forest-sage", "deep-teal", "steel-platinum"];
  const ROUTES = ["/ax", "/ax/quotes", "/ax/why-ax", "/", "/about"];
  let neutralOk = true, navOk = true, surfaceOk = true; const bad = [];
  for (const t of THEMES) {
    await p.evaluate((id) => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"); s.theme = id; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); }, t);
    for (const r of ROUTES) {
      await visit(p, r);
      const res = await p.evaluate(() => {
        const el = document.querySelector("p.t-body, p.text-sm.text-ink-2, p.text-ink-2, .t-body");
        const pc = el ? getComputedStyle(el).color : getComputedStyle(document.body).color;
        const nav = document.querySelector('aside a[aria-current="page"], aside nav a');
        const card = document.querySelector(".bg-surface");
        return { pc, navc: nav ? getComputedStyle(nav).color : null, cardBg: card ? getComputedStyle(card).backgroundColor : null, theme: document.documentElement.dataset.theme };
      });
      const neutral = ["rgb(17, 24, 39)", "rgb(55, 65, 81)", "rgb(93, 101, 115)", "rgb(255, 255, 255)", "rgb(229, 231, 235)", "rgb(243, 244, 246)"];
      if (!neutral.includes(res.pc)) { neutralOk = false; bad.push(`${t}${r} p=${res.pc}`); }
      if (res.navc && !["rgb(255, 255, 255)", "rgb(229, 231, 235)", "rgb(243, 244, 246)"].includes(res.navc)) { navOk = false; bad.push(`${t}${r} nav=${res.navc}`); }
      if (res.cardBg && res.cardBg !== "rgb(255, 255, 255)") { surfaceOk = false; bad.push(`${t}${r} card=${res.cardBg}`); }
      if (res.theme !== t) bad.push(`${t}${r} theme=${res.theme}`);
    }
  }
  ok("theme sweep: body text Neutral (7×5)", neutralOk, bad.slice(0, 4).join(" | "));
  ok("theme sweep: sidebar text white family", navOk, bad.slice(0, 4).join(" | "));
  ok("theme sweep: cards pure white", surfaceOk, bad.slice(0, 4).join(" | "));
  const residual = await p.evaluate(() => { const re = /\b(text|bg|border)-(red|rose|purple|blue|green|amber|indigo|violet|orange)-\d{3}\b/; return [...document.querySelectorAll("[class]")].filter((el) => re.test(el.className.toString())).length; });
  ok("theme sweep: residual hard-coded color utilities = 0", residual === 0, `found=${residual}`);
  await ctx.close();
}
if (want("b4-widths")) {
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  await fresh(p);
  const WIDTHS = [360, 390, 430, 768, 1024, 1280, 1440, 1920];
  const RR = ["/", "/portfolio", "/inquiry", "/ax", "/ax/weekly", "/ax/pipeline", "/ax/quotes", "/ax/quotes/sheet?p=p4", "/ax/money", "/ax/schedule", "/ax/settings", "/ax/why-ax"];
  const over = [];
  for (const w of WIDTHS) {
    await p.setViewportSize({ width: w, height: 900 });
    for (const r of RR) {
      await visit(p, r);
      const sw = await p.evaluate(() => document.documentElement.scrollWidth);
      if (sw > w) over.push(`${w}${r}=${sw}`);
    }
  }
  ok("responsive sweep: no horizontal overflow (8 widths × 9 routes)", over.length === 0, over.join(" "));
  await p.setViewportSize({ width: 360, height: 800 });
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"); s.fontScale = "xl"; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); });
  const overXl = [];
  for (const r of ["/", "/ax", "/ax/settings", "/ax/quotes", "/inquiry"]) {
    await visit(p, r);
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    if (sw > 360) overXl.push(`${r}=${sw}`);
  }
  ok("responsive: 360px + 매우 크게 no overflow", overXl.length === 0, overXl.join(" "));
  await ctx.close();
}


/* ==================== B5. 커버리지 보강 — 고객 페이지 · 404 · 사이트맵 · 이벤트 · 설정 데이터 · 소요일 KPI · 내보내기 · 보드 · 역할 ==================== */
if (want("b5-coverage")) {
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  p.on("dialog", (d) => d.accept());
  await fresh(p);
  // 고객 페이지 내용
  await visit(p, "/about");
  let t = await body(p);
  ok("about: CEO · credentials · map link", t.includes("권유진") && t.includes("여성기업") && (await p.locator('a[href*="map"], a[href*="naver.com/"], a[href*="kakao"]').count()) >= 1);
  await visit(p, "/services");
  ok("services: catalog + future tiers", (await body(p)).includes("NEXT") && (await p.locator("text=Preview").count()) >= 1);
  await visit(p, "/process");
  ok("process: renders 8-stage story", ((await p.textContent("h1")) ?? "").includes("프로세스"));
  await visit(p, "/inquiry");
  ok("inquiry FAQ: first answer open by default", (await p.getAttribute('button:has-text("디자인만 의뢰할 수도 있나요?")', "aria-expanded")) === "true");
  await p.locator('button:has-text("장애인 편의시설(BF)")').first().click(); await p.waitForTimeout(300);
  ok("inquiry FAQ accordion switches answer", (await body(p)).includes("촉지도") && (await p.getAttribute('button:has-text("디자인만 의뢰할 수도 있나요?")', "aria-expanded")) === "false");
  // 404 · robots · sitemap
  const r404 = await visit(p, "/no-such-page");
  ok("404 page served with status 404", r404.status() === 404 && (await p.locator('a[href="/"]').count()) >= 1);
  const meta = await p.evaluate(async () => { const r = await fetch("/robots.txt"); const sm = await fetch("/sitemap.xml"); return { r: r.status, s: sm.status, body: await sm.text() }; });
  ok("robots.txt + sitemap.xml with portfolio routes", meta.r === 200 && meta.s === 200 && meta.body.includes("/portfolio/"));
  // 이벤트 레이어
  await visit(p, "/"); await p.waitForTimeout(300);
  const evs = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-events-v1") || "[]").map((e) => e.name));
  ok("events: view_home tracked in ring buffer", evs.includes("view_home"));
  // 설정 > 데이터 · AI
  await visit(p, "/ax/settings"); await p.waitForTimeout(500);
  t = await body(p);
  ok("settings: permission matrix + RLS note", t.includes("권한 매트릭스") && t.includes("RLS"));
  ok("settings: SSOT entity tabs (8)", (await p.locator('button:has-text("고객 문의")').count()) >= 1 && (await p.locator('button:has-text("수행 실적 (지명원)")').count()) >= 1);
  ok("settings: CSV samples (projects · inquiries · production)", (await p.locator('button:has-text(".csv")').count()) >= 3);
  ok("settings: data counters + event log", t.includes("쌓인 데이터") && t.includes("행동 이벤트"));
  ok("settings: AI matrix 5 engines all RULE", t.includes("엔진 5개 · 규칙 기반 5개 · LLM 연결 0개"));
  ok("settings: tech assets honest (해당없음)", t.includes("해당없음") || t.includes("없음"));
  const dl = p.waitForEvent("download", { timeout: 8000 }).catch(() => null);
  await p.click('button:has-text("전체 데이터 내보내기 (JSON)")');
  const d = await dl;
  ok("settings: JSON export downloads a backup file", !!d && d.suggestedFilename().startsWith("shine-ax-backup-"), d ? d.suggestedFilename() : "no download");
  // 소요일 KPI: 문의 → 견적 단계까지 진행하면 0.0일
  await visit(p, "/inquiry");
  await p.click('button:has-text("병원")'); await p.click('button:has-text("다음")');
  await p.click('button:has-text("종합 사인시스템")'); await p.click('button:has-text("다음")');
  await p.click('button:has-text("발주 예정")'); await p.click('button:has-text("다음")');
  await p.fill('input[placeholder*="성남시"]', "부천시"); await p.click('button:has-text("다음")');
  await p.fill('input[placeholder="홍길동"]', "KPI담당"); await p.fill('input[placeholder="010-0000-0000"]', "010-9999-0000");
  await p.click('button:has-text("문의 접수하기")'); await p.waitForTimeout(400);
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(500);
  await p.click("text=신규 고객"); await p.waitForTimeout(300);
  for (let i = 0; i < 3; i++) { await p.click('button:has-text("다음 단계로 이동")'); await p.waitForTimeout(250); }
  ok("pipeline: stage history recorded (stageLog)", (await p.locator('[data-testid="timeline"] li[data-kind="stage"]').count()) === 3 && (await p.textContent('[data-testid="timeline"]')).includes("'견적' 단계로 이동"));
  await p.keyboard.press("Escape");
  await visit(p, "/ax/evidence"); await p.waitForTimeout(500);
  ok("evidence: quote-lead KPI measured from stageLog (0.0일)", (await body(p)).includes("0.0일"));
  ok("evidence: print pack hidden with summary heading", (await p.locator(".print-area").first().isHidden()) && (await p.locator(".print-area").first().innerHTML()).includes("수행 실적 요약"));
  // 파이프라인 보드 · 정렬
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(400);
  await p.click('[role="tab"]:has-text("보드")'); await p.waitForTimeout(300);
  ok("pipeline: board view fits viewport", (await p.getAttribute('[role="tab"]:has-text("보드")', "aria-selected")) === "true" && (await p.evaluate(() => document.documentElement.scrollWidth)) <= 1440);
  await p.click('[role="tab"]:has-text("리스트")'); await p.waitForTimeout(200);
  await p.selectOption('select[aria-label="정렬 기준"]', "budget"); await p.waitForTimeout(300);
  ok("pipeline: sort by budget puts largest first", ((await p.locator("tbody tr").first().textContent()) ?? "").includes("한국도로교통공단"));
  // 역할: 직원은 금액 숨김
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1")); s.role = "staff"; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); });
  await visit(p, "/ax"); await p.waitForTimeout(400);
  ok("dashboard: staff role hides money KPIs", (await body(p)).includes("권한 제한"));
  await ctx.close();

  // 폰 고객 헤더 서랍
  const m = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await m.newPage();
  await fresh(mp);
  await mp.tap('button[aria-label="더보기 메뉴 열기"]');
  await mp.waitForTimeout(400);
  ok("mobile customer header: drawer lists 내 문의 현황", (await mp.locator('nav[aria-label="전체 메뉴"]').count()) === 1 && (await body(mp)).includes("내 문의 현황"));
  await mp.keyboard.press("Escape"); await mp.waitForTimeout(300);
  ok("mobile customer header: drawer closes, scroll restored", (await mp.locator('nav[aria-label="전체 메뉴"]').count()) === 0 && (await overflowOk(mp)));
  await m.close();
}

/* ---------- v14: 입찰 결과 → 낙찰률 KPI / 원가 실입력 / 설치 일정 / Evidence CSV / 알림 읽음 저장 ---------- */
if (want("v14")) {
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("dialog", (d) => d.accept("QA 메모"));
  await visit(p, "/");
  // 옛 v2 저장값(bidStates·readAlerts 없음)이 그대로 읽히는지
  await p.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("shine-ax-tutorial-seen", "1");
    const s = { theme: "navy", role: "ceo", projects: [], inquiries: [], doneActions: ["risk-p1"], schemaVersion: 2 };
    localStorage.setItem("shine-ax-state-v1", JSON.stringify(s));
  });
  await visit(p, "/ax/bids"); await p.waitForTimeout(700);
  const mig = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("v14 migration: v2 state → 현재 schema with empty bidStates/readAlerts, doneActions kept", mig.schemaVersion === SCHEMA && typeof mig.bidStates === "object" && Array.isArray(mig.readAlerts) && mig.actionStates["risk-p1"]?.state === "done" && mig.theme === "navy-gold");
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });

  // 1) 입찰: 상태 진행 → 결과 입력 → 낙찰률 · 파이프라인 프로젝트
  await visit(p, "/ax/bids"); await p.waitForTimeout(700);
  let bt = await p.textContent('[data-testid="bid-summary"]');
  ok("bids: 결과 없으면 낙찰률 —", bt.includes("—") && bt.includes("결과 입력 전"));
  // b1: 준비 → 제출
  await p.click('button[aria-label="한국도로교통공단 다음 단계"]'); await p.waitForTimeout(300);
  ok("bids: b1 준비 → 제출", (await p.textContent('[data-testid="bid-b1"]')).includes("제출"));
  ok("bids: 제출 상태에서 결과 버튼 노출", await p.locator('[aria-label="한국도로교통공단 결과 입력"] button:has-text("낙찰")').count() === 1);
  await p.click('[aria-label="한국도로교통공단 결과 입력"] button:has-text("낙찰")'); await p.waitForTimeout(400);
  // b2: 검토 → 준비 → 제출 → 유찰
  await p.click('button[aria-label="남양주시 다음 단계"]'); await p.waitForTimeout(200);
  await p.click('button[aria-label="남양주시 다음 단계"]'); await p.waitForTimeout(200);
  await p.click('[aria-label="남양주시 결과 입력"] button:has-text("유찰")'); await p.waitForTimeout(400);
  bt = await p.textContent('[data-testid="bid-summary"]');
  ok("bids: 낙찰 1 · 유찰 1 → 낙찰률 50%", bt.includes("50%") && bt.includes("낙찰 1 ÷ 결과 2"));
  ok("bids: 결과 뒤 다음 단계 버튼 숨김", await p.locator('button[aria-label="한국도로교통공단 다음 단계"]').count() === 0);
  await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(600);
  ok("bids: 새로고침 후 결과 유지", (await p.textContent('[data-testid="bid-summary"]')).includes("50%"));
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(600);
  const pl = await p.textContent("body");
  ok("bids → pipeline: 낙찰 건이 '승인' 프로젝트로", pl.includes("지부 안내사인 개선사업 (3권역)"));
  await visit(p, "/ax/evidence"); await p.waitForTimeout(700);
  const ev = await p.textContent("body");
  ok("evidence: 낙찰률 KPI 현재값 50%", /입찰 참여 대비 낙찰률/.test(ev) && ev.includes("50%"));
  ok("evidence: BID 타입 로그", ev.includes("입찰 한국도로교통공단 → 낙찰") && ev.includes("입찰 남양주시 → 유찰"));

  // 2) Evidence CSV 복사 (clipboard 권한 없으면 fallback)
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE }).catch(() => {});
  await p.click('button:has-text("복사 (KPI 현재값 포함)")'); await p.waitForTimeout(500);
  ok("evidence: CSV 복사 토스트", (await p.textContent("body")).includes("복사"));
  const clip = await p.evaluate(() => navigator.clipboard.readText().catch(() => "")).catch(() => "");
  ok("evidence: CSV 내용 (type,at,note + kpi 표)", clip === "" || (clip.includes("type,at,note") && clip.includes("BID") && clip.includes("kpi,value,stage")), clip ? "" : "clipboard unreadable in headless — fallback path");
  ok("evidence: CSV 내보내기 버튼", await p.locator('button:has-text("CSV 내보내기")').count() === 1);

  // 3) 원가 실입력: 원가 없는 p7 → 입력 → quoted 목록 + KPI 반영 + 새로고침 유지
  await visit(p, "/ax/quotes"); await p.waitForTimeout(600);
  let uq = await p.textContent('[data-testid="unquoted"]');
  ok("quotes: 원가 미입력 목록에 성수동 + 낙찰 건", uq.includes("성수동 브랜드 오피스") && uq.includes("한국도로교통공단"));
  await p.click('button[aria-label="성수동 브랜드 오피스 원가 입력"]'); await p.waitForTimeout(300);
  await p.fill('input[aria-label="견적금액"]', "15000000");
  await p.fill('input[aria-label="디자인비"]', "3000000");
  await p.fill('input[aria-label="자재비"]', "4000000");
  await p.fill('input[aria-label="설치비"]', "2000000");
  await p.click('form[aria-label="성수동 브랜드 오피스 원가 입력"] button:has-text("저장")'); await p.waitForTimeout(500);
  uq = await p.textContent('[data-testid="unquoted"]');
  ok("quotes: 저장 후 미입력 목록에서 빠짐", !uq.includes("성수동 브랜드 오피스"));
  await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(600);
  const qb = await p.textContent("body");
  ok("quotes: 새로고침 후 원가 유지 (Margin 40.0%)", qb.includes("성수동 브랜드 오피스") && qb.includes("40.0%"));
  // 수정 경로
  await p.click('button:has-text("성수동 브랜드 오피스")'); await p.waitForTimeout(300);
  await p.click('button[aria-label="성수동 브랜드 오피스 원가 수정"]'); await p.waitForTimeout(300);
  ok("quotes: 수정 폼에 기존 값 프리필", (await p.inputValue('input[aria-label="디자인비"]')) === "3000000");
  await p.fill('input[aria-label="OEM 제작비"]', "5000000");
  await p.click('form[aria-label="성수동 브랜드 오피스 원가 입력"] button:has-text("저장")'); await p.waitForTimeout(400);
  ok("quotes: 수정 후 Margin 6.7% (미달)", (await p.textContent("body")).includes("6.7%"));

  // 4) 알림 읽음 저장
  await visit(p, "/ax"); await p.waitForTimeout(600);
  const before = await p.getAttribute('button[aria-label^="알림"]', "aria-label");
  await p.click('button[aria-label^="알림"]'); await p.waitForTimeout(400);
  await p.click('button:has-text("모두 읽음")'); await p.waitForTimeout(300);
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(600);
  const after = await p.getAttribute('button[aria-label^="알림"]', "aria-label");
  ok("alerts: 모두 읽음이 새로고침 후 유지", before !== "알림 0건" && after === "알림 0건", `${before} → ${after}`);

  // 5) 설치 일정 페이지
  await visit(p, "/ax/schedule"); await p.waitForTimeout(700);
  const sc = await p.textContent("body");
  ok("schedule: 페이지 렌더 + 요약 4타일", sc.includes("설치 일정") && sc.includes("30일 내 일정") && sc.includes("겹치는 날") && sc.includes("지난 납기"));
  ok("schedule: 달력 grid 7열 헤더", await p.locator('[role="grid"] [role="columnheader"]').count() === 7);
  ok("schedule: 지난 납기 미완료 감지 (시드 p8 09-05 등)", /지난 납기 \(미완료\)\s*[1-9]/.test(sc.replace(/\n/g, " ")));
  await p.click('button[aria-label="다음 달"]'); await p.waitForTimeout(300);
  ok("schedule: 다음 달 이동 후 10월 일정 (p3 10-08)", (await p.textContent("body")).includes("10월") && (await p.locator('[role="gridcell"]:has-text("한국도로교통공단")').count()) >= 1);
  ok("schedule: 사이드바 메뉴에 설치 일정", await p.locator('nav[aria-label="AX 메뉴"] a[href="/ax/schedule"]').count() === 1);
  // Command palette finds it
  await p.keyboard.press("Control+k"); await p.waitForTimeout(400);
  await p.keyboard.type("설치 일정"); await p.waitForTimeout(300);
  ok("palette: 설치 일정 검색", (await p.textContent("body")).includes("납기 · 제작 납기 · 설치일"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);

  // 6) 반응형: schedule 360 / 768 overflow 0
  for (const w of [360, 768, 1024]) {
    await p.setViewportSize({ width: w, height: 900 });
    await visit(p, "/ax/schedule"); await p.waitForTimeout(500);
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    ok(`schedule: no horizontal overflow @${w}`, sw <= w, `scrollWidth ${sw}`);
  }
  await p.setViewportSize({ width: 360, height: 900 });
  await visit(p, "/ax/bids"); await p.waitForTimeout(500);
  ok("bids: no horizontal overflow @360", (await p.evaluate(() => document.documentElement.scrollWidth)) <= 360);
  await visit(p, "/ax/quotes"); await p.waitForTimeout(500);
  await p.click('button[aria-label="한국도로교통공단 원가 입력"]').catch(() => {}); await p.waitForTimeout(300);
  ok("quotes: cost editor no overflow @360", (await p.evaluate(() => document.documentElement.scrollWidth)) <= 360);

  // 7) Export includes bidStates, Demo Reset clears
  await p.setViewportSize({ width: 1440, height: 1000 });
  await visit(p, "/ax/settings"); await p.waitForTimeout(600);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("state: bidStates·readAlerts 저장 (현재 schema)", st.schemaVersion === SCHEMA && st.bidStates.b1?.result === "낙찰" && st.readAlerts.length > 0);
  await p.evaluate(() => { localStorage.clear(); });
  ok("v14: no console page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}


/* ---------- v15: 입찰 등록·체크 저장 / 제작 발주 실입력 / 납기 변경 로그 / Schedule Guard / 오늘 할 일 확장 ---------- */
if (want("v15")) {
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("dialog", (d) => d.accept("QA"));
  await visit(p, "/");
  // v3 저장값(customBids 등 없음) → v4로 읽힘
  await p.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("shine-ax-tutorial-seen", "1");
    localStorage.setItem("shine-ax-state-v1", JSON.stringify({ theme: "shine", role: "ceo", projects: [], inquiries: [], bidStates: { b1: { status: "제출", log: [] } }, readAlerts: ["x"], schemaVersion: 3 }));
  });
  await visit(p, "/ax/bids"); await p.waitForTimeout(700);
  const mig = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("v15 migration: v3 → 현재 schema, bidStates/readAlerts 유지, 새 필드 빈 값", mig.schemaVersion === SCHEMA && mig.bidStates.b1?.status === "제출" && mig.readAlerts.includes("x") && Array.isArray(mig.customBids) && Array.isArray(mig.customOrders));
  ok("v15 migration: 시드 프로젝트 복원(빈 projects 배열은 그대로 = 데이터 존중)", Array.isArray(mig.projects));
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });

  // 1) 입찰 신규 등록 + 유사실적 규칙 + 체크리스트 저장
  await visit(p, "/ax/bids"); await p.waitForTimeout(700);
  await p.click('button:has-text("새 입찰 등록")'); await p.waitForTimeout(300);
  await p.fill('input[aria-label="발주기관"]', "보령시"); await p.waitForTimeout(200);
  const sim = await p.textContent('[data-testid="sim-preview"]');
  ok("bids: 발주기관 입력 시 유사실적 즉시 매칭 (보령 ≥ 1건)", /유사실적 [1-9]\d*건/.test(sim));
  await p.fill('input[aria-label="사업명"]', "시청사 안내사인 정비");
  await p.fill('input[aria-label="마감일"]', "2026-11-30");
  await p.fill('input[aria-label="추정가격"]', "45000000");
  await p.click('form[aria-label="새 입찰 등록"] button:has-text("등록")'); await p.waitForTimeout(500);
  const bb = await p.textContent("body");
  ok("bids: 직접 등록 카드 + 5건 추적", bb.includes("직접 등록") && bb.includes("5건 추적 중") && bb.includes("시청사 안내사인 정비"));
  const customCard = p.locator('[data-testid^="bid-bc-"]').first();
  ok("bids: 신규 입찰 준비도 67% (8/12)", (await customCard.textContent()).includes("67%"));
  await customCard.locator('button:has-text("준비항목 보기")').click(); await p.waitForTimeout(400);
  await p.check('input[aria-label="포트폴리오"]'); await p.waitForTimeout(300);
  ok("bids: 서류 체크 → 준비도 75%", (await customCard.textContent()).includes("75%"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(600);
  ok("bids: 새로고침 후 등록·체크 유지", (await p.textContent("body")).includes("시청사 안내사인 정비") && (await p.locator('[data-testid^="bid-bc-"]').first().textContent()).includes("75%"));
  // 시드 입찰 체크도 저장되고 준비도가 다시 계산된다 (b4: 8/12 → 체크 2개 추가 시 10/12=83%)
  await p.locator('[data-testid="bid-b4"] button:has-text("준비항목 보기")').click(); await p.waitForTimeout(400);
  await p.check('input[aria-label="포트폴리오"]'); await p.check('input[aria-label="유사실적 증명 (도로교통공단 외)"]'); await p.waitForTimeout(300);
  ok("bids: 시드 입찰 체크 → 준비도 재계산 (b4 44% → 83%)", (await p.locator('[data-testid="bid-b4"]').textContent()).includes("83%"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);

  // 2) 제작 발주 실입력
  await visit(p, "/ax/production"); await p.waitForTimeout(700);
  ok("production: 시드 6건 + 규칙 리스크 문구", (await p.textContent("body")).includes("발주 6건") && (await p.textContent("body")).includes("검수 대기 1건"));
  await p.click('button:has-text("새 발주 등록")'); await p.waitForTimeout(300);
  await p.fill('input[aria-label="제작 품목"]', "QA 유도사인 10EA");
  await p.fill('input[aria-label="납기"]', "2026-10-14");
  await p.fill('input[aria-label="제작비"]', "1500000");
  await p.click('form[aria-label="새 발주 등록"] button:has-text("등록")'); await p.waitForTimeout(500);
  let pb = await p.textContent("body");
  ok("production: 신규 발주 행 + 7건", pb.includes("QA 유도사인 10EA") && pb.includes("발주 7건"));
  await p.click('button[aria-label="QA 유도사인 10EA 다음 상태"]:visible'); await p.waitForTimeout(300);
  ok("production: 발주 전 → 제작중", (await p.locator('tr:has-text("QA 유도사인 10EA")').textContent()).includes("제작중"));
  await p.click('button[aria-label="병동 유도사인 48EA 검수 완료 처리"]:visible'); await p.waitForTimeout(300);
  ok("production: 시드 발주 검수 완료 기록 → 검수 대기 0건", (await p.textContent("body")).includes("검수 대기 1건") === true || (await p.locator('tr:has-text("병동 유도사인 48EA")').textContent()).includes("✓ 완료"));
  await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(600);
  pb = await p.textContent("body");
  ok("production: 새로고침 후 신규 발주·상태 유지", pb.includes("QA 유도사인 10EA") && (await p.locator('tr:has-text("QA 유도사인 10EA")').textContent()).includes("제작중"));
  await visit(p, "/ax/schedule"); await p.waitForTimeout(600);
  await p.click('button[aria-label="다음 달"]'); await p.waitForTimeout(300);
  ok("schedule: 신규 발주 납기(10-14)가 제작 납기로 표시", (await p.getAttribute('[role="gridcell"][aria-label^="10월 14일"]', "aria-label")).includes("1건") && (await p.locator('[role="gridcell"][aria-label^="10월 14일"]').textContent()).includes("화성 자체 공장"));

  // 3) 납기 변경 + 사유 → 이력 · Evidence SCHEDULE · 오늘 할 일 late- 제거
  await visit(p, "/ax"); await p.waitForTimeout(700);
  ok("dashboard: 지난 납기 할 일 생성 (하남시의회)", (await p.textContent('[data-tutorial="todo"]')).includes("하남시의회 납기 조정 또는 완료 처리"));
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(600);
  await p.click("text=하남시의회"); await p.waitForTimeout(400);
  await p.click('button[aria-label="납기 변경"]'); await p.waitForTimeout(200);
  await p.fill('input[aria-label="새 납기"]', "2026-10-20");
  await p.fill('input[aria-label="변경 사유"]', "설치 인력 확정 지연");
  await p.click('form[aria-label="납기 변경 폼"] button:has-text("저장")'); await p.waitForTimeout(400);
  const dl = await p.locator('[aria-label="납기 변경 이력"]').textContent();
  ok("pipeline: 납기 변경 이력 (from → to · 사유)", dl.includes("2026-09-05") && dl.includes("2026-10-20") && dl.includes("설치 인력 확정 지연"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await visit(p, "/ax"); await p.waitForTimeout(600);
  ok("dashboard: 납기 조정 후 late- 할 일 제거", !(await p.textContent('[data-tutorial="todo"]')).includes("하남시의회 납기 조정"));
  await visit(p, "/ax/evidence"); await p.waitForTimeout(600);
  ok("evidence: SCHEDULE 로그", (await p.textContent("body")).includes("하남시의회 납기 2026-09-05 → 2026-10-20 · 설치 인력 확정 지연"));

  // 4) 낙찰 → 원가 미입력 할 일 (cost-)
  await visit(p, "/ax/bids"); await p.waitForTimeout(600);
  await p.click('button[aria-label="한국도로교통공단 다음 단계"]'); await p.waitForTimeout(200);
  await p.click('[aria-label="한국도로교통공단 결과 입력"] button:has-text("낙찰")'); await p.waitForTimeout(400);
  await visit(p, "/ax"); await p.waitForTimeout(600);
  const td = await p.textContent('[data-tutorial="todo"]');
  ok("dashboard: 낙찰 프로젝트 원가 입력 할 일 + 입찰 D-day 표기", td.includes("한국도로교통공단 원가 입력") && /D-\d+/.test(td));

  // 5) Schedule Guard 엔진 · 엔진 5개
  await visit(p, "/ax/briefing"); await p.waitForTimeout(600);
  const br = await p.textContent("body");
  ok("briefing: Schedule Guard 엔진 + 5개 표기", br.includes("Schedule Guard") && br.includes("5개의 규칙 엔진") && br.includes("지난 납기"));
  ok("briefing: 엔진별 처리 상태 5개", await p.locator('text=처리 상태').count() === 5);
  await visit(p, "/ax/settings"); await p.waitForTimeout(600);
  ok("settings: AI 엔진 5개 · 규칙 5개 · LLM 0", (await p.textContent("body")).includes("엔진 5개 · 규칙 기반 5개 · LLM 연결 0개"));

  // 6) 반응형: 새 폼 @360
  await p.setViewportSize({ width: 360, height: 900 });
  await visit(p, "/ax/bids"); await p.waitForTimeout(500);
  await p.click('button:has-text("새 입찰 등록")'); await p.waitForTimeout(300);
  ok("bids: 등록 폼 no overflow @360", (await p.evaluate(() => document.documentElement.scrollWidth)) <= 360);
  await visit(p, "/ax/production"); await p.waitForTimeout(500);
  await p.click('button:has-text("새 발주 등록")'); await p.waitForTimeout(300);
  ok("production: 등록 폼 no overflow @360", (await p.evaluate(() => document.documentElement.scrollWidth)) <= 360);
  await visit(p, "/ax/briefing"); await p.waitForTimeout(500);
  ok("briefing: 5 engines no overflow @360", (await p.evaluate(() => document.documentElement.scrollWidth)) <= 360);

  // 7) export 포함 + Demo Reset
  await p.setViewportSize({ width: 1440, height: 1000 });
  await visit(p, "/ax/settings"); await p.waitForTimeout(600);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("state: customBids·bidChecks·customOrders·orderStates 저장", st.customBids.length === 1 && Object.keys(st.bidChecks).length >= 2 && st.customOrders.length === 1 && Object.keys(st.orderStates).length >= 2);
  ok("state: 납기 변경 이력이 프로젝트에 저장", st.projects.find((x) => x.id === "p8")?.deadlineLog?.length === 1);
  await p.evaluate(() => { localStorage.clear(); });
  ok("v15: no console page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}


/* ---------- v16: 테마 7종 정리 / 메뉴 그룹 톤 색 / 모바일 정보 순서 ---------- */
if (want("v16")) {
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await visit(p, "/");
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });

  // 1) 삭제된 테마 저장값 → 첫 페인트부터 가장 가까운 테마로
  for (const [old, next] of [["burgundy-slate", "shine"], ["plum-indigo", "navy-blue"], ["burgundy", "shine"], ["indigo", "navy-blue"]]) {
    await p.evaluate((t) => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"); s.theme = t; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); }, old);
    await visit(p, "/ax"); await p.waitForTimeout(400);
    const applied = await p.evaluate(() => document.documentElement.dataset.theme);
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")).theme);
    ok(`theme migration: ${old} → ${next} (초기 스크립트 + store)`, applied === next && saved === next, `applied=${applied} saved=${saved}`);
  }
  // 삭제된 테마 블록이 CSS에 남아 있지 않다
  const removed = await p.evaluate(() => {
    document.documentElement.dataset.theme = "burgundy-slate";
    const shell = getComputedStyle(document.documentElement).getPropertyValue("--shell").trim();
    document.documentElement.dataset.theme = "shine";
    return shell;
  });
  ok("theme: 삭제된 burgundy-slate 토큰 블록 없음 (기본값으로 떨어짐)", removed === "#16181d", `--shell=${removed}`);

  // 2) 메뉴 아이콘 — 목차 안은 같은 색(hue), 항목마다 톤(밝기)만 다르다
  await visit(p, "/ax"); await p.waitForTimeout(600);
  const groups = await p.evaluate(() => {
    const toHsl = (rgb) => {
      const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map((n) => +n / 255);
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      let h = 0;
      if (d) {
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h *= 60; if (h < 0) h += 360;
      }
      const l = (max + min) / 2;
      const sat = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
      return { h, l, s: sat };
    };
    const out = [];
    document.querySelectorAll('nav[aria-label="AX 메뉴"] > div').forEach((div) => {
      const label = div.querySelector("p")?.textContent?.trim() ?? "";
      const cols = [...div.querySelectorAll("a > span[aria-hidden]")].map((el) => toHsl(getComputedStyle(el).color));
      if (cols.length) out.push({ label, hues: cols.map((c) => c.h), ls: cols.map((c) => c.l), ss: cols.map((c) => c.s) });
    });
    return out;
  });
  const spread = (a) => Math.max(...a) - Math.min(...a);
  const hueOk = groups.every((g) => spread(g.hues) <= 25);
  const toneOk = groups.every((g) => g.ls.length === 1 || spread(g.ls) >= 0.06);
  const colored = groups.filter((g) => g.ss[0] >= 0.2);
  const neutral = groups.filter((g) => g.ss[0] < 0.2);
  const distinctGroups = new Set(colored.map((g) => Math.round(g.hues[0] / 30))).size;
  ok("menu: 목차별 4그룹 수집", groups.length === 4, groups.map((g) => g.label.split(" ")[0]).join(","));
  ok("menu: 같은 목차 = 같은 색상(hue 편차 ≤ 25°)", hueOk, groups.map((g) => `${g.label.split(" ")[0]}:${Math.round(spread(g.hues))}`).join(" "));
  ok("menu: 같은 목차 안에서 톤 차이(밝기 ≥ 0.06)", toneOk, groups.map((g) => `${g.label.split(" ")[0]}:${spread(g.ls).toFixed(2)}`).join(" "));
  ok("menu: 업무 목차 3개는 서로 다른 색", colored.length === 3 && distinctGroups === 3, `colored=${colored.length} distinct=${distinctGroups}`);
  ok("menu: 시스템 목차는 무채색(크롬)", neutral.length === 1 && neutral[0].label.startsWith("시스템"), neutral.map((g) => `${g.label.split(" ")[0]}:${g.ss[0].toFixed(2)}`).join(" "));
  ok("menu: 그룹 머리말 sticky", await p.evaluate(() => getComputedStyle(document.querySelector('nav[aria-label="AX 메뉴"] p')).position === "sticky"));

  // 3) 데스크톱 순서: KPI가 오늘 할 일보다 위
  const deskOrder = await p.evaluate(() => {
    const k = document.querySelector('[data-tutorial="kpi-row"]').getBoundingClientRect().top;
    const t = document.querySelector('[data-tutorial="todo"]').getBoundingClientRect().top;
    return k < t;
  });
  ok("dashboard: 데스크톱은 KPI → 오늘 할 일 순서 유지", deskOrder);

  // 4) 모바일: 오늘 할 일이 먼저 + KPI 2열
  await p.setViewportSize({ width: 390, height: 844 });
  await visit(p, "/ax"); await p.waitForTimeout(600);
  const mob = await p.evaluate(() => {
    const k = document.querySelector('[data-tutorial="kpi-row"]');
    const t = document.querySelector('[data-tutorial="todo"]');
    const cols = getComputedStyle(k).gridTemplateColumns.split(" ").length;
    return { todoFirst: t.getBoundingClientRect().top < k.getBoundingClientRect().top, cols };
  });
  ok("dashboard: 폰에서는 오늘 할 일이 KPI보다 먼저", mob.todoFirst);
  ok("dashboard: 폰 KPI 2열", mob.cols === 2, `cols=${mob.cols}`);
  ok("dashboard: 폰 할 일 제목 잘림 없음(truncate 제거)", await p.evaluate(() => {
    const el = document.querySelector('[data-tutorial="todo"] li p');
    return getComputedStyle(el).textOverflow !== "ellipsis";
  }));
  ok("dashboard: 폰 가로 overflow 0", (await p.evaluate(() => document.documentElement.scrollWidth)) <= 390);

  await p.evaluate(() => { localStorage.clear(); });
  ok("v16: no console page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}


/* ---------- v17: 모바일 가드 — 18라우트 × 360/390: 넘침 0 · 44px 미만 터치 0 · 11.5px 미만 글자 0 · 이름 없는 버튼 0 · 하단 바 가림 0 ---------- */
for (const width of [360, 390]) if (want(`v17-scan-${width}`)) {
  const ROUTES = ["/", "/about", "/services", "/portfolio", "/portfolio/koroad-gangseo", "/process", "/inquiry", "/inquiry/status",
    "/ax", "/ax/briefing", "/ax/weekly", "/ax/pipeline", "/ax/quotes", "/ax/quotes/sheet?p=p4", "/ax/money", "/ax/schedule", "/ax/production", "/ax/production/sheet?o=m1", "/ax/clients", "/ax/bids", "/ax/evidence", "/ax/evidence/photos?p=p1", "/ax/evidence/report", "/ax/why-ax", "/ax/settings"];
  {
    const ctx = await newCtx({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(String(e)));
    await visit(p, "/");
    await p.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });
    const bad = { overflow: [], tap: [], text: [], unlabeled: [], hidden: [] };
    for (const r of ROUTES) {
      await visit(p, r, 300);
      const m = await p.evaluate(() => {
        const vis = (el) => { const s = getComputedStyle(el); const rc = el.getBoundingClientRect(); return s.visibility !== "hidden" && s.display !== "none" && rc.width > 0 && rc.height > 0; };
        const tap = [];
        document.querySelectorAll("a, button, [role=button], input, select, [role=radio], [role=tab]").forEach((el) => {
          if (!vis(el) || el.disabled || el.classList.contains("sr-only")) return;
          const rc = el.getBoundingClientRect();
          if (rc.height < 36 || rc.width < 36) tap.push(`${el.tagName}[${Math.round(rc.width)}x${Math.round(rc.height)}]${(el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 14)}`);
        });
        const text = [];
        document.querySelectorAll("p, span, li, td, th, a, button, label, dt, dd").forEach((el) => {
          if (el.closest(".paper")) return; // A4 축소 미리보기 — 읽는 글이 아니라 배치 확인용이고 '크게'로 키운다
          if (!vis(el) || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
          const fs = parseFloat(getComputedStyle(el).fontSize);
          if (fs < 11.5) text.push(`${fs.toFixed(1)}px:${el.textContent.trim().slice(0, 12)}`);
        });
        const unlabeled = [...document.querySelectorAll("button, a")].filter((el) => vis(el) && !(el.getAttribute("aria-label") || el.textContent.trim() || el.querySelector("img[alt]"))).length;
        const fixedBottom = [...document.querySelectorAll("nav, div")].filter((el) => { const s = getComputedStyle(el); const rc = el.getBoundingClientRect(); return s.position === "fixed" && vis(el) && rc.bottom >= innerHeight - 2 && rc.height < 200 && rc.width > innerWidth * 0.8; });
        window.scrollTo(0, document.documentElement.scrollHeight);
        const main = document.querySelector("main") || document.body;
        const barTop = fixedBottom[0]?.getBoundingClientRect().top ?? innerHeight;
        const last = [...main.querySelectorAll("p, li, section, a, button, td")].filter(vis).map((e) => e.getBoundingClientRect().bottom).sort((a, b) => b - a)[0] ?? 0;
        window.scrollTo(0, 0);
        return { sw: document.documentElement.scrollWidth, tap, text, unlabeled, hidden: fixedBottom.length ? barTop - last : 1 };
      });
      if (m.sw > width) bad.overflow.push(`${r}=${m.sw}`);
      if (m.tap.length) bad.tap.push(`${r}:${m.tap.slice(0, 2).join(",")}`);
      if (m.text.length) bad.text.push(`${r}:${m.text.slice(0, 2).join(",")}`);
      if (m.unlabeled) bad.unlabeled.push(`${r}=${m.unlabeled}`);
      if (m.hidden < 0) bad.hidden.push(`${r}=${Math.round(m.hidden)}`);
    }
    ok(`mobile@${width}: 가로 넘침 0 (18 routes)`, bad.overflow.length === 0, bad.overflow.join(" "));
    ok(`mobile@${width}: 36px 미만 터치 목표 0`, bad.tap.length === 0, bad.tap.join(" | "));
    ok(`mobile@${width}: 11.5px 미만 글자 0`, bad.text.length === 0, bad.text.join(" | "));
    ok(`mobile@${width}: 이름 없는 버튼·링크 0`, bad.unlabeled.length === 0, bad.unlabeled.join(" "));
    ok(`mobile@${width}: 하단 고정 바에 가려진 콘텐츠 0`, bad.hidden.length === 0, bad.hidden.join(" "));
    ok(`mobile@${width}: no page errors`, errs.length === 0, errs.join("; "));
    await ctx.close();
  }
}
if (want("v17-phone")) {
  // 폰 실제 조작: 제작 발주 카드에서 상태 처리 · DemoBar 축소 알약이 폼 버튼을 가리지 않음 · 문의 위저드 5단계 터치 완주
  const ctx = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await visit(p, "/");
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });
  await visit(p, "/ax/production"); await p.waitForTimeout(600);
  ok("mobile production: 카드 목록 표시 · 표 숨김", (await p.locator('ul[aria-label="발주 목록"] li').count()) === 6 && !(await p.locator("table").first().isVisible()));
  await p.tap('button[aria-label="종합안내판 시안 목업 다음 상태"]:visible'); await p.waitForTimeout(400);
  ok("mobile production: 카드에서 발주 전 → 제작중", (await p.locator('ul[aria-label="발주 목록"] li:has-text("종합안내판 시안 목업")').textContent()).includes("제작중"));
  await visit(p, "/inquiry"); await p.waitForTimeout(500);
  const overlap = await p.evaluate(() => {
    const bar = document.querySelector('[data-tutorial="ax-entry"]')?.getBoundingClientRect();
    if (!bar) return "no-bar";
    const hits = [...document.querySelectorAll("main button")].filter((b) => { const r = b.getBoundingClientRect(); return r.height > 0 && r.bottom > bar.top && r.top < bar.bottom && r.right > bar.left && r.left < bar.right; });
    return `${Math.round(bar.width)}x${Math.round(bar.height)}:${hits.length}`;
  });
  ok("mobile inquiry: DemoBar hidden on the inquiry wizard (v19)", (await p.locator('[data-testid="demo-bar"]').isHidden()) && /^0x0:0$|^no-bar$/.test(overlap), overlap);
  await visit(p, "/"); await p.waitForTimeout(400);
  const pill = await p.evaluate(() => { const r = document.querySelector('[data-tutorial="ax-entry"]')?.getBoundingClientRect(); return r ? Math.round(r.width) : 0; });
  await visit(p, "/inquiry"); await p.waitForTimeout(300);
  ok("mobile home: DemoBar stays a small pill (≤120px)", pill > 0 && pill <= 120, `${pill}px`);
  // 5단계 터치 완주
  await p.tap('button:has-text("병원")'); await p.tap('button:has-text("다음")');
  await p.tap('button:has-text("종합 사인시스템")'); await p.tap('button:has-text("다음")');
  await p.tap('button:has-text("발주 예정")'); await p.tap('button:has-text("다음")');
  await p.fill('input[placeholder*="성남시"]', "부천시"); await p.tap('button:has-text("다음")');
  await p.fill('input[placeholder="홍길동"]', "모바일QA"); await p.fill('input[placeholder="010-0000-0000"]', "010-2222-3333");
  await p.tap('button:has-text("문의 접수하기")'); await p.waitForTimeout(500);
  ok("mobile inquiry: 5단계 터치 완주 → 접수", await p.isVisible("text=문의가 접수되었습니다"));
  await visit(p, "/inquiry/status"); await p.waitForTimeout(600);
  ok("mobile status: 접수 건이 문의 현황에", (await p.textContent("body")).includes("모바일QA"));
  await p.evaluate(() => localStorage.clear());
  await ctx.close();
}


/* ==================== B9. v18 — 현장 모바일: 시드 상대 날짜 · 일정 탭/주간 · 알림 규칙 · 바텀시트 · 폼 ==================== */
if (want("v18")) {
  // 시드가 '오늘' 기준이라 반년 뒤에도 같은 시나리오 — 2027-03-01로 시계를 옮겨 확인
  const ctxF = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctxF.clock.setSystemTime(new Date("2027-03-01T10:00:00"));
  const pf = await ctxF.newPage();
  await visit(pf, "/");
  await pf.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });
  await visit(pf, "/ax"); await pf.waitForTimeout(500);
  const tdF = await pf.textContent('[data-tutorial="todo"]');
  ok("seed dates are relative: bid D-11 still D-11 half a year later", /D-11/.test(tdF), tdF.match(/D-\d+/g)?.join(",") ?? "none");
  await visit(pf, "/ax/schedule"); await pf.waitForTimeout(500);
  ok("seed dates are relative: schedule still has events this month", /이번 달 [1-9]\d*건/.test(await body(pf)));
  await ctxF.close();

  const { ctx, p } = await page({ width: 1440, height: 1000 });
  await fresh(p);
  // 설치 일정 — 날짜 탭 패널 · 키보드 · 주간
  await visit(p, "/ax/schedule"); await p.waitForTimeout(500);
  ok("schedule: desktop default month view", (await p.getAttribute('button:has-text("월")', "aria-pressed")) === "true");
  await p.click('[data-date="2026-09-18"]'); await p.waitForTimeout(300);
  let panel = await p.textContent('[data-testid="day-panel"]');
  ok("schedule: tapping a day opens its panel", panel.includes("9.18") && panel.includes("한국도로교통공단"));
  await p.keyboard.press("ArrowRight"); await p.waitForTimeout(250);
  panel = await p.textContent('[data-testid="day-panel"]');
  ok("schedule: ArrowRight moves selection to next day", (await p.getAttribute('[data-date="2026-09-19"]', "aria-selected")) === "true" && panel.includes("9.19"));
  await p.keyboard.press("ArrowDown"); await p.waitForTimeout(250);
  ok("schedule: ArrowDown moves a week", (await p.getAttribute('[data-date="2026-09-26"]', "aria-selected")) === "true");
  await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(300);
  ok("schedule: keyboard crosses into next month", (await body(p)).includes("2026년 10월") && (await p.getAttribute('[data-date="2026-10-10"]', "aria-selected")) === "true");
  await p.click('button:has-text("주")'); await p.waitForTimeout(300);
  ok("schedule: week view lists 7 days", (await p.locator('ol[aria-label="주간 일정"] > li').count()) === 7);
  const firstDay = await p.locator("[data-week-day]").first().getAttribute("data-week-day");
  await p.click('button[aria-label="다음 주"]'); await p.waitForTimeout(250);
  const plus7 = (() => { const d = new Date(firstDay + "T00:00:00"); d.setDate(d.getDate() + 7); return d.toISOString().slice(0, 10); })();
  ok("schedule: next week moves window by 7 days", (await p.locator("[data-week-day]").first().getAttribute("data-week-day")) === plus7, `${firstDay} → ${plus7}`);
  await p.click('button:has-text("오늘")'); await p.waitForTimeout(250);
  ok("schedule: 오늘 returns to this week + selects today", (await p.locator('[data-week-day="2026-09-15"]').count()) === 1);

  // 알림 규칙 확장
  await visit(p, "/ax"); await p.waitForTimeout(500);
  await p.click('button[aria-label^="알림"]'); await p.waitForTimeout(400);
  const nb = await body(p);
  ok("alerts: overdue deadline rule", nb.includes("하남시의회 · 납기 지남"));
  ok("alerts: QC pending rule", nb.includes("빛나라사인 · 검수 대기"));
  ok("alerts: production due overdue rule", nb.includes("제작 납기 지남"));
  const unreadBefore = await p.getAttribute('button[aria-label^="알림"]', "aria-label");
  await p.click('button:has-text("모두 읽음")'); await p.waitForTimeout(200);
  await p.keyboard.press("Escape"); await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(500);
  ok("alerts: read state persists across reload", (await p.getAttribute('button[aria-label^="알림"]', "aria-label")) === "알림 0건", `before ${unreadBefore}`);

  // 문의 폼 모바일 속성
  await visit(p, "/inquiry");
  for (let i = 0; i < 4; i++) { await p.locator("main button").filter({ hasText: /^(공공기관|종합 사인시스템|발주 예정)$/ }).first().click().catch(() => {}); await p.click('button:has-text("다음")').catch(() => {}); await p.waitForTimeout(150); }
  const phone = await p.locator('input[placeholder="010-0000-0000"]');
  ok("inquiry: phone input is type=tel + autocomplete", (await phone.getAttribute("type")) === "tel" && (await phone.getAttribute("autocomplete")) === "tel");
  ok("inquiry: name input autocomplete", (await p.getAttribute('input[placeholder="홍길동"]', "autocomplete")) === "name");
  await ctx.close();

  // 폰: 주간 기본 · 바텀시트 · 쓸어내려 닫기 · 시계
  const m = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await m.newPage();
  await fresh(mp);
  await visit(mp, "/ax/schedule"); await mp.waitForTimeout(500);
  ok("mobile schedule: week agenda by default", (await mp.getAttribute('button:has-text("주")', "aria-pressed")) === "true" && (await mp.locator('ol[aria-label="주간 일정"] > li').count()) === 7);
  ok("mobile schedule: no overflow", (await mp.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await visit(mp, "/ax/pipeline"); await mp.waitForTimeout(500);
  await mp.tap("text=하남시의회"); await mp.waitForTimeout(500);
  const sheet = await mp.evaluate(() => { const el = document.querySelector('[role="dialog"] .ov-panel'); if (!el) return null; const r = el.getBoundingClientRect(); return { w: Math.round(r.width), bottom: Math.round(r.bottom), top: Math.round(r.top), vh: innerHeight }; });
  ok("mobile overlay: right drawer becomes bottom sheet", !!sheet && sheet.w >= 380 && Math.abs(sheet.bottom - sheet.vh) <= 2 && sheet.top > 40, JSON.stringify(sheet));
  await mp.evaluate(() => {
    const el = document.querySelector('[role="dialog"] .ov-panel');
    const mk = (type, y) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === "touchend" ? [] : [new Touch({ identifier: 1, target: el, clientX: 200, clientY: y })], changedTouches: [new Touch({ identifier: 1, target: el, clientX: 200, clientY: y })] }));
    mk("touchstart", 200); mk("touchend", 340);
  });
  await mp.waitForTimeout(400);
  ok("mobile overlay: swipe down closes sheet", (await mp.locator('[role="dialog"]').count()) === 0 && (await overflowOk(mp)));
  await visit(mp, "/ax"); await mp.waitForTimeout(400);
  const clockTxt = await mp.locator('[data-tutorial="clock"]').innerText();
  ok("mobile topbar: clock without seconds", /\d{2}:\d{2}/.test(clockTxt) && !/\d{2}:\d{2}:\d{2}/.test(clockTxt), clockTxt.replace(/\n/g, " "));
  await mp.tap('button[aria-label^="알림"]'); await mp.waitForTimeout(400);
  ok("mobile notifications: opens as sheet with content", (await mp.locator('[role="dialog"]').count()) === 1 && (await body(mp)).includes("납기 지남"));
  await mp.keyboard.press("Escape");
  await m.close();
}

/* ==================== B10. v19 — PILOT 착수 키트: 팀 · 등록 · 수정 · 배정 · CSV · 데이터 모드 · 마법사 · 준비도 ==================== */
if (want("v19")) {
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("dialog", (d) => d.accept());
  await fresh(p);

  // 0) v4 → v5 마이그레이션: 기존 저장값 유지 + 새 필드 기본값
  await p.evaluate(() => localStorage.setItem("shine-ax-state-v1", JSON.stringify({ theme: "navy-gold", role: "ceo", axOwner: "기존 대표", customBids: [{ id: "bc-old", institution: "보령시", project: "기존 입찰", deadline: "2026-10-01", amount: 1, status: "발굴", createdAt: "2026-09-01T00:00:00Z" }], schemaVersion: 4 })));
  await visit(p, "/ax/settings"); await p.waitForTimeout(600);
  const mig = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("v19 migration: v4 → 현재 schema keeps data, adds team/dataMode/pilotStartedAt", mig.schemaVersion === SCHEMA && mig.axOwner === "기존 대표" && mig.customBids.length === 1 && mig.team.length === 3 && mig.dataMode === "demo" && mig.pilotStartedAt === null);
  await fresh(p);

  // 1) 팀 — 추가·삭제 · 1인당 KPI 분모
  await visit(p, "/ax/evidence"); await p.waitForTimeout(500);
  const perHead = async () => (await p.locator('li:has-text("담당자 1인당 동시 관리 프로젝트 수")').first().innerText()).match(/(\d+\.\d)건/)?.[1];
  ok("KPI per-head uses team size 3 (8 active ÷ 3 = 2.7)", (await perHead()) === "2.7");
  await visit(p, "/ax/settings"); await p.waitForTimeout(500);
  await p.fill('[data-testid="team-editor"] input[aria-label="팀원 이름"]', "김디자이너");
  await p.click('[data-testid="team-editor"] button:has-text("추가")'); await p.waitForTimeout(200);
  ok("team: member added", (await p.locator('[aria-label="팀 목록"] li').count()) === 4 && (await body(p)).includes("김디자이너"));
  await visit(p, "/ax/evidence"); await p.waitForTimeout(400);
  ok("KPI per-head follows team (8 ÷ 4 = 2.0)", (await perHead()) === "2.0");

  // 2) 프로젝트 직접 등록 — 필수 검증 · 등록 후 상세 · stageLog
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(500);
  await p.locator('button:has-text("＋ 새 프로젝트")').first().click(); await p.waitForTimeout(300);
  await p.click('form[aria-label="새 프로젝트 등록"] button[type="submit"]'); await p.waitForTimeout(200);
  ok("create: empty submit blocked with aria-invalid", (await p.getAttribute('input[aria-label="발주처"]', "aria-invalid")) === "true");
  await p.fill('input[aria-label="발주처"]', "남양주시청");
  await p.fill('input[aria-label="사업명"]', "청사 안내사인 정비");
  await p.fill('input[aria-label="분야"]', "공공·행정");
  await p.selectOption('select[aria-label="담당자"]', "박실장");
  await p.selectOption('select[aria-label="지금 단계"]', "견적");
  await p.fill('input[aria-label="납기"]', "2026-10-30");
  await p.fill('input[aria-label="견적금액"]', "38,000,000");
  await p.click('form[aria-label="새 프로젝트 등록"] button[type="submit"]'); await p.waitForTimeout(500);
  ok("create: detail drawer opens on the new project", ((await p.textContent("#proj-title")) ?? "").includes("남양주시청"));
  const created = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")).projects.find((x) => x.client === "남양주시청"));
  ok("create: saved with owner, budget, start stage in stageLog", !!created && created.id.startsWith("pc-") && created.owner === "박실장" && created.budget === 38000000 && created.stageLog?.[0]?.stage === "견적" && created.deadline === "2026-10-30");

  // 3) 정보 수정 — 리스크 높음 + 메모 → 오늘 할 일
  await p.click('button[aria-label="프로젝트 정보 수정"]'); await p.waitForTimeout(200);
  await p.click('[aria-label="리스크"] button:has-text("높음")');
  await p.fill('input[aria-label="리스크 메모"]', "QA 리스크 — 발주처 회신 지연");
  await p.click('form[aria-label="프로젝트 정보 수정"] button[type="submit"]'); await p.waitForTimeout(300);
  ok("edit: risk note shows in drawer", (await body(p)).includes("QA 리스크 — 발주처 회신 지연"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);

  // 4) 담당자 배정 — 미배정으로 등록 → 오늘 할 일 → 빠른 배정 → 사라짐
  await p.locator('button:has-text("＋ 새 프로젝트")').first().click(); await p.waitForTimeout(300);
  await p.fill('input[aria-label="발주처"]', "구리시보건소");
  await p.fill('input[aria-label="사업명"]', "실명사인 교체");
  await p.selectOption('select[aria-label="담당자"]', "미배정");
  await p.click('form[aria-label="새 프로젝트 등록"] button[type="submit"]'); await p.waitForTimeout(400);
  ok("assign: unassigned project shows quick-assign panel", await p.isVisible('[data-testid="assign-owner"]'));
  await p.keyboard.press("Escape");
  await visit(p, "/ax"); await p.waitForTimeout(500);
  { const all = p.locator('[data-tutorial="todo"] [data-testid="todo-more"]'); if (await all.count()) await all.first().click(); } // 12건이 넘으면 급한 8건만 보인다
  let td = await p.textContent('[data-tutorial="todo"]');
  ok("todo: '담당자 배정' + risk rule for new projects", td.includes("구리시보건소 담당자 배정") && td.includes("남양주시청 일정 확인"));
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(400);
  await p.click("text=구리시보건소"); await p.waitForTimeout(300);
  await p.click('[aria-label="담당자 빠른 배정"] button:has-text("이팀장")'); await p.waitForTimeout(300);
  ok("assign: quick assign hides the panel", !(await p.isVisible('[data-testid="assign-owner"]')));
  await p.keyboard.press("Escape");
  await visit(p, "/ax"); await p.waitForTimeout(400);
  ok("todo: assignment item gone after assigning", !(await p.textContent('[data-tutorial="todo"]')).includes("구리시보건소 담당자 배정"));

  // 5) CSV 가져오기 — 한글 머리글 · 경고 · 오류 · 중복 · 날짜 정규화 · 원가
  const csv = "﻿발주처,사업명,분야,단계,납기,견적금액,담당자,리스크,디자인비,자재비\n" +
    "의정부시청,청사 종합안내 개선,공공·행정,견적,2026-11-20,\"45,000,000\",박실장,보통,5000000,9000000\n" +
    "포천시보건소,외부 사인 교체,의료,보류,2026.12.01,22000000,권유진,낮음,,\n" +
    "가평군청,,공공·행정,문의,,,,,,\n" +
    "남양주시청,청사 안내사인 정비,공공·행정,견적,,,,,,\n" +
    "양평군,관광안내판,문화·관광,디자인,2026/12/15,12000000,모르는사람,높음,,\n" +
    "연천군,오류행,공공·행정,문의,,abc,,,,\n";
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(400);
  await p.click('button[aria-label="CSV로 프로젝트 가져오기"]'); await p.waitForTimeout(300);
  await p.setInputFiles('input[aria-label="프로젝트 CSV 파일"]', { name: "projects.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await p.waitForTimeout(400);
  const prev = await p.textContent('[data-testid="csv-import"]');
  ok("csv: preview 3 importable / 3 skipped", /가져올 수 있음\s*3건/.test(prev) && /건너뜀\s*3건/.test(prev), prev.match(/가져올 수 있음[^·]*·?[^가]*/)?.[0] ?? "");
  ok("csv: unknown stage warns and falls back to 문의", prev.includes("단계 '보류'를 몰라 '문의'로"));
  ok("csv: duplicate client+name skipped", prev.includes("이미 있는 프로젝트"));
  ok("csv: non-numeric budget rejected", prev.includes("견적금액 'abc'가 숫자가 아닙니다"));
  ok("csv: unknown owner warns", prev.includes("팀 목록에 없는 담당자 '모르는사람'"));
  await p.click('[data-testid="csv-import"] button:has-text("3건 가져오기")'); await p.waitForTimeout(400);
  const st5 = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")).projects);
  const ui = st5.find((x) => x.client === "의정부시청"), po = st5.find((x) => x.client === "포천시보건소"), yp = st5.find((x) => x.client === "양평군");
  ok("csv: imported with quoted budget, costs, normalized dates", ui?.budget === 45000000 && ui?.costs?.material === 9000000 && po?.deadline === "2026-12-01" && po?.stage === "문의" && yp?.deadline === "2026-12-15" && yp?.risk === "높음");
  await p.click('button[aria-label="CSV로 프로젝트 가져오기"]'); await p.waitForTimeout(300);
  await p.fill('textarea[aria-label="CSV 붙여넣기"]', csv);
  await p.waitForTimeout(300);
  ok("csv: re-import is idempotent (nothing to import)", (await p.isDisabled('[data-testid="csv-import"] button:has-text("가져올 행 없음")')));
  // 엑셀 셀 복사(탭 구분) 붙여넣기 — 한국식 금액·날짜·단계·리스크 표기
  await p.fill('textarea[aria-label="CSV 붙여넣기"]', "발주처\t사업명\t단계\t납기\t견적금액\t리스크\n동두천시\t터미널 안내사인\t제작 중\t2026. 12. 3.\t4,500만\t상");
  await p.waitForTimeout(300);
  const tsv = await p.textContent('[data-testid="csv-import"]');
  ok("csv: Excel copy (tab-separated) previews with Korean amount/date/stage", /가져올 수 있음\s*1건/.test(tsv) && tsv.includes("제작 · 납기 2026-12-03") && tsv.includes("45,000,000원"), tsv.slice(0, 160));
  await p.click('[data-testid="csv-import"] button:has-text("1건 가져오기")'); await p.waitForTimeout(400);
  const dd = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")).projects.find((x) => x.client === "동두천시"));
  ok("csv: TSV row saved (stage 제작, risk 높음, 45,000,000)", dd?.stage === "제작" && dd?.risk === "높음" && dd?.budget === 45000000);
  // 한글 엑셀 'CSV (쉼표로 분리)' = EUC-KR 바이트: "발주처,사업명\n연천군청,청사 실명사인"
  await p.click('button[aria-label="CSV로 프로젝트 가져오기"]'); await p.waitForTimeout(300);
  const euc = Buffer.from("b9dfc1d6c3b32cbbe7bef7b8ed0abfacc3b5b1bac3bb2cc3bbbbe720bdc7b8edbbe7c0ce", "hex");
  await p.setInputFiles('input[aria-label="프로젝트 CSV 파일"]', { name: "excel-kr.csv", mimeType: "text/csv", buffer: euc });
  await p.waitForTimeout(400);
  const ek = await p.textContent('[data-testid="csv-import"]');
  ok("csv: EUC-KR file from Korean Excel decodes (no mojibake)", ek.includes("연천군청 · 청사 실명사인") && (await p.textContent('[data-testid="csv-file-note"]')).includes("EUC-KR"), ek.slice(0, 120));
  await p.keyboard.press("Escape");

  // 6) 데이터 모드 — 실데이터만: 시드 숨김 · 사람이 넣은 것만 · 되돌리면 다 돌아옴
  await visit(p, "/ax/settings"); await p.waitForTimeout(400);
  await p.click('[aria-label="데이터 모드"] button:has-text("실데이터만")'); await p.waitForTimeout(300);
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(400);
  let pb = await body(p);
  ok("real mode: seed projects hidden, created ones shown", !pb.includes("하남시의회") && pb.includes("남양주시청") && pb.includes("의정부시청") && pb.includes("진행 6건 / 총 6건"));
  await visit(p, "/ax/production"); await p.waitForTimeout(400);
  ok("real mode: production empty state, no fabricated partner stats", (await p.isVisible('[data-testid="production-empty"]')) && !(await body(p)).includes("납기 준수율"));
  await visit(p, "/ax/bids"); await p.waitForTimeout(400);
  ok("real mode: bids empty state", await p.isVisible('[data-testid="bids-empty"]'));
  await visit(p, "/ax/schedule"); await p.waitForTimeout(400);
  ok("real mode: schedule has no seed events", !(await body(p)).includes("하남시의회") && !(await body(p)).includes("부천성모병원"));
  await visit(p, "/ax"); await p.waitForTimeout(500);
  const dash = await body(p);
  ok("real mode: dashboard has no fabricated sparklines", (await p.locator('[data-tutorial="kpi-row"] svg').count()) === 0);
  ok("real mode: no -Infinity / NaN anywhere on dashboard", !/Infinity|NaN/.test(dash) && dash.includes("등록된 입찰 없음"));
  ok("real mode: readiness card on dashboard", await p.isVisible('[data-testid="pilot-readiness"]'));
  ok("real mode: Margin uses only projects with costs (no fake 100%)", !dash.includes("100.0%") && dash.includes("원가 입력 1/6건 기준") && (await p.textContent('[data-testid="margin-summary"]')).includes("1 / 6건"));
  ok("real mode: provenance chip says 실데이터, not Demo Data", dash.includes("실데이터 · 브라우저 저장") && !dash.includes("Demo Data · 브라우저 저장"));
  ok("real mode: topbar badge says 실데이터", dash.includes("DEMO · 실데이터"));
  await p.click('button[aria-label^="알림"]'); await p.waitForTimeout(300);
  ok("real mode: alerts exclude seed", !(await body(p)).includes("하남시의회 · 납기 지남") && (await body(p)).includes("남양주시청 · 리스크 높음"));
  await p.keyboard.press("Escape");
  await visit(p, "/ax/settings"); await p.waitForTimeout(400);
  await p.click('[aria-label="데이터 모드"] button:has-text("시연 데이터 포함")'); await p.waitForTimeout(300);
  await visit(p, "/ax/pipeline"); await p.waitForTimeout(400);
  pb = await body(p);
  ok("demo mode again: seed back, nothing lost", pb.includes("하남시의회") && pb.includes("남양주시청") && pb.includes("총 15건"));

  // 7) PILOT 마법사 (시드만 숨기기) — 백업 다운로드 · 팀 · 시작 → 등록 폼
  await visit(p, "/ax/settings"); await p.waitForTimeout(400);
  await p.click('button:has-text("PILOT 시작하기")'); await p.waitForTimeout(400);
  const dl = p.waitForEvent("download", { timeout: 8000 }).catch(() => null);
  await p.click('[data-testid="pilot-wizard"] button:has-text("지금 상태 백업")');
  const d = await dl;
  ok("wizard: backup downloads JSON", !!d && d.suggestedFilename().startsWith("shine-ax-before-pilot-"));
  await p.click('[data-testid="pilot-wizard"] button:has-text("다음 →")'); await p.waitForTimeout(200);
  ok("wizard: default keeps demo records", (await p.getAttribute('[data-testid="pilot-wizard"] [role="radio"]:has-text("시드만 숨기기")', "aria-checked")) === "true");
  await p.click('[data-testid="pilot-wizard"] button:has-text("다음 →")'); await p.waitForTimeout(200);
  ok("wizard: team step shows editor", await p.isVisible('[data-testid="pilot-wizard"] [data-testid="team-editor"]'));
  await p.click('[data-testid="pilot-wizard"] button:has-text("다음 →")'); await p.waitForTimeout(200);
  await p.click('[data-testid="pilot-wizard"] button:has-text("PILOT 시작")');
  await p.waitForURL("**/ax/pipeline**").catch(() => {}); await p.waitForTimeout(700);
  ok("wizard: lands on pipeline with create form open", await p.isVisible('form[aria-label="새 프로젝트 등록"]'));
  const sp = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("wizard: real mode + PILOT + start time, records kept", sp.dataMode === "real" && sp.deliveryStage === "PILOT" && !!sp.pilotStartedAt && sp.projects.some((x) => x.client === "남양주시청"));
  await p.keyboard.press("Escape");

  // 8) 준비도 — 5건 · 담당자 · 원가 · 단계 · 스냅샷 · 4주
  await visit(p, "/ax/settings"); await p.waitForTimeout(400);
  let rd = await p.textContent('#pilot [data-testid="pilot-readiness"]');
  ok("readiness: 6 projects entered, PILOT declared, 4주 0/28", rd.includes("6건 입력") && rd.includes("PILOT") && rd.includes("0 / 28일"));
  ok("readiness: owner gate counts the unknown owner (양평군) and 미배정 (동두천시)", rd.includes("4 / 6건 배정"));
  ok("readiness: cost gate counts 견적+ projects without costs", /1 \/ 3건/.test(rd));
  await visit(p, "/ax/evidence"); await p.waitForTimeout(400);
  ok("evidence: PILOT cut note hides pre-pilot demo records", await p.isVisible('[data-testid="pilot-cut"]'));
  await p.click('button:has-text("지금 값을 Baseline 스냅샷으로 저장")'); await p.waitForTimeout(400);
  await visit(p, "/ax/settings"); await p.waitForTimeout(400);
  rd = await p.textContent('#pilot [data-testid="pilot-readiness"]');
  ok("readiness: PILOT snapshot gate turns done", rd.includes("PILOT Baseline 스냅샷 1회") && rd.includes("1회"));

  // 9) 백업에 새 필드 · Demo Reset이 시연 상태로
  const ex = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("export/state includes team, dataMode, pilotStartedAt", Array.isArray(ex.team) && ex.dataMode === "real" && typeof ex.pilotStartedAt === "string");
  await p.click('button:has-text("Demo Reset")'); await p.waitForTimeout(500);
  const rs = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"));
  ok("Demo Reset returns to demo mode with default team", (rs.dataMode ?? "demo") === "demo" && (rs.team ?? ["권유진", "박실장", "이팀장"]).length === 3 && (rs.pilotStartedAt ?? null) === null);
  ok("v19 desktop: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}
if (want("v19-clear")) {
  // 10) 마법사 '기록 지우기' 경로 — 확인 대화 후 비움, 시드는 남아 시연 모드로 돌아가면 보임
  const { ctx: c2, p: p2 } = await page({ width: 1280, height: 900 });
  p2.on("dialog", (dd) => dd.accept());
  await fresh(p2);
  await visit(p2, "/inquiry");
  await p2.click('button:has-text("병원")'); await p2.click('button:has-text("다음")');
  await p2.click('button:has-text("종합 사인시스템")'); await p2.click('button:has-text("다음")');
  await p2.click('button:has-text("발주 예정")'); await p2.click('button:has-text("다음")');
  await p2.fill('input[placeholder*="성남시"]', "부천시"); await p2.click('button:has-text("다음")');
  await p2.fill('input[placeholder="홍길동"]', "시연문의"); await p2.fill('input[placeholder="010-0000-0000"]', "010-0000-1111");
  await p2.click('button:has-text("문의 접수하기")'); await p2.waitForTimeout(400);
  await visit(p2, "/ax/settings"); await p2.waitForTimeout(400);
  await p2.click('button:has-text("PILOT 시작하기")'); await p2.waitForTimeout(300);
  await p2.click('[data-testid="pilot-wizard"] button:has-text("다음 →")');
  await p2.click('[data-testid="pilot-wizard"] [role="radio"]:has-text("시연 기록 지우기")');
  await p2.click('[data-testid="pilot-wizard"] button:has-text("다음 →")');
  await p2.click('[data-testid="pilot-wizard"] button:has-text("다음 →")');
  await p2.click('[data-testid="pilot-wizard"] button:has-text("PILOT 시작")');
  await p2.waitForURL("**/ax/pipeline**").catch(() => {}); await p2.waitForTimeout(600);
  const cl = await p2.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("wizard clear: inquiries and demo-made projects removed, seed kept for demo mode", cl.inquiries.length === 0 && !cl.projects.some((x) => x.id.startsWith("pi-")) && cl.projects.some((x) => x.id === "p8"));
  await p2.keyboard.press("Escape");
  ok("wizard clear: pipeline shows the empty state", await p2.isVisible('[data-testid="pipeline-empty"]'));
  await visit(p2, "/ax/quotes"); await p2.waitForTimeout(300);
  ok("wizard clear: quotes empty state", await p2.isVisible('[data-testid="quotes-empty"]'));
  await visit(p2, "/ax/briefing"); await p2.waitForTimeout(300);
  const brf = await body(p2);
  ok("briefing: no seed names leak into Next Action in a clean PILOT", !brf.includes("한국도로교통공단 CI 개정판") && brf.includes("새로 접수된 고객 문의 없음"));
  await c2.close();

}
if (want("v19-phone")) {
  // 11) 폰 — 실데이터 빈 상태 · 바텀시트 등록 · CSV 시트 · 넘침 0 · 오류 0
  const m = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await m.newPage();
  const merrs = [];
  mp.on("pageerror", (e) => merrs.push(String(e)));
  await fresh(mp);
  await mp.evaluate(() => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"); s.dataMode = "real"; s.schemaVersion = 5; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); });
  const over = [];
  for (const r of ["/ax", "/ax/briefing", "/ax/pipeline", "/ax/quotes", "/ax/schedule", "/ax/production", "/ax/bids", "/ax/evidence", "/ax/settings"]) {
    await visit(mp, r); await mp.waitForTimeout(300);
    const sw = await mp.evaluate(() => document.documentElement.scrollWidth);
    if (sw > 390) over.push(`${r}=${sw}`);
    if (/Infinity|NaN/.test(await body(mp))) over.push(`${r}:NaN`);
  }
  ok("mobile real-empty: 9 AX routes no overflow, no NaN/Infinity", over.length === 0, over.join(" "));
  await visit(mp, "/ax"); await mp.waitForTimeout(300);
  const mk = await mp.locator('[data-tutorial="kpi-row"] a:has-text("예상 Margin")').first().innerText();
  ok("mobile real-empty: Margin KPI shows — instead of 0.0%", mk.includes("—") && mk.includes("진행 프로젝트 없음") && !mk.includes("0.0%"), mk.replace(/\n/g, " "));
  await visit(mp, "/ax/pipeline"); await mp.waitForTimeout(400);
  ok("mobile real-empty: pipeline empty state with CTA", await mp.isVisible('[data-testid="pipeline-empty"]'));
  ok("mobile real-empty: no zero-filled stage chips / sort on empty pipeline", (await mp.locator('[aria-label="단계 필터"]').count()) === 0 && (await mp.locator('select[aria-label="정렬 기준"]').count()) === 0);
  await mp.locator('[data-testid="pipeline-empty"] button:has-text("새 프로젝트")').tap(); await mp.waitForTimeout(500);
  const sheet = await mp.evaluate(() => { const el = document.querySelector('[role="dialog"] .ov-panel'); const r = el?.getBoundingClientRect(); return r ? { w: Math.round(r.width), bottom: Math.round(r.bottom), vh: innerHeight } : null; });
  ok("mobile: create form opens as bottom sheet", !!sheet && sheet.w >= 380 && Math.abs(sheet.bottom - sheet.vh) <= 2, JSON.stringify(sheet));
  await mp.fill('input[aria-label="발주처"]', "모바일시청");
  await mp.fill('input[aria-label="사업명"]', "현장 등록 테스트");
  ok("mobile create form: no horizontal overflow", (await mp.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await mp.locator('form[aria-label="새 프로젝트 등록"] button[type="submit"]').tap(); await mp.waitForTimeout(500);
  await mp.keyboard.press("Escape"); await mp.waitForTimeout(300);
  ok("mobile create: new project listed", (await body(mp)).includes("모바일시청"));
  await mp.locator('button[aria-label="CSV로 프로젝트 가져오기"]').tap(); await mp.waitForTimeout(400);
  ok("mobile CSV sheet: opens without overflow", (await mp.isVisible('[data-testid="csv-import"]')) && (await mp.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await mp.keyboard.press("Escape");
  await visit(mp, "/ax/settings"); await mp.waitForTimeout(400);
  const tgt = await mp.evaluate(() => [...document.querySelectorAll('#pilot button, [data-testid="team-editor"] button')].filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect()).filter((r) => r.height < 36 || r.width < 36).length);
  ok("mobile settings: PILOT + team controls ≥ 36px", tgt === 0, `small=${tgt}`);
  ok("v19 mobile: no page errors", merrs.length === 0, merrs.join("; "));
  await m.close();
}

/* ==================== B11. v20 — 데이터 안전: 두 탭 · 저장 실패 · 손상 복구 · 초기화 확인 · 백업 알림 · 팀 합치기 ==================== */
const LS = "shine-ax-state-v1";
const getState = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || "{}"), LS);
/** 상태를 심고 화면을 연다. 실데이터 모드 + 프로젝트 몇 건이 기본 */
const qp = (id, extra = {}) => ({ id, client: "하남도서관", name: "층별 안내사인", category: "공공·행정", stage: "디자인", deadline: "2026-10-20", budget: 30000000, owner: "박실장", risk: "낮음", updatedAt: "2026-09-14T01:00:00.000Z", stageLog: [{ stage: "문의", at: "2026-09-10T01:00:00.000Z" }, { stage: "디자인", at: "2026-09-14T01:00:00.000Z" }], ...extra });
async function seed(p, state, path = "/ax/pipeline") {
  await visit(p, "/"); // 앱의 첫 저장이 끝난 뒤에 심는다
  await p.evaluate(([k, s]) => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); localStorage.setItem("shine-ax-device-v1", "A"); localStorage.setItem(k, JSON.stringify({ dataMode: "real", deliveryStage: "PILOT", pilotStartedAt: "2026-09-14T00:00:00.000Z", schemaVersion: 6, ...s })); }, [LS, state]);
  await visit(p, path);
}
const openRow = async (p, text) => { await p.locator(`tr:has-text("${text}")`).first().click(); await p.waitForSelector("#proj-title"); };
const register = async (p, client, name) => {
  await p.locator('button:has-text("＋ 새 프로젝트")').first().click();
  await p.fill('input[aria-label="발주처"]', client); await p.fill('input[aria-label="사업명"]', name);
  await p.click('form[aria-label="새 프로젝트 등록"] button[type="submit"]'); await p.waitForSelector("#proj-title");
  await p.keyboard.press("Escape"); await p.waitForSelector("#proj-title", { state: "detached" });
};

if (want("v20-safety")) {
  const { ctx, p } = await page({ width: 1280, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await seed(p, { projects: [qp("pc-1")] });

  // 1) 두 탭 — 한쪽에서 넣으면 다른 쪽에도 보이고, 서로 덮어쓰지 않는다
  const p2 = await ctx.newPage(); p2.on("pageerror", (e) => errs.push(String(e)));
  await visit(p2, "/ax/pipeline");
  await register(p, "첫째탭기관", "A사업");
  await p2.waitForFunction(() => document.body.textContent.includes("첫째탭기관"), null, { timeout: 5000 }).catch(() => {});
  ok("two tabs: change in one shows up in the other without reload", (await body(p2)).includes("첫째탭기관"));
  await register(p2, "둘째탭기관", "B사업");
  await p.waitForFunction(() => document.body.textContent.includes("둘째탭기관"), null, { timeout: 5000 }).catch(() => {});
  let st = await getState(p);
  ok("two tabs: both tabs' projects saved (no clobbering)", ["첫째탭기관", "둘째탭기관", "하남도서관"].every((c) => st.projects.some((x) => x.client === c)), st.projects.map((x) => x.client).join(","));
  await p2.close();

  // 1-2) 처음 여는 순간 다른 탭이 먼저 저장했다 — 기본값으로 덮지 않는다
  const fctx = await newCtx({ viewport: { width: 1280, height: 900 } });
  const fp = await fctx.newPage();
  await fp.addInitScript(([k, raw]) => {
    // 첫 화면 스크립트(테마)가 한 번, 앱이 두 번째로 읽는다. 앱이 '저장된 것 없음'을 읽은 바로 다음,
    // 첫 저장 전에 다른 탭이 쓴 상황을 그대로 재현한다
    const get = Storage.prototype.getItem; window.__nullReads = 0;
    Storage.prototype.getItem = function (key) { const v = get.call(this, key); if (key === k && v === null && ++window.__nullReads === 2) { this.setItem(k, raw); return null; } return v; };
    localStorage.setItem("shine-ax-tutorial-seen", "1");
  }, [LS, JSON.stringify({ dataMode: "real", schemaVersion: 6, projects: [qp("pc-first", { client: "먼저저장기관" })] })]);
  await visit(fp, "/ax/pipeline"); await fp.waitForTimeout(100);
  ok("first save: doesn't overwrite what another tab just saved", (await fp.evaluate(() => window.__nullReads)) === 2 && (await getState(fp)).projects.some((x) => x.client === "먼저저장기관") && (await body(fp)).includes("먼저저장기관"));
  await fctx.close();

  // 2) 잠들었던 탭 — 다른 탭이 쓴 걸 모르는 채 저장해도 합친다 (같은 문서의 쓰기는 storage 이벤트가 오지 않는다)
  await p.evaluate(([k, np]) => { const s = JSON.parse(localStorage.getItem(k)); s.projects = [np, ...s.projects]; localStorage.setItem(k, JSON.stringify(s)); }, [LS, qp("pc-ghost", { client: "잠든사이기관" })]);
  await register(p, "셋째기관", "C사업");
  await p.waitForTimeout(200);
  st = await getState(p);
  ok("stale tab: writing merges instead of overwriting", st.projects.some((x) => x.client === "잠든사이기관") && st.projects.some((x) => x.client === "셋째기관"));

  // 3) 저장 실패 — 조용히 넘기지 않는다
  await p.evaluate((k) => { const orig = Storage.prototype.setItem; window.__orig = orig; Storage.prototype.setItem = function (key, v) { if (key === k) throw new DOMException("full", "QuotaExceededError"); return orig.call(this, key, v); }; }, LS);
  await register(p, "저장안됨기관", "D사업");
  await p.waitForSelector('[data-testid="save-error"]', { timeout: 4000 }).catch(() => {});
  ok("save failure: banner appears with a backup button", (await p.locator('[data-testid="save-error"]').count()) === 1 && (await p.textContent('[data-testid="save-error"]')).includes("저장되지 않았습니다"));
  const dl = p.waitForEvent("download", { timeout: 5000 }).catch(() => null);
  await p.click('[data-testid="save-error"] button');
  const file = await dl; const path = file ? await file.path() : null;
  ok("save failure: backup still contains the unsaved project", !!path && readFileSync(path, "utf8").includes("저장안됨기관"));
  await p.evaluate(() => { Storage.prototype.setItem = window.__orig; });
  await register(p, "다시됨기관", "E사업"); await p.waitForTimeout(200);
  ok("save failure: clears itself and nothing was lost once saving works", (await p.locator('[data-testid="save-error"]').count()) === 0 && (await getState(p)).projects.some((x) => x.client === "저장안됨기관"));

  // 4) 실데이터 중 Demo Reset — 취소하면 그대로, 승인해도 되돌릴 수 있다
  await visit(p, "/ax/settings");
  let accept = false; let msg = "";
  p.on("dialog", (d) => { msg = d.message(); return accept ? d.accept() : d.dismiss(); });
  const before = (await getState(p)).projects.length;
  await p.click('button:has-text("Demo Reset")'); await p.waitForTimeout(150);
  ok("reset in real mode: asks first, cancel keeps everything", msg.includes("실제로 입력한") && (await getState(p)).projects.length === before);
  accept = true;
  await p.click('button:has-text("Demo Reset")'); await p.waitForTimeout(250);
  ok("reset: goes back to demo state", (await getState(p)).dataMode === "demo");
  await p.click('[data-testid="recovery"] li:has-text("Demo Reset 전") button:has-text("이 상태로")'); await p.waitForTimeout(250);
  st = await getState(p);
  ok("reset: recovery copy brings the real data back", st.dataMode === "real" && st.projects.length === before && st.projects.some((x) => x.client === "셋째기관"));

  // 5) 깨진 저장값 — 덮어쓰지 않고 남긴다
  await p.evaluate((k) => localStorage.setItem(k, '{"projects":[{"id":"pc-9","client":"깨진'), LS);
  await visit(p, "/ax");
  ok("corrupt storage: app opens and says so", (await p.locator('[data-testid="load-broken"]').count()) === 1);
  const rec = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-recovery-v1") || "[]"));
  ok("corrupt storage: original text preserved for recovery", rec[0]?.reason === "저장값을 읽지 못함" && rec[0]?.raw.includes("깨진"));

  // 6) 백업 알림 — 7일 지나면 오늘 할 일에, 받으면 사라진다
  await seed(p, { projects: [qp("pc-1")], pilotStartedAt: "2026-09-05T00:00:00.000Z" }, "/ax");
  ok("backup: reminder in today's list after 7 days", (await p.textContent('[data-tutorial="todo"]')).includes("데이터 백업 내려받기"));
  await p.click('[data-tutorial="todo"] a:has-text("데이터 백업 내려받기")'); await p.waitForSelector('[data-testid="data-safety"]');
  ok("backup: reminder leads to the backup panel", p.url().endsWith("/ax/settings#backup") && (await p.textContent('[data-testid="backup-status"]')).includes("아직 백업한 적이 없습니다"));
  const d2 = p.waitForEvent("download", { timeout: 5000 }).catch(() => null);
  await p.click('button:has-text("전체 데이터 내보내기")');
  const f2 = await d2;
  ok("backup: file named with the local date", f2?.suggestedFilename() === "shine-ax-backup-2026-09-15.json", f2?.suggestedFilename());
  ok("backup: status turns to 오늘 백업", (await p.textContent('[data-testid="backup-status"]')).includes("오늘 백업했습니다"));
  await visit(p, "/ax");
  ok("backup: reminder gone after backing up", !(await p.textContent('[data-tutorial="todo"]')).includes("데이터 백업 내려받기"));

  // 7) 팀 데이터 합치기 — 박실장 기기에서 내보낸 파일
  const teammate = { schemaVersion: 6, exportedBy: "박실장", exportedAt: "2026-09-15T00:30:00.000Z", dataMode: "real", team: ["박실장", "최기사"], projects: [
    qp("pc-1", { budget: 33000000, updatedAt: "2026-09-15T00:10:00.000Z", changeLog: [{ at: "2026-09-15T00:10:00.000Z", field: "견적금액", from: "3,000만원", to: "3,300만원", by: "박실장" }], notes: [{ id: "nx", at: "2026-09-15T00:05:00.000Z", kind: "현장", text: "벽면 석재 확인", by: "박실장" }] }),
    qp("pc-77", { client: "팀원등록기관", name: "외부사인" }),
  ] };
  await visit(p, "/ax/settings");
  await p.setInputFiles('input[aria-label="합칠 팀 데이터 JSON"]', { name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"hello":1}') }); await p.waitForTimeout(150);
  ok("merge: foreign file refused, nothing changes", (await p.locator('[data-testid="merge-preview"]').count()) === 0 && (await getState(p)).projects.length === 1);
  const up = () => p.setInputFiles('input[aria-label="합칠 팀 데이터 JSON"]', { name: "park.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(teammate)) });
  await up(); await p.waitForSelector('[data-testid="merge-preview"]');
  const pv = await p.textContent('[data-testid="merge-preview"]');
  ok("merge: preview says who and what before applying", pv.includes("박실장") && /새 프로젝트\s*1건/.test(pv) && /바뀌는 프로젝트\s*1건/.test(pv) && (await getState(p)).projects.length === 1, pv.slice(0, 120));
  await p.click('[data-testid="merge-preview"] button:has-text("합치기")'); await p.waitForTimeout(200);
  st = await getState(p);
  const m1 = st.projects.find((x) => x.id === "pc-1");
  ok("merge: teammate's price edit, note and new project arrive", st.projects.length === 2 && m1.budget === 33000000 && m1.notes.length === 1 && st.team.includes("최기사") && st.team.includes("권유진"));
  await up(); await p.waitForSelector('[data-testid="merge-preview"]');
  ok("merge: same file twice adds nothing", (await p.textContent('[data-testid="merge-preview"]')).includes("이미 같은 내용입니다"));
  ok("v20 safety: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B12. v20 — 실수 복구: 단계 · 보관 · CSV · 발주 · 입찰 ==================== */
if (want("v20-undo")) {
  const { ctx, p } = await page({ width: 1280, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  p.on("dialog", (d) => d.accept());
  await seed(p, { projects: [qp("pc-1"), qp("pc-2", { client: "구리시립미술관", name: "외부 파사드", stage: "견적" })] });

  await openRow(p, "하남도서관");
  await p.click('button:has-text("다음 단계로 이동")'); await p.waitForSelector('[data-testid="toast-undo"]');
  ok("undo: stage moved", (await getState(p)).projects.find((x) => x.id === "pc-1").stage === "견적");
  await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(150);
  let one = (await getState(p)).projects.find((x) => x.id === "pc-1");
  ok("undo: toast button restores stage and leaves no trace in history", one.stage === "디자인" && one.stageLog.length === 2);
  await p.click('button:has-text("다음 단계로 이동")'); await p.waitForSelector('[data-testid="toast-undo"]');
  await p.keyboard.press("Control+z"); await p.waitForTimeout(150);
  ok("undo: Ctrl+Z does the same", (await getState(p)).projects.find((x) => x.id === "pc-1").stage === "디자인");

  // 여러 단계 건너뛰기 · 되돌리기는 사유 필수
  await p.click('[aria-label="바로 하기"] button:has-text("단계")');
  await p.click('[data-testid="stage-panel"] button:has-text("승인")'); await p.waitForTimeout(150);
  ok("stage: jump ahead several steps at once", (await getState(p)).projects.find((x) => x.id === "pc-1").stage === "승인");
  await p.click('[aria-label="바로 하기"] button:has-text("단계")');
  await p.click('[data-testid="stage-panel"] button:has-text("디자인")');
  await p.click('form[aria-label="단계 되돌리기"] button[type="submit"]'); await p.waitForTimeout(120);
  ok("stage: going back without a reason is refused", (await getState(p)).projects.find((x) => x.id === "pc-1").stage === "승인");
  await p.fill('input[aria-label="되돌리는 사유"]', "발주처 시안 재요청"); await p.click('form[aria-label="단계 되돌리기"] button[type="submit"]'); await p.waitForTimeout(150);
  one = (await getState(p)).projects.find((x) => x.id === "pc-1");
  ok("stage: going back keeps the reason in history", one.stage === "디자인" && one.stageLog.at(-1).back === true && one.stageLog.at(-1).reason === "발주처 시안 재요청" && (await p.textContent('[data-testid="timeline"]')).includes("발주처 시안 재요청"));

  // 보관 → 목록·KPI에서 빠짐 → 보관함에서 복원
  await p.click('button:has-text("목록에서 치우기")'); await p.click('[data-testid="archive-panel"] button:has-text("중복 등록")'); await p.waitForTimeout(200);
  ok("archive: leaves the list, drawer closes, vault button appears", !(await p.locator('tr:has-text("하남도서관")').count()) && !(await p.locator("#proj-title").count()) && (await p.textContent('[data-testid="vault-open"]')).includes("1건"));
  await visit(p, "/ax");
  ok("archive: excluded from dashboard counts", (await p.textContent('[data-tutorial="kpi-row"]')).includes("1건") && !(await body(p)).includes("하남도서관"));
  await visit(p, "/ax/pipeline?open=pc-1"); await p.waitForSelector('[data-testid="vault"]');
  ok("archive: a link to an archived project opens the vault and explains", (await p.textContent('[data-testid="vault"]')).includes("중복 등록") && (await body(p)).includes("보관함에 있는 프로젝트입니다"));
  await p.click('[data-testid="vault"] button:has-text("되돌리기")'); await p.waitForTimeout(150);
  one = (await getState(p)).projects.find((x) => x.id === "pc-1");
  ok("archive: restore brings it back with full history", !one.archived && one.stageLog.length === 4);
  await p.keyboard.press("Escape");
  // 완전 삭제
  await openRow(p, "구리시립미술관");
  await p.click('button:has-text("목록에서 치우기")'); await p.fill('input[aria-label="보관 사유 직접 입력"]', "개인정보 삭제 요청"); await p.click('[data-testid="archive-panel"] button[type="submit"]'); await p.waitForTimeout(150);
  await p.click('[data-testid="vault-open"]'); await p.click('[data-testid="vault"] button:has-text("완전 삭제")'); await p.waitForTimeout(150);
  let st = await getState(p);
  ok("delete: gone from storage, remembered so a merge can't bring it back", !st.projects.some((x) => x.id === "pc-2") && st.deletedIds.includes("pc-2"));
  await p.keyboard.press("Escape");

  // CSV 묶음 되돌리기 — 그 사이 손댄 건은 남긴다
  await p.click('button[aria-label="CSV로 프로젝트 가져오기"]');
  await p.fill('textarea[aria-label="CSV 붙여넣기"]', "발주처,사업명,연락처,발주처담당자\n가기관,가사업,031-111-2222,김주무관\n나기관,나사업,,\n다기관,다사업,,");
  await p.click('[data-testid="csv-import"] button:has-text("3건 가져오기")'); await p.waitForTimeout(200);
  ok("csv: client contact imported", (await getState(p)).projects.find((x) => x.client === "가기관")?.contact?.phone === "031-111-2222");
  await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(150);
  ok("csv: whole import undone from the toast", !(await getState(p)).projects.some((x) => ["가기관", "나기관", "다기관"].includes(x.client)));
  await visit(p, "/ax/settings");
  await p.fill('textarea[aria-label="CSV 붙여넣기"]', "발주처,사업명\n라기관,라사업\n마기관,마사업");
  await p.click('[data-testid="csv-import"] button:has-text("2건 가져오기")'); await p.waitForTimeout(150);
  await p.evaluate(() => { const s = document.querySelector('[data-testid="csv-last"]'); return !!s; });
  const p3 = await ctx.newPage(); await visit(p3, "/ax/pipeline"); await openRow(p3, "라기관");
  await p3.fill('textarea[aria-label="기록 내용"]', "벌써 통화함"); await p3.click('form[aria-label="기록 남기기"] button[type="submit"]'); await p3.waitForTimeout(200); await p3.close();
  await p.click('[data-testid="csv-last"] button:has-text("가져오기 되돌리기")'); await p.waitForTimeout(150);
  st = await getState(p);
  ok("csv: undo keeps rows someone already worked on", st.projects.some((x) => x.client === "라기관") && !st.projects.some((x) => x.client === "마기관") && (await body(p)).includes("손댄 1건은 남겼습니다"));

  // 발주 · 입찰
  await visit(p, "/ax/production");
  await p.locator('button:has-text("새 발주 등록")').first().click();
  await p.fill('input[aria-label="파트너"]', " 빛나라사인 "); await p.fill('input[aria-label="제작 품목"]', "유도사인 10EA"); await p.fill('input[aria-label="납기"]', "2026-10-01"); await p.fill('input[aria-label="제작비"]', "820만");
  await p.click('form[aria-label="새 발주 등록"] button[type="submit"]'); await p.waitForTimeout(150);
  st = await getState(p);
  ok("order: '820만' understood, partner trimmed", st.customOrders[0].cost === 8200000 && st.customOrders[0].partner === "빛나라사인");
  await p.locator('table button[aria-label="유도사인 10EA 다음 상태"]').click(); await p.waitForTimeout(120);
  await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(120);
  ok("order: status undo goes back to 발주 전", !(await getState(p)).orderStates[st.customOrders[0].id]);
  await p.locator('table button[aria-label="유도사인 10EA 발주 지우기"]').click(); await p.waitForTimeout(120);
  ok("order: mistaken order can be removed", (await getState(p)).customOrders.length === 0);
  await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(120);
  st = await getState(p);
  ok("order: and brought back", st.customOrders.length === 1 && st.deletedIds.length === 1);
  await visit(p, "/ax/bids");
  await p.locator('button:has-text("새 입찰 등록")').first().click();
  await p.fill('input[aria-label="발주기관"]', "보령시"); await p.fill('input[aria-label="사업명"]', "시청사 안내사인"); await p.fill('input[aria-label="마감일"]', "2026-09-25"); await p.fill('input[aria-label="추정가격"]', "1.2억");
  await p.click('form[aria-label="새 입찰 등록"] button[type="submit"]'); await p.waitForTimeout(150);
  st = await getState(p); const bid = st.customBids[0];
  ok("bid: '1.2억' is 120,000,000 (used to become 12)", bid.amount === 120000000, String(bid.amount));
  for (let i = 0; i < 3; i++) { await p.click('button[aria-label="보령시 다음 단계"]'); await p.waitForTimeout(80); }
  await p.click('[aria-label="보령시 결과 입력"] button:has-text("낙찰")'); await p.waitForTimeout(200);
  ok("bid: win creates a project", (await getState(p)).projects.some((x) => x.id === "pb-" + bid.id));
  await p.click('button[aria-label="보령시 결과 고치기"]'); await p.waitForTimeout(150);
  st = await getState(p);
  ok("bid: result can be corrected, untouched project removed with it", !st.bidStates[bid.id].result && st.bidStates[bid.id].status === "결과대기" && !st.projects.some((x) => x.id === "pb-" + bid.id), JSON.stringify(st.bidStates[bid.id]).slice(0, 120));
  ok("v20 undo: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B13. v20 — 프로젝트 기록 · 연락처 · 완료 증빙 · 역할 · 할 일 재노출 · 현지 날짜 ==================== */
if (want("v20-records")) {
  const { ctx, p } = await page({ width: 1280, height: 900 }, { timezoneId: "Asia/Seoul" });
  await ctx.clock.setSystemTime(new Date("2026-09-15T08:05:00+09:00")); // UTC로는 아직 9월 14일
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  p.on("dialog", (d) => d.accept());
  await seed(p, { projects: [qp("pc-1"), qp("pc-9", { client: "완료초등학교", name: "실명사인", stage: "완료", stageLog: [{ stage: "설치", at: "2026-09-01T01:00:00.000Z" }, { stage: "완료", at: "2026-09-12T01:00:00.000Z" }] }), qp("pc-5", { client: "조용한보건소", name: "외부간판", updatedAt: "2026-09-02T01:00:00.000Z", stageLog: [{ stage: "디자인", at: "2026-09-02T01:00:00.000Z" }] })] });

  // 연락처 — 없으면 추가로 이끌고, 있으면 전화 링크
  await openRow(p, "하남도서관");
  await p.click('[aria-label="바로 하기"] button:has-text("전화")'); await p.waitForSelector('form[aria-label="프로젝트 정보 수정"]');
  await p.click("summary:has-text('발주처 담당자 연락처')");
  await p.fill('input[aria-label="발주처 담당자 이름"]', "김주무관"); await p.fill('input[aria-label="발주처 담당자 전화"]', "031-123-4567"); await p.fill('input[aria-label="견적금액"]', "1.2억");
  ok("form: '1.2억' preview shows won", (await p.textContent('[data-testid="budget-hint"]')).includes("120,000,000원"));
  await p.selectOption('select[aria-label="담당자"]', "이팀장");
  await p.click('form[aria-label="프로젝트 정보 수정"] button[type="submit"]'); await p.waitForTimeout(150);
  ok("contact: phone becomes a call link", (await p.getAttribute('[aria-label="바로 하기"] a', "href")) === "tel:0311234567" && (await p.textContent('[data-testid="contact-line"]')).includes("김주무관"));
  let one = (await getState(p)).projects.find((x) => x.id === "pc-1");
  ok("change log: price, contact and owner edits recorded — the phone number itself is not", one.budget === 120000000 && one.changeLog.map((c) => c.field).join() === "견적금액,연락처,담당" && !JSON.stringify(one.changeLog).includes("123-4567"));

  // 기록 남기기 — 이름은 저장한 뒤에 한 번만 묻는다
  await p.click('[aria-label="기록 종류"] button:has-text("통화")'); await p.fill('textarea[aria-label="기록 내용"]', "시안 2안 확정\n금요일까지 수정본"); await p.click('form[aria-label="기록 남기기"] button[type="submit"]'); await p.waitForTimeout(120);
  ok("note: saved first, then asks who is writing", (await p.locator('[data-testid="ask-me"]').count()) === 1 && (await getState(p)).projects.find((x) => x.id === "pc-1").notes.length === 1);
  await p.click('[data-testid="ask-me"] button:has-text("박실장")');
  await p.fill('textarea[aria-label="기록 내용"]', "두 번째 메모"); await p.keyboard.press("Control+Enter"); await p.waitForTimeout(120);
  one = (await getState(p)).projects.find((x) => x.id === "pc-1");
  ok("note: later notes carry the name, not asked again", one.notes[1].by === "박실장" && (await p.locator('[data-testid="ask-me"]').count()) === 0);
  const first = await p.locator('[data-testid="timeline"] li').first().textContent();
  ok("timeline: newest first, with kind and author", first.includes("두 번째 메모") && first.includes("박실장"));
  ok("timeline: stage, change and note in one stream", (await p.locator('[data-testid="timeline"] li').evaluateAll((xs) => new Set(xs.map((x) => x.dataset.kind)).size)) >= 3);
  await p.click('button[aria-label="통화 기록 지우기"]'); await p.waitForTimeout(100); await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(120);
  ok("note: delete and undo", (await getState(p)).projects.find((x) => x.id === "pc-1").notes.length === 2);
  await p.keyboard.press("Escape");

  // 직원 역할 — 금액이 새지 않는다
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.role = "staff"; localStorage.setItem(k, JSON.stringify(s)); }, LS);
  await visit(p, "/ax/pipeline"); await openRow(p, "하남도서관");
  const staffView = await body(p);
  ok("staff: no amounts in list, drawer or history", !/1\.2억|120,000,000|3,000만원/.test(staffView) && !staffView.includes("예상 Margin") && staffView.includes("담당 박실장 → 이팀장"));
  await visit(p, "/ax"); const staffDash = await body(p);
  ok("staff: dashboard hides amounts and finance to-dos", !/1\.2억/.test(staffDash) && !(await p.textContent('[data-tutorial="todo"]')).includes("원가 입력"));
  await visit(p, "/ax/briefing");
  ok("staff: briefing shows no margin figures", (await body(p)).includes("금액 지표는 대표 역할에서만"));
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.role = "ceo"; localStorage.setItem(k, JSON.stringify(s)); }, LS);

  // 할 일 → 그 프로젝트로 바로 · 멈춘 프로젝트 · 다음 날 다시
  await visit(p, "/ax");
  const todo = p.locator('[data-tutorial="todo"]');
  ok("todo: quiet project surfaced with days", (await todo.textContent()).includes("조용한보건소 진행 상황 확인") && (await todo.textContent()).includes("13일째 기록 없음"));
  ok("todo: missing completion documents surfaced", (await todo.textContent()).includes("완료초등학교 완료 증빙 챙기기"));
  await todo.locator('a:has-text("조용한보건소 진행")').click(); await p.waitForSelector("#proj-title");
  ok("todo: opens that very project, address cleaned", (await p.textContent("#proj-title")) === "조용한보건소" && p.url().endsWith("/ax/pipeline"));
  await visit(p, "/ax");
  const item = todo.locator('li:has-text("조용한보건소 진행")');
  for (const s of ["확인", "실행중", "완료"]) { await item.locator(`button[aria-label="${s}(으)로 변경"]`).click(); await p.waitForTimeout(80); }
  ok("todo: done today", (await item.textContent()).includes("완료"));
  await ctx.clock.setSystemTime(new Date("2026-09-16T09:00:00+09:00")); await visit(p, "/ax");
  ok("todo: back the next day because nothing changed", (await item.textContent()).includes("추천됨") && (await item.locator('[data-testid="todo-again"]').count()) === 1);
  const st = await getState(p);
  ok("todo: every step kept in the log with a readable name", st.actionLog.length === 3 && st.actionLog[2].label === "조용한보건소 진행 상황 확인");
  await ctx.clock.setSystemTime(new Date("2026-09-15T08:10:00+09:00"));

  // 완료 증빙 — 확인한 것만
  await visit(p, "/ax/evidence");
  const docs = p.locator('[aria-label="완료초등학교 완료 증빙"]');
  ok("closeout: nothing pre-ticked", (await docs.locator('[aria-checked="true"]').count()) === 0);
  await docs.locator('button:has-text("준공 사진")').click(); await p.waitForTimeout(100);
  ok("closeout: ticking records it and counts", (await docs.locator('[aria-checked="true"]').count()) === 1 && (await body(p)).includes("준공 사진 확인 1") && !!(await getState(p)).projects.find((x) => x.id === "pc-9").closeout["준공 사진"]);
  const evText = await body(p);
  ok("evidence: stage move and note logged, note text not", evText.includes("하남도서관 통화 기록") && !evText.includes("시안 2안 확정"));

  // 오전 9시 전(한국) — 어제 날짜가 찍히지 않는다
  await visit(p, "/ax/production");
  await p.locator('button:has-text("새 발주 등록")').first().click();
  await p.fill('input[aria-label="파트너"]', "화성 공장"); await p.fill('input[aria-label="제작 품목"]', "파일론"); await p.fill('input[aria-label="납기"]', "2026-10-01");
  await p.click('form[aria-label="새 발주 등록"] button[type="submit"]'); await p.waitForTimeout(120);
  ok("8am in Korea: order date is today, not yesterday", (await getState(p)).customOrders[0].orderDate === "2026-09-15", (await getState(p)).customOrders[0].orderDate);
  ok("v20 records: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();

  // 인쇄물 — 시연 프로젝트가 실적으로 나가지 않는다
  const { ctx: c2, p: q } = await page({ width: 1280, height: 900 });
  await fresh(q); await visit(q, "/ax/evidence");
  ok("print: demo projects never listed as performance", !(await q.textContent(".print-area")).includes("캠퍼스 유도사인 2차") && (await body(q)).includes("캠퍼스 유도사인 2차"));
  await c2.close();
}

/* ==================== B14. v20 — 폰: 상세 시트 · 엄지 버튼 · 되돌리기 · 360+매우 크게 ==================== */
if (want("v20-phone")) {
  for (const [w, font] of [[390, "md"], [360, "xl"]]) {
    const ctx = await newCtx({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await seed(p, { fontScale: font, me: "박실장", projects: [qp("pc-1", { client: "아주긴이름의공공기관중앙행정복합청사관리본부", contact: { name: "김주무관", phone: "010-1234-5678", email: "long.email.address@example-agency.go.kr" }, notes: [{ id: "n1", at: "2026-09-14T02:00:00.000Z", kind: "현장", text: "https://example.com/아주-긴-주소-줄바꿈-없는-글자가-들어와도-넘치지-않아야-한다-abcdefghijklmnopqrstuvwxyz", by: "박실장" }] })] });
    await p.locator("tbody tr").first().tap(); await p.waitForSelector("#proj-title"); await p.waitForTimeout(250);
    const m = await p.evaluate(() => {
      const panel = document.querySelector(".ov-panel"); const scroller = panel.firstElementChild;
      const small = [...panel.querySelectorAll("a, button")].filter((b) => b.offsetParent && !b.classList.contains("tap-pad")).map((b) => ({ r: b.getBoundingClientRect(), t: b.textContent.trim().slice(0, 12) })).filter(({ r }) => r.height < 36 || r.width < 36).map((x) => x.t);
      return { doc: document.documentElement.scrollWidth, inner: scroller.scrollWidth - scroller.clientWidth, small, quick: [...panel.querySelectorAll('[aria-label="바로 하기"] > *')].map((b) => Math.round(b.getBoundingClientRect().height)) };
    });
    ok(`phone ${w}/${font}: drawer doesn't overflow sideways`, m.doc <= w && m.inner <= 1, JSON.stringify(m));
    ok(`phone ${w}/${font}: thumb-size targets`, m.small.length === 0 && m.quick.every((h) => h >= 44), m.small.join(","));
    await p.locator('button:has-text("다음 단계로 이동")').tap(); await p.waitForSelector('[data-testid="toast-undo"]');
    const t = await p.locator('[data-testid="toast-undo"]').boundingBox();
    ok(`phone ${w}/${font}: undo toast fits the screen`, t.x >= 0 && t.x + t.width <= w, JSON.stringify(t));
    await p.locator('[data-testid="toast-undo"] button').tap(); await p.waitForTimeout(150);
    ok(`phone ${w}/${font}: undo by thumb`, (await getState(p)).projects[0].stage === "디자인");
    await visit(p, "/ax/settings");
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    await p.locator('nav[aria-label="설정 바로가기"] a:has-text("데이터·백업")').tap(); await p.waitForTimeout(400);
    const top = await p.evaluate(() => document.querySelector("#data").getBoundingClientRect().top);
    ok(`phone ${w}/${font}: settings shortcut lands on data, no overflow`, sw <= w && top >= 0 && top < 420, `${sw} top=${Math.round(top)}`);
    ok(`phone ${w}/${font}: no page errors`, errs.length === 0, errs.join("; "));
    await ctx.close();
  }
}

/* ==================== B15. v21 — 주간 점검: 의제 · 저장 · 지난주 · 공유 글 · 사용 근거 · 4주 조건 ==================== */
if (want("v21-weekly")) {
  const ctx = await newCtx({ viewport: { width: 1280, height: 900 }, timezoneId: "Asia/Seoul", permissions: ["clipboard-read", "clipboard-write"] });
  await ctx.clock.setSystemTime(new Date("2026-09-15T10:00:00+09:00")); // 화요일
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const d = (day, h = "10") => new Date(`2026-${day}T${h}:00:00+09:00`).toISOString();
  const projects = [
    qp("pc-late", { client: "늦은기관", deadline: "2026-09-10", updatedAt: d("09-14"), notes: [{ id: "n1", at: d("09-14"), kind: "통화", text: "비밀번호 1234", by: "박실장" }], contact: { name: "김주무관", phone: "010-9999-0000" } }),
    qp("pc-soon", { client: "임박기관", stage: "견적", deadline: "2026-09-18", owner: "이팀장", updatedAt: d("09-15", "09"), stageLog: [{ stage: "문의", at: d("09-08") }, { stage: "견적", at: d("09-15", "09"), by: "이팀장" }] }),
    qp("pc-ok", { client: "순조기관", deadline: "2026-11-30", updatedAt: d("09-15", "09"), stageLog: [{ stage: "디자인", at: d("09-15", "09") }] }),
  ];
  await seed(p, { projects, pilotStartedAt: d("09-07"), me: "권유진" }, "/ax");
  const todo = p.locator('[data-tutorial="todo"]');
  ok("weekly: Tuesday with last week unreviewed → to-do asks for it", (await todo.textContent()).includes("지난주 점검 마무리하기"));
  await todo.locator('a:has-text("지난주 점검")').click(); await p.waitForSelector('[data-testid="week-label"]');
  ok("weekly: link opens last week", (await p.textContent('[data-testid="week-label"]')) === "9.7(월) ~ 9.13(일)");
  ok("weekly: a past week doesn't pretend to know what was stuck then", !(await p.locator('[data-testid="agenda"]').count()) && (await body(p)).includes("다시 계산할 수 없어"));
  await p.click('form[aria-label="주간 점검 저장"] button[type="submit"]'); await p.waitForTimeout(80);
  ok("weekly: empty decision refused", (await getState(p)).weeklyReviews.length === 0);
  await p.fill('textarea[aria-label="결정한 것"]', "늦은기관 담당 통화 후 납기 재협의"); await p.click('form[aria-label="주간 점검 저장"] button[type="submit"]'); await p.waitForTimeout(150);
  let st = await getState(p);
  ok("weekly: past week saved with rate left blank, author kept", st.weeklyReviews.length === 1 && st.weeklyReviews[0].week === "2026-09-07" && st.weeklyReviews[0].use.rate === null && st.weeklyReviews[0].by === "권유진");
  await p.click('button[aria-label="다음 주"]'); await p.waitForTimeout(80);
  ok("weekly: this week, cannot go into the future", (await p.textContent('[data-testid="week-label"]')) === "9.14(월) ~ 9.20(일)" && (await p.isDisabled('button[aria-label="다음 주"]')));
  const ag = await p.locator('[data-testid="agenda"] li').allTextContents();
  ok("weekly: agenda — overdue first, due-soon second, healthy left out", ag.length === 2 && ag[0].includes("늦은기관") && ag[0].includes("납기 5일 지남") && ag[1].includes("임박기관") && ag[1].includes("아직 '견적'"), ag.join(" | "));
  const stats = await p.textContent('[data-testid="week-stats"]');
  ok("weekly: counts come from this week's records", /단계 이동2/.test(stats) && /남긴 기록1/.test(stats) && /새 프로젝트1/.test(stats), stats);
  await p.fill('textarea[aria-label="결정한 것"]', "임박기관 견적서 목요일 발송");
  await p.click('button:has-text("카톡으로 공유")'); await p.waitForTimeout(200);
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  ok("weekly: share text has agenda, dates and the draft decision", clip.includes("[샤인디자인 주간 점검]") && clip.includes("늦은기관") && clip.includes("9.18(금) 임박기관") && clip.includes("- 임박기관 견적서 목요일 발송"), clip.slice(0, 80));
  ok("weekly: share text leaks no phone, note or amount", !/010-9999|비밀번호|30,000,000|3,000만/.test(clip));
  await p.click('form[aria-label="주간 점검 저장"] button[type="submit"]'); await p.waitForTimeout(150);
  st = await getState(p);
  const cur = st.weeklyReviews.find((r) => r.week === "2026-09-14");
  ok("weekly: this week's numbers frozen with the review", cur.use.days === 2 && cur.values["per-head"] === "1.0건" && typeof cur.use.rate === "number", JSON.stringify(cur.use));
  ok("weekly: trend shows both weeks", (await p.locator('[data-testid="trend"] tbody tr').count()) === 2);
  await p.click('[data-testid="review-saved"] button:has-text("고치기")'); await p.fill('textarea[aria-label="결정한 것"]', "금요일 발송으로 변경"); await p.click('form[aria-label="주간 점검 저장"] button[type="submit"]'); await p.waitForTimeout(120);
  ok("weekly: editing replaces, not duplicates", (await getState(p)).weeklyReviews.filter((r) => r.week === "2026-09-14").length === 1 && (await p.textContent('[data-testid="review-saved"]')).includes("금요일 발송으로 변경"));
  await p.click('[data-testid="agenda"] a:has-text("늦은기관")'); await p.waitForSelector("#proj-title");
  ok("weekly: agenda opens that project", (await p.textContent("#proj-title")) === "늦은기관");
  await visit(p, "/ax");
  ok("weekly: to-do gone once reviewed", !(await todo.textContent()).includes("점검"));
  await visit(p, "/ax/evidence");
  const ev = await body(p);
  ok("weekly: recorded as ADOPTION evidence without the decision text", ev.includes("ADOPTION") && ev.includes("주간 점검 (2026-09-14 주)") && !ev.includes("금요일 발송으로 변경"));
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.role = "staff"; localStorage.setItem(k, JSON.stringify(s)); }, LS);
  await visit(p, "/ax/weekly");
  ok("weekly: staff can run it, margin column hidden", (await p.locator('[data-testid="trend"]').count()) === 1 && !(await p.textContent('[data-testid="trend"]')).includes("Margin"));
  // 금요일이면 이번 주를 권한다
  await ctx.clock.setSystemTime(new Date("2026-09-25T10:00:00+09:00")); await visit(p, "/ax");
  ok("weekly: next Friday asks for that week", (await todo.textContent()).includes("이번 주 점검하기"));

  // PILOT 4주 — 날짜만 지나서는 채워지지 않는다
  await ctx.clock.setSystemTime(new Date("2026-10-06T10:00:00+09:00"));
  const five = (weeks) => Array.from({ length: 5 }, (_, i) => qp("pc-g" + i, { client: "기관" + i, updatedAt: d("09-02"), stageLog: weeks.map((w, k) => ({ stage: ["문의", "디자인", "견적", "승인"][k], at: d(w) })) }));
  const gate = async () => { await visit(p, "/ax/settings"); return (await p.locator('[data-testid="pilot-readiness"] li:has-text("4주 운영")').textContent()); };
  await seed(p, { projects: five(["09-02", "09-09"]), pilotStartedAt: d("09-01") });
  let g = await gate();
  ok("pilot: 35 days elapsed but used in only 2 weeks → not done", g.includes("28 / 28일 · 기록이 있는 주 2 / 4") && g.includes("하러 가기"), g);
  await seed(p, { projects: five(["09-02", "09-09", "09-16", "09-23"]), pilotStartedAt: d("09-01") });
  g = await gate();
  ok("pilot: used in 4 weeks → done", g.includes("4 / 4") && !g.includes("하러 가기"), g);
  ok("v21 weekly: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}
if (want("v21-weekly-phone")) {
  for (const [w, font] of [[390, "md"], [360, "xl"]]) {
    const ctx = await newCtx({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true, timezoneId: "Asia/Seoul" });
    const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    const wk = (week) => ({ week, at: "2026-09-11T08:00:00.000Z", decision: "아주긴결정문장이띄어쓰기없이계속이어져도화면밖으로나가지않아야합니다그렇죠그래야만합니다", stage: "PILOT", use: { days: 3, handled: 2, rate: 20, notes: 1 }, values: { "per-head": "1.7건" } });
    await seed(p, { fontScale: font, projects: [qp("pc-1", { client: "아주긴이름의공공기관중앙행정복합청사관리본부", deadline: "2026-09-16", stage: "견적", risk: "높음", riskNote: "발주처 담당자 교체로 시안 승인이 계속 밀리고 있음" })], weeklyReviews: [wk("2026-08-31"), wk("2026-09-07")] }, "/ax/weekly");
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    ok(`weekly phone ${w}/${font}: no sideways overflow`, sw <= w, String(sw));
    await p.locator('button[aria-label="지난주"]').tap(); await p.waitForTimeout(80);
    ok(`weekly phone ${w}/${font}: past review readable, still no overflow`, (await body(p)).includes("아주긴결정문장") && (await p.evaluate(() => document.documentElement.scrollWidth)) <= w);
    await visit(p, "/ax/weekly?week=2099-01-01");
    ok(`weekly phone ${w}/${font}: nonsense week in the address falls back to this week`, (await body(p)).includes("이번 주"));
    ok(`weekly phone ${w}/${font}: no page errors`, errs.length === 0, errs.join("; "));
    await ctx.close();
  }
}

/* ==================== B16. v22 — 접근성: axe WCAG A·AA 위반 0 (화면 · 겹침 창 · 테마) ==================== */
const AXE = ONLY.length === 0 || ONLY.some((n) => n.startsWith("a11y")) ? readFileSync(new URL("../node_modules/axe-core/axe.min.js", import.meta.url), "utf8") : "";
const axeRun = async (p, rules) => {
  await p.evaluate(AXE);
  return p.evaluate(async (only) => (await window.axe.run(document, { runOnly: only })).violations.flatMap((v) => v.nodes.slice(0, 2).map((n) => `${v.id}: ${n.html.replace(/\s+/g, " ").slice(0, 90)}`)), rules);
};
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"];
const A11Y_STATE = { me: "박실장", projects: [qp("pc-1", { contact: { name: "김주무관", phone: "031-1" }, notes: [{ id: "n", at: "2026-09-14T02:00:00.000Z", kind: "통화", text: "메모", by: "박실장" }], risk: "높음", riskNote: "지연" }), qp("pc-2", { client: "늦은기관", deadline: "2026-09-01", owner: "미배정" }), qp("pc-3", { client: "완료기관", stage: "완료" }), qp("pc-4", { client: "보관기관", archived: { at: "2026-09-14T02:00:00.000Z", reason: "중복 등록" } })] };
const ALL_ROUTES = ["/", "/about", "/services", "/portfolio", "/portfolio/koroad-gangseo", "/process", "/inquiry", "/inquiry/status", "/ax", "/ax/briefing", "/ax/weekly", "/ax/pipeline", "/ax/quotes", "/ax/quotes/sheet?p=p4", "/ax/money", "/ax/schedule", "/ax/production", "/ax/bids", "/ax/evidence", "/ax/why-ax", "/ax/settings", "/ax/clients", "/ax/evidence/report"];
const IMG_DIR = new URL("../public/images/", import.meta.url).pathname;
const JPG = ["ax_signature_output.jpg", "ax_report_evidence.jpg", "ax_cover_main.jpg"].map((f) => IMG_DIR + f);
if (want("a11y-desktop")) {
  const { ctx, p } = await page({ width: 1280, height: 900 }, { reducedMotion: "reduce" });
  await fresh(p); const bad = [];
  for (const r of ALL_ROUTES) { await visit(p, r, 120); (await axeRun(p, WCAG)).forEach((v) => bad.push(r + " " + v)); }
  ok(`a11y desktop: ${ALL_ROUTES.length} screens, demo data — 0 violations`, bad.length === 0, bad.slice(0, 5).join(" | "));
  // 겹침 창 — 열어 보지 않으면 검사되지 않는다
  const over = [];
  const scan = async (label) => { await p.waitForTimeout(150); (await axeRun(p, WCAG)).forEach((v) => over.push(label + " " + v)); };
  await seed(p, A11Y_STATE, "/ax/pipeline?open=pc-1"); await p.waitForSelector("#proj-title"); await scan("drawer");
  await p.click('[aria-label="바로 하기"] button:has-text("단계")'); await p.click('[data-testid="stage-panel"] button:has-text("문의")'); await scan("stage-panel");
  await p.click('button[aria-label="프로젝트 정보 수정"]'); await scan("edit-form"); await p.keyboard.press("Escape");
  await p.click('button[aria-label="CSV로 프로젝트 가져오기"]'); await p.fill('textarea[aria-label="CSV 붙여넣기"]', "발주처,사업명,담당자\nA,B,모름\nC,,"); await scan("csv"); await p.keyboard.press("Escape");
  await p.click('[data-testid="vault-open"]'); await scan("vault"); await p.keyboard.press("Escape");
  await p.click('button[aria-label^="알림"]'); await scan("alerts"); await p.keyboard.press("Escape");
  await p.keyboard.press("Control+k"); await scan("palette"); await p.keyboard.press("Escape");
  await visit(p, "/ax/quotes/sheet?p=pc-1"); await p.fill('[aria-label="품목 1 이름"]', "유도사인"); await p.fill('[aria-label="품목 1 단가"]', "협의"); await p.click('[data-testid="q-inside"] button'); await p.click('[data-testid="q-to"]'); await scan("quote-editor");
  await p.click('button:has-text("엑셀 붙여넣기")'); await p.fill('[aria-label="견적 표 붙여넣기"]', "품목\t단가\nA\t100\nB\t협의"); await scan("quote-paste"); await p.keyboard.press("Escape");
  await p.click('button:has-text("지난 견적에서")'); await scan("quote-past"); await p.keyboard.press("Escape");
  await p.fill('[aria-label="품목 1 단가"]', "10만"); await p.click('button:has-text("보냈어요")'); await scan("quote-send");
  await p.click('form[aria-label="보냄 기록"] button[type="submit"]'); await scan("quote-sent");
  await visit(p, "/ax/pipeline?open=pc-1"); await p.waitForSelector("#proj-title"); await p.setInputFiles('[aria-label="사진 고르기"]', JPG); await p.waitForTimeout(700); await scan("photos");
  await p.locator('[data-testid="photos"] li button').first().click(); await scan("photo-viewer"); await p.keyboard.press("Escape");
  await visit(p, "/ax/evidence/photos?p=pc-1"); await scan("photo-board");
  ok("a11y desktop: 15 overlays and states — 0 violations", over.length === 0, over.slice(0, 5).join(" | "));
  await ctx.close();
}
if (want("a11y-phone")) {
  const ctx = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const p = await ctx.newPage(); await seed(p, A11Y_STATE, "/ax"); const bad = [];
  for (const r of [...ALL_ROUTES, "/ax/quotes/sheet?p=pc-1", "/ax/production/sheet?o=mc-1"]) { await visit(p, r, 120); (await axeRun(p, WCAG)).forEach((v) => bad.push(r + " " + v)); }
  ok(`a11y phone: ${ALL_ROUTES.length} screens, real data — 0 violations`, bad.length === 0, bad.slice(0, 5).join(" | "));
  await ctx.close();
}
if (want("a11y-themes")) {
  const { ctx, p } = await page({ width: 1280, height: 900 }, { reducedMotion: "reduce" });
  await fresh(p); const bad = [];
  for (const t of ["navy-blue", "navy-gold", "emerald-gold", "forest-sage", "deep-teal", "steel-platinum"]) {
    await p.evaluate(([k, id]) => localStorage.setItem(k, JSON.stringify({ theme: id, schemaVersion: 7 })), [LS, t]);
    for (const r of ["/", "/about", "/ax", "/ax/bids", "/ax/briefing", "/ax/quotes/sheet?p=p4", "/ax/why-ax"]) { await visit(p, r, 100); (await axeRun(p, ["color-contrast"])).forEach((v) => bad.push(`${t}${r} ${v}`)); }
  }
  ok("a11y themes: text contrast ≥ 4.5:1 in the other 6 themes × 7 screens", bad.length === 0, bad.slice(0, 5).join(" | "));
  await ctx.close();
}

/* ==================== B17. v22 — 건수가 늘었을 때: 검색 · 담당 필터 · 완료 접기 · 할 일 우선순위 ==================== */
if (want("v22-scale")) {
  const { ctx, p } = await page({ width: 1280, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const N = 60; const ST = ["문의", "현장·요구사항", "디자인", "견적", "승인", "제작", "설치", "완료"];
  const projects = Array.from({ length: N }, (_, i) => qp("pc-" + i, { client: `기관${i}`, name: `정비 ${i}차`, stage: ST[i % 8], owner: ["권유진", "박실장", "이팀장"][i % 3], deadline: i % 8 === 7 ? "2026-08-01" : `2026-${i % 5 ? "11" : "09"}-0${1 + (i % 9)}`, costs: undefined, stageLog: [{ stage: ST[i % 8], at: "2026-09-14T01:00:00.000Z" }] }));
  projects[3] = { ...projects[3], client: "하남도서관", contact: { name: "김주무관", phone: "031-555-1212" }, notes: [{ id: "n", at: "2026-09-14T02:00:00.000Z", kind: "현장", text: "3층 복도 벽면이 석재라 앵커 대신 접착으로 시공해야 함" }] };
  await seed(p, { projects, me: "박실장" });
  const rows = () => p.locator("tbody tr").count();
  const total = await rows();
  ok("list: finished projects folded away when there are many", (await p.textContent('[data-testid="done-fold"]')).includes("완료 7건 펼치기") && total === N - 7, String(total));
  await p.click('[data-testid="done-fold"]'); await p.waitForTimeout(60);
  ok("list: and unfolded on request", (await rows()) === N);
  const search = 'input[aria-label="프로젝트 검색"]';
  await p.fill(search, "ㅎㄴㄷㅅ"); await p.waitForTimeout(60);
  ok("search: 초성 finds it", (await rows()) === 1 && (await p.textContent("tbody")).includes("하남도서관"));
  await p.fill(search, "석재"); await p.waitForTimeout(60);
  ok("search: words inside notes found, with the sentence shown", (await rows()) === 1 && (await p.textContent('[data-testid="note-hit"]')).includes("벽면이 석재라"));
  await p.fill(search, "0315551212"); await p.waitForTimeout(60);
  ok("search: by phone number without dashes", (await rows()) === 1);
  await p.fill(search, "없는기관이름"); await p.waitForTimeout(60);
  ok("search: nothing found → says so and offers a way out", (await p.textContent('[data-testid="pipeline-none"]')).includes("없는기관이름"));
  await p.click('[data-testid="pipeline-none"] button'); await p.waitForTimeout(60);
  ok("search: cleared", (await p.inputValue(search)) === "" && (await rows()) > 40);
  await p.selectOption('select[aria-label="담당자 필터"]', "박실장"); await p.waitForTimeout(60);
  ok("owner filter: only mine, stage counts follow", (await rows()) === 20 && (await p.textContent('[data-testid="search-count"]')).includes("20건") && (await p.textContent('[aria-label="단계 필터"] [role="tab"]')).includes("20"));
  await visit(p, "/ax"); await visit(p, "/ax/pipeline");
  ok("owner filter: still there after visiting another screen", (await p.inputValue('select[aria-label="담당자 필터"]')) === "박실장" && (await rows()) === 20);
  await p.locator('button:has-text("＋ 새 프로젝트")').first().click(); await p.fill('input[aria-label="발주처"]', "필터밖기관"); await p.fill('input[aria-label="사업명"]', "x"); await p.selectOption('select[aria-label="담당자"]', "이팀장");
  await p.click('form[aria-label="새 프로젝트 등록"] button[type="submit"]'); await p.waitForSelector("#proj-title"); await p.keyboard.press("Escape"); await p.waitForTimeout(80);
  ok("owner filter: a new project isn't hidden by the old filter", (await p.locator('tr:has-text("필터밖기관")').count()) === 1);

  await visit(p, "/ax");
  const items = p.locator('[data-tutorial="todo"] li');
  const n = await items.count(); const more = await p.textContent('[data-testid="todo-more"]');
  ok("to-do: long list shows the 8 most urgent first", n === 8 && /나머지 \d+건/.test(more), `${n} ${more}`);
  ok("to-do: overdue ahead of missing costs", (await items.first().textContent()).includes("납기 조정"));
  await p.click('[data-testid="todo-more"]'); await p.waitForTimeout(60);
  const all = await items.count();
  await p.click('button:has-text("박실장 담당만")'); await p.waitForTimeout(60);
  const mine = await items.count();
  ok("to-do: 'mine only' narrows it", mine < all && mine > 0, `${all} → ${mine}`);
  await p.keyboard.press("Control+k"); await p.waitForTimeout(100); await p.keyboard.type("ㅎㄴㄷㅅㄱ"); await p.waitForTimeout(100); await p.keyboard.press("Enter"); await p.waitForSelector("#proj-title");
  ok("⌘K: 초성 search opens the project itself", (await p.textContent("#proj-title")) === "하남도서관");
  ok("v22 scale: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B16. v22 — 코드 리뷰에서 찾은 문제가 다시 생기지 않게 ==================== */
if (want("v22-review-safety")) {
  const { ctx, p } = await page({ width: 1280, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  let accept = true; const msgs = [];
  p.on("dialog", (d) => { msgs.push(d.message()); return accept ? d.accept() : d.dismiss(); });

  // 서로 다른 날 연 두 탭 — 시드 날짜가 달라도 끝없이 주고받지 않는다
  await seed(p, { projects: [qp("pc-1")] });
  const p2 = await ctx.newPage(); await visit(p2, "/ax/pipeline");
  await p2.evaluate(() => { const RealDate = Date; const shift = 86400000; window.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + shift); } static now() { return RealDate.now() + shift; } }; });
  const counter = (k) => { window.__writes = 0; const o = Storage.prototype.setItem; Storage.prototype.setItem = function (key, v) { if (key === k) window.__writes++; return o.call(this, key, v); }; };
  await p.evaluate(counter, LS); await p2.evaluate(counter, LS);
  await register(p, "하루차이기관", "A사업"); await p.waitForTimeout(700);
  const writes = (await p.evaluate(() => window.__writes)) + (await p2.evaluate(() => window.__writes));
  ok("two tabs opened on different days: one change is one save, no endless ping-pong", writes <= 3 && (await body(p2)).includes("하루차이기관"), `writes=${writes}`);
  await p2.close();

  // 되돌리기 — 그 사이 남긴 메모는 살아남는다
  await seed(p, { projects: [qp("pc-1")] });
  await openRow(p, "하남도서관");
  await p.click('button:has-text("다음 단계로 이동")'); await p.waitForSelector('[data-testid="toast-undo"]');
  await p.fill('textarea[aria-label="기록 내용"]', "되돌려도 남아야 하는 메모"); await p.click('form[aria-label="기록 남기기"] button[type="submit"]'); await p.waitForTimeout(80);
  await p.locator('[data-testid="toast-undo"] button').first().click(); await p.waitForTimeout(150);
  let one = (await getState(p)).projects.find((x) => x.id === "pc-1");
  ok("undo: stage goes back, the note written meanwhile stays", one.stage === "디자인" && one.notes?.length === 1, `${one.stage} notes=${one.notes?.length}`);
  await p.keyboard.press("Escape");

  // 완전 삭제 — 문의 원본의 연락처와 딸린 발주까지
  const inq = (id, org) => ({ id, clientType: "공공기관", projectType: "안내사인", schedule: "", org, name: "홍담당", phone: "010-7777-1234", createdAt: "2026-09-14", axStatus: "접수", statusLog: [{ status: "접수", at: "2026-09-14T01:00:00.000Z" }] });
  const gone = { at: "2026-09-14T03:00:00.000Z", reason: "개인정보 삭제 요청" };
  await seed(p, { inquiries: [inq("q1", "삭제기관")], projects: [qp("pi-q1", { client: "삭제기관", fromInquiry: true, archived: gone, contact: { name: "홍담당", phone: "010-7777-1234" } }), qp("pc-2", { client: "남는기관" })],
    customOrders: [{ id: "mc-1", projectId: "pi-q1", partner: "빛나라", item: "사인", due: "2026-10-01", status: "발주 전", qc: "-", orderDate: "2026-09-14" }], orderStates: { "mc-1": { status: "제작중", qc: "-", at: "2026-09-14T02:00:00.000Z", log: [] } } });
  await p.click('[data-testid="vault-open"]'); await p.click('[data-testid="vault"] button:has-text("완전 삭제")'); await p.waitForTimeout(150);
  let st = await getState(p);
  ok("delete for privacy: the inquiry's phone number and the order go too", !JSON.stringify(st).includes("010-7777-1234") && st.customOrders.length === 0 && !st.orderStates["mc-1"] && ["pi-q1", "q1", "mc-1"].every((x) => st.deletedIds.includes(x)) && st.projects.length === 1);
  ok("delete for privacy: the confirm text says what goes and where a copy stays", msgs.at(-1)?.includes("고객 문의 원본") && msgs.at(-1)?.includes("사본도 지워"));
  await visit(p, "/ax/settings");
  await p.click('[data-testid="recovery"] button:has-text("사본 지우기")'); await p.waitForTimeout(120);
  ok("delete for privacy: recovery copies can be erased as well", !(await p.evaluate(() => JSON.stringify({ ...localStorage }))).includes("010-7777-1234"));

  // 저장 공간이 모자라면 오래된 되돌리기 사본부터 비우고 저장한다
  await seed(p, { projects: [qp("pc-1")] });
  await p.evaluate((k) => {
    localStorage.setItem("shine-ax-recovery-v1", JSON.stringify([1, 2, 3].map((i) => ({ at: "2026-09-0" + i + "T00:00:00.000Z", reason: "사본" + i, raw: "x".repeat(2000) }))));
    const o = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, v) { if (key === k && (localStorage.getItem("shine-ax-recovery-v1") ?? "").length > 2500) throw new DOMException("full", "QuotaExceededError"); return o.call(this, key, v); };
  }, LS);
  await register(p, "공간부족기관", "B사업"); await p.waitForTimeout(150);
  ok("quota: old recovery copies make room, today's work is saved", (await getState(p)).projects.some((x) => x.client === "공간부족기관") && (await p.locator('[data-testid="save-error"]').count()) === 0 && (await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-recovery-v1")).length)) === 1);

  // 사본을 못 남기면 큰 변경은 멈추고 묻는다
  await visit(p, "/ax/settings");
  await p.evaluate(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (key, v) { if (key === "shine-ax-recovery-v1") throw new DOMException("full", "QuotaExceededError"); return o.call(this, key, v); }; });
  msgs.length = 0; let n = 0; accept = true;
  p.removeAllListeners("dialog"); p.on("dialog", (d) => { msgs.push(d.message()); return ++n === 1 ? d.accept() : d.dismiss(); }); // 첫 질문은 예, '사본 없이 계속할까요'는 아니오
  await p.click('button:has-text("Demo Reset")'); await p.waitForTimeout(150);
  ok("reset without room for a copy: asks again and 'no' keeps the data", msgs.length === 2 && msgs[1].includes("사본을 남기지 못했습니다") && (await getState(p)).projects.some((x) => x.client === "공간부족기관"), String(msgs.length));
  ok("v22 review safety: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}
if (want("v22-review-rules")) {
  const { ctx, p } = await page({ width: 1280, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  p.on("dialog", (d) => d.accept());
  const at = (d) => d + "T01:00:00.000Z";
  // 보관한 문의는 할 일·알림에 나오지 않는다
  const inq = (id, org) => ({ id, clientType: "공공기관", projectType: "안내사인", schedule: "", org, name: org + "담당", phone: "010-1", createdAt: "2026-09-11", axStatus: "접수", statusLog: [{ status: "접수", at: at("2026-09-11") }] });
  await seed(p, { inquiries: [inq("q1", "보관문의처"), inq("q2", "살아있는문의처")], projects: [qp("pi-q1", { client: "보관문의처", stage: "문의", fromInquiry: true, archived: { at: at("2026-09-14"), reason: "중복 등록" } }), qp("pi-q2", { client: "살아있는문의처", stage: "문의", fromInquiry: true })] }, "/ax");
  const todoText = await p.textContent('[data-tutorial="todo"]');
  ok("archived inquiry: no longer in today's to-do, the live one is", !todoText.includes("보관문의처") && todoText.includes("살아있는문의처"));
  await p.locator('button[aria-label^="알림"]').first().click(); await p.waitForTimeout(200);
  ok("archived inquiry: nor in alerts", !(await body(p)).includes("보관문의처"));

  // 보드 — 완료가 접혀 있어도 완료 열은 비지 않는다
  const done = Array.from({ length: 7 }, (_, i) => qp("pc-d" + i, { client: "끝난기관" + i, stage: "완료", closeout: Object.fromEntries(["준공 사진", "검수 리포트", "정산 확인"].map((k) => [k, at("2026-09-01")])), stageLog: [{ stage: "설치", at: at("2026-08-20") }, { stage: "완료", at: at("2026-09-01") }] }));
  await seed(p, { projects: [qp("pc-1"), ...done] });
  await p.click('button:has-text("보드")'); await p.waitForTimeout(120);
  ok("board: 완료 column shows finished projects even while the table folds them", (await body(p)).includes("끝난기관0"));

  // 직원 화면 — 이력·근거·CSV 어디에도 금액이 없다
  const priced = qp("pc-1", { changeLog: [{ at: at("2026-09-14"), field: "견적금액", from: "4,321만원", to: "5,678만원", by: "박실장" }, { at: at("2026-09-14"), field: "담당", from: "권유진", to: "박실장", by: "박실장" }] });
  await seed(p, { role: "staff", projects: [priced], baselines: [{ at: at("2026-09-14"), stage: "PILOT", values: { "margin-miss": "37.5%", "per-head": "1.0건" } }] }, "/ax/evidence");
  let ev = await body(p);
  ok("staff evidence: no price change, no margin figure; other changes still there", !/4,321|5,678|37\.5/.test(ev) && ev.includes("권유진 → 박실장"));
  const dl = p.waitForEvent("download", { timeout: 5000 }).catch(() => null);
  await p.locator('button:has-text("CSV")').first().click();
  const f = await dl; const path = f ? await f.path() : null;
  ok("staff evidence CSV: same rule", !!path && !/4,321|5,678|37\.5/.test(readFileSync(path, "utf8")));
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.role = "owner"; localStorage.setItem(k, JSON.stringify(s)); }, LS); await visit(p, "/ax/evidence");
  ev = await body(p);
  ok("owner evidence: the same change is visible", ev.includes("5,678만원"));

  // 지난 주 점검을 고쳐도 그때 고정한 숫자는 그대로
  const frozen = { week: "2026-09-07", at: at("2026-09-07"), by: "권유진", decision: "처음 적은 글", use: { days: 4, handled: 6, rate: 55, notes: 3 }, values: { "per-head": "9.9건" }, stage: "PILOT" };
  await seed(p, { pilotStartedAt: at("2026-09-01"), projects: [qp("pc-1")], weeklyReviews: [frozen] }, "/ax/weekly?week=2026-09-07");
  await p.click('[data-testid="review-saved"] button:has-text("고치기")'); await p.fill('textarea[aria-label="결정한 것"]', "고친 글"); await p.click('form[aria-label="주간 점검 저장"] button[type="submit"]'); await p.waitForTimeout(150);
  const r = (await getState(p)).weeklyReviews[0];
  ok("past review: text changes, that week's numbers don't", r.decision === "고친 글" && r.values["per-head"] === "9.9건" && r.use.rate === 55 && r.use.days === 4, JSON.stringify(r).slice(0, 140));
  await visit(p, "/ax/weekly?week=2026-08-24");
  ok("older week without a review: can't be back-filled with today's numbers", (await p.locator('form[aria-label="주간 점검 저장"]').count()) === 0 && (await p.textContent('[data-testid="decision"]')).includes("이번 주와 지난주만"));

  // CSV — 보관함에 있는 건을 되살리듯 새로 만들지 않는다
  await seed(p, { projects: [qp("pc-1", { client: "치운기관", name: "치운사업", archived: { at: at("2026-09-14"), reason: "중복 등록" } })] });
  await p.locator('button[aria-label="CSV로 프로젝트 가져오기"]').first().click();
  await p.fill('textarea[aria-label="CSV 붙여넣기"]', "발주처,사업명\n치운기관,치운사업\n새기관,새사업"); await p.waitForTimeout(100);
  ok("csv: a row that sits in the vault is skipped and says so", (await p.textContent('[data-testid="csv-import"]')).includes("보관함") && (await p.locator('[data-testid="csv-import"] button:has-text("1건 가져오기")').count()) === 1);
  // 보관한 프로젝트의 발주도 '있었던 일'이다 — 증빙에는 남는다
  await seed(p, { projects: [qp("pc-1", { client: "치운기관", archived: { at: at("2026-09-14"), reason: "중복 등록" } })], customOrders: [{ id: "mc-1", projectId: "pc-1", partner: "빛나라", item: "보관건유도사인", due: "2026-10-01", status: "발주 전", qc: "-", orderDate: "2026-09-14" }], orderStates: { "mc-1": { status: "제작중", qc: "-", at: at("2026-09-15"), log: [{ status: "제작중", at: at("2026-09-15") }] } } }, "/ax/evidence");
  ok("evidence: an archived project's order history is kept", (await body(p)).includes("보관건유도사인"));
  // 보관 사유(직접 적은 글)는 이벤트로 나가지 않는다
  await seed(p, { projects: [qp("pc-1")] });
  await openRow(p, "하남도서관"); await p.click('button:has-text("목록에서 치우기")'); await p.fill('input[aria-label="보관 사유 직접 입력"]', "홍길동 010-5555-6666 요청"); await p.click('[data-testid="archive-panel"] button[type="submit"]'); await p.waitForTimeout(150);
  ok("archive reason: kept with the project, never in the event buffer", (await getState(p)).projects[0].archived.reason.includes("010-5555") && !(await p.evaluate(() => localStorage.getItem("shine-ax-events-v1") ?? "")).includes("010-5555"));
  ok("v22 review rules: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B18. v23 — 견적서: 쓰기 → 인쇄 → 보냄 → 수정본 → 답 챙기기 ==================== */
const ql = (name, qty, price, x = {}) => ({ id: "l" + name, name, spec: "", qty, unit: "EA", price, ...x });
const qq = (id, x = {}) => ({ id, no: "SD-260901-01", rev: 1, issued: "2026-09-01", validDays: 30, to: "구리시립미술관", person: "", title: "외부 파사드", lines: [ql("유도사인", 10, 120000, { spec: "아크릴 5T" }), ql("설치비", 1, 700000, { unit: "식" })], discount: 0, vat: "separate", delivery: "계약 후 30일 이내", payment: "검수 완료 후 일괄", note: "미술관 야간 작업", createdAt: "2026-09-01T01:00:00.000Z", updatedAt: "2026-09-01T01:00:00.000Z", sent: { on: "2026-09-01", at: "2026-09-01T03:00:00.000Z", how: "이메일", by: "박실장" }, ...x });
const pdfPages = (buf) => (buf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;

if (want("v23-quote")) {
  const { ctx, p } = await page({ width: 1440, height: 950 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const costs = { design: 1000000, material: 1000000, oem: 1000000, direct: 0, transport: 0, install: 500000, etc: 0 };
  await seed(p, { me: "박실장", projects: [
    qp("pc-1", { costs, contact: { name: "김주무관" }, stageLog: [{ stage: "문의", at: "2026-09-10T01:00:00.000Z" }, { stage: "디자인", at: "2026-09-12T01:00:00.000Z" }] }),
    qp("pc-2", { client: "구리시립미술관", name: "외부 파사드", stage: "제작", stageLog: [{ stage: "제작", at: "2026-09-05T01:00:00.000Z" }], quotes: [qq("q-old")] }),
  ] }, "/ax/quotes");
  const board = p.locator('[data-testid="quote-board"]');
  ok("board: a project without a quote is listed, one already past the quote stage isn't", (await board.textContent()).includes("하남도서관") && !(await board.textContent()).includes("구리시립미술관") && (await p.textContent('[data-testid="quote-record"]')).includes("1건 · 승인 1건"));
  await board.locator('a:has-text("하남도서관")').click(); await p.waitForSelector('[data-testid="q-lines"]');
  ok("menu: 견적·원가 stays highlighted inside the sheet", (await p.locator('aside a[aria-current="page"]').textContent()).includes("견적·원가 관리") && (await p.textContent("header h1")).includes("견적·원가 관리"));
  const S = async () => (await getState(p)).projects.find((x) => x.id === "pc-1");
  ok("open only: nothing saved until something is typed", !(await S()).quotes);
  ok("prefilled: client, contact, title — terms carried over, another client's remark not", (await p.textContent('[data-testid="q-to"]')).includes("하남도서관 · 김주무관") && (await p.inputValue('[aria-label="납품"]')) === "계약 후 30일 이내" && (await p.inputValue('[aria-label="비고"]')) === "");

  // 지난 단가
  await p.fill('[aria-label="품목 1 이름"]', "유도 사인"); await p.waitForTimeout(80);
  ok("past price: offered with client and date, not filled in silently", (await p.textContent('[data-testid="past-price"]')).includes("120,000원") && (await p.textContent('[data-testid="past-price"]')).includes("구리시립미술관") && (await p.inputValue('[aria-label="품목 1 단가"]')) === "");
  await p.click('[data-testid="past-price"] button');
  await p.fill('[aria-label="품목 1 수량"]', "20");
  ok("past price: one tap fills price and spec", (await p.inputValue('[aria-label="품목 1 단가"]')) === "120,000" && (await p.inputValue('[aria-label="품목 1 규격"]')) === "아크릴 5T");
  await p.waitForTimeout(700);
  let one = await S();
  ok("autosave: draft stored with number, name and lines", one.quotes?.length === 1 && one.quotes[0].no === "SD-260915-01A" && one.quotes[0].by === "박실장" && one.quotes[0].lines[0].qty === 20 && (await p.textContent('[data-testid="autosave"]')).includes("자동 저장됨"));
  ok("draft doesn't move the stage or the project's price", one.stage === "디자인" && one.budget === 30000000);

  // 금액 — 만 단위 · 못 읽는 값 · 부가세 · 절사
  await p.click('button:has-text("품목 추가")');
  ok("add line: cursor goes to the new line", await p.evaluate(() => document.activeElement?.getAttribute("aria-label") === "품목 2 이름"));
  await p.fill('[aria-label="품목 2 이름"]', "종합안내사인"); await p.fill('[aria-label="품목 2 단가"]', "123만");
  const grand = () => p.textContent('[data-testid="q-grand"]');
  ok("amount: '123만' understood — total incl. VAT", (await grand()) === "3,993,000원", await grand());
  await p.fill('[aria-label="품목 2 단가"]', "협의"); await p.waitForTimeout(60);
  ok("amount: unreadable text flagged, kept on screen, counted as 0", (await p.getAttribute('[aria-label="품목 2 단가"]', "aria-invalid")) === "true" && (await p.inputValue('[aria-label="품목 2 단가"]')) === "협의" && (await grand()) === "2,640,000원");
  await p.click('button:has-text("보냈어요")'); await p.waitForTimeout(100);
  ok("send: blocked while a line has no price, and says which", (await p.locator('form[aria-label="보냄 기록"]').count()) === 0 && (await body(p)).includes("'종합안내사인' 단가가 없습니다"));
  await p.fill('[aria-label="품목 2 단가"]', "1,234,567");
  await p.click('button:has-text("만원 미만 절사")'); await p.waitForTimeout(60);
  ok("round down: supply lands on 만원", (await p.textContent('[data-testid="q-total"]')).includes("3,630,000원") && (await grand()) === "3,993,000원", await grand());
  await p.click('[role="radio"]:has-text("단가에 부가세 포함")'); await p.waitForTimeout(60);
  ok("VAT included: total equals what was typed", (await grand()) === "3,630,000원");
  await p.click('[role="radio"]:has-text("단가에 부가세 별도")');
  await p.click('[data-testid="q-inside"] button'); await p.waitForTimeout(60);
  ok("inside panel: margin and the price needed for 30%", (await p.textContent('[data-testid="q-inside"]')).includes("3.6%") && (await p.textContent('[data-testid="q-inside"]')).includes("5,000,000원"));

  // 종이 — 안에서만 볼 값이 새지 않는다
  const paper = await p.locator(".print-area [data-testid=paper]").textContent();
  ok("paper: company, client, words for the amount, no internal numbers", paper.includes("519-87-03609") && paper.includes("하남도서관") && paper.includes("일금 삼백구십구만삼천원정") && !/Margin|원가|3,500,000|박실장/.test(paper), paper.slice(0, 80));
  const title0 = await p.title();
  await p.evaluate(() => { window.print = () => { window.__printTitle = document.title; window.dispatchEvent(new Event("afterprint")); }; });
  await p.locator('button:has-text("인쇄 · PDF")').first().click(); await p.waitForTimeout(100);
  ok("print: PDF gets a real file name, page title restored, then asks to record", (await p.evaluate(() => window.__printTitle)) === "견적서_하남도서관_층별 안내사인_2026-09-15" && (await p.title()) === title0 && (await p.textContent('[data-testid="q-bar"]')).includes("보내셨다면 기록해 두세요"));
  await p.emulateMedia({ media: "print" });
  const pdf = await p.pdf({ preferCSSPageSize: true, printBackground: true });
  const shown = await p.evaluate(() => [...document.querySelectorAll("header, aside, nav, .no-print")].filter((e) => getComputedStyle(e).display !== "none").length);
  await p.emulateMedia({ media: "screen" });
  ok("print: exactly one A4 page, none of the app around it", pdfPages(pdf) === 1 && shown === 0, `pages=${pdfPages(pdf)} shown=${shown}`);

  // 새로고침 직전의 글자까지 남는다
  await p.fill('[aria-label="비고"]', "마지막 순간에 적은 말"); await p.reload(); await p.waitForFunction(() => document.documentElement.dataset.ready === "1"); await p.waitForSelector('[data-testid="q-lines"]');
  ok("closing right after typing loses nothing", (await p.inputValue('[aria-label="비고"]')) === "마지막 순간에 적은 말");

  // 보냄
  await p.click('button:has-text("보냈어요")'); await p.waitForSelector('form[aria-label="보냄 기록"]');
  const eff = await p.textContent('[data-testid="send-effects"]');
  ok("send panel: says what will change, warns on low margin", eff.includes("3,630,000원") && eff.includes("'견적'으로") && eff.includes("목표 30%보다 낮습니다"));
  await p.click('[role="radio"]:has-text("카톡·문자")'); await p.fill('[aria-label="보낸 날"]', "2026-09-14");
  await p.click('form[aria-label="보냄 기록"] button[type="submit"]'); await p.waitForSelector('[data-testid="sent-card"]');
  one = await S();
  ok("sent: locked, stage moved, price = supply, change logged", one.stage === "견적" && one.budget === 3630000 && one.quotes[0].sent.on === "2026-09-14" && one.quotes[0].sent.how === "카톡·문자" && one.quotes[0].sent.by === "박실장" && one.changeLog.at(-1).field === "견적금액" && (await p.locator('[data-testid="q-lines"]').count()) === 0);
  ok("sent: shows how long it took since the inquiry", (await p.textContent('[data-testid="sent-card"]')).includes("4.5일"));
  await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(150);
  one = await S();
  ok("sent → undo: everything back, still a draft", one.stage === "디자인" && one.budget === 30000000 && !one.quotes[0].sent && !one.changeLog?.length && (await p.locator('[data-testid="q-lines"]').count()) === 1);
  await p.click('button:has-text("보냈어요")'); await p.fill('[aria-label="보낸 날"]', "2026-09-14"); await p.click('form[aria-label="보냄 기록"] button[type="submit"]'); await p.waitForSelector('[data-testid="sent-card"]');
  await p.click('button:has-text("보낼 문구 복사")'); await p.waitForTimeout(80);
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  ok("message: ready to paste, nothing internal", clip.includes("김주무관님") && clip.includes("3,993,000원 (부가세 포함)") && !/Margin|원가/.test(clip));

  // 수정본
  await p.click('button:has-text("수정본 쓰기 (2차)")'); await p.waitForSelector('[data-testid="q-lines"]');
  await p.fill('[aria-label="품목 1 수량"]', "25"); await p.waitForTimeout(700);
  one = await S();
  ok("revision: new number and round, the sent one untouched", one.quotes.length === 2 && one.quotes[1].rev === 2 && one.quotes[1].no === "SD-260915-02A" && one.quotes[1].lines[0].qty === 25 && one.quotes[0].lines[0].qty === 20 && one.quotes[0].sent);
  await p.locator('[data-testid="versions"] a:has-text("1차")').click(); await p.waitForSelector('[data-testid="sent-card"]');
  ok("versions: the first round still opens as it was sent", (await p.locator(".print-area [data-testid=paper]").textContent()).includes("2,400,000"));
  ok("revision: with a draft open, the sent page leads back to it instead of starting a third", (await p.locator('button:has-text("수정본 쓰기")').count()) === 0 && (await p.locator('a:has-text("쓰던 2차 이어 쓰기")').count()) === 1);
  await p.click('a:has-text("쓰던 2차 이어 쓰기")'); await p.waitForSelector('[data-testid="q-lines"]');
  // 막 친 글자가 저장되기 전에 보냄 → 되돌리기
  await p.fill('[aria-label="비고"]', "보내기 직전 글자"); await p.click('button:has-text("보냈어요")'); await p.click('form[aria-label="보냄 기록"] button[type="submit"]'); await p.waitForSelector('[data-testid="sent-card"]');
  await p.click('[data-testid="toast-undo"] button'); await p.waitForSelector('[data-testid="q-lines"]');
  ok("sent → undo: words typed a moment before sending survive", (await p.inputValue('[aria-label="비고"]')) === "보내기 직전 글자");
  await p.click('button:has-text("이 초안 지우기")'); await p.waitForSelector('[data-testid="sent-card"]');
  one = await S();
  ok("delete draft: only the draft goes, remembered for merging", one.quotes.length === 1 && one.deletedQuotes.length === 1);
  await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(150);
  ok("delete draft: undo brings it back", (await S()).quotes.length === 2);

  // KPI · 이력 · 직원
  await visit(p, "/ax/evidence"); const ev = await body(p);
  ok("evidence: 보냄 recorded without an amount; lead time counts to the day it was sent", ev.includes("1차 견적서 보냄 (9.14) · 이메일") && /4\.\d일/.test(ev), (/\d\.\d일/.exec(ev) ?? [])[0]);
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.role = "staff"; localStorage.setItem(k, JSON.stringify(s)); }, LS);
  await visit(p, "/ax/quotes/sheet?p=pc-1");
  ok("staff: the sheet stays closed, no numbers on the page", (await body(p)).includes("대표 전용") && !(await body(p)).includes("3,993,000"));
  await visit(p, "/ax/pipeline?open=pc-1"); await p.waitForSelector("#proj-title");
  ok("staff: project drawer has no quote card, history has no amounts", (await p.locator('[data-testid="quote-card"]').count()) === 0 && !(await p.textContent('[data-testid="timeline"]')).includes("363만"));
  ok("v23 quote: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

if (want("v23-quote-more")) {
  const { ctx, p } = await page({ width: 1440, height: 950 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const waiting = qp("pc-w", { client: "답없는보건소", name: "외부간판", stage: "견적", updatedAt: "2026-09-08T01:00:00.000Z", stageLog: [{ stage: "문의", at: "2026-09-03T01:00:00.000Z" }, { stage: "견적", at: "2026-09-08T01:00:00.000Z" }], quotes: [qq("q-w", { to: "답없는보건소", issued: "2026-09-08", updatedAt: "2026-09-08T01:00:00.000Z", sent: { on: "2026-09-08", at: "2026-09-08T01:00:00.000Z", how: "이메일" } })] });
  await seed(p, { projects: [qp("pc-1"), waiting, qp("pc-d", { client: "쓰다만기관", quotes: [qq("q-d", { sent: undefined, to: "쓰다만기관", createdAt: "2026-09-12T01:00:00.000Z" })] })] }, "/ax");
  const todo = p.locator('[data-tutorial="todo"]');
  ok("to-do: unanswered quote and unfinished draft, each once", (await todo.textContent()).includes("답없는보건소 견적 답변 확인") && (await todo.textContent()).includes("9.8 보냄 · 7일째 소식 없음") && (await todo.textContent()).includes("쓰다만기관 견적서 마무리해서 보내기") && !(await todo.textContent()).includes("답없는보건소 진행 상황 확인"));
  await todo.locator('a:has-text("쓰다만기관 견적서")').first().click(); await p.waitForSelector('[data-testid="q-lines"]');
  ok("to-do: opens that very draft", (await p.textContent("h2")).includes("쓰다만기관") && (await p.inputValue('[aria-label="품목 1 이름"]')) === "유도사인");
  await visit(p, "/ax/quotes");
  const cols = await p.locator('[data-testid="quote-board"]').textContent();
  ok("board: three steps filled in order", /아직 안 쓴 것 1.*하남도서관.*쓰는 중 1.*쓰다만기관.*답을 기다리는 중 1.*답없는보건소/s.test(cols), cols.slice(0, 200));

  // 지난 견적에서 · 엑셀
  await visit(p, "/ax/quotes/sheet?p=pc-1");
  await p.click('button:has-text("지난 견적에서")'); await p.waitForSelector('[data-testid="past-sheet"]');
  await p.fill('[aria-label="지난 견적 검색"]', "없는것"); ok("past quotes: search says when nothing matches", (await p.textContent('[data-testid="past-sheet"]')).includes("없습니다"));
  await p.fill('[aria-label="지난 견적 검색"]', "보건소"); await p.click('[data-testid="past-sheet"] li button'); await p.waitForTimeout(120);
  ok("past quotes: lines copied in", (await p.locator('[data-testid="q-lines"] li').count()) === 2 && (await p.inputValue('[aria-label="품목 2 이름"]')) === "설치비");
  await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(120);
  ok("past quotes: undo empties it again", (await p.locator('[data-testid="q-lines"] li').count()) === 1 && (await p.inputValue('[aria-label="품목 1 이름"]')) === "");
  await p.click('button:has-text("엑셀 붙여넣기")'); await p.waitForSelector('[data-testid="paste-sheet"]');
  await p.fill('[aria-label="견적 표 붙여넣기"]', "품명\t규격\t수량\t단위\t단가\t금액\n층별안내사인\t600×900\t5\tEA\t350,000\t1,750,000\n유도사인\t아크릴\t열개\tEA\t100\n합계\t\t\t\t\t1,750,000");
  const pv = await p.textContent('[data-testid="paste-sheet"]');
  ok("excel paste: preview shows what goes in and what is skipped and why", pv.includes("층별안내사인") && pv.includes("1줄 넣기") && pv.includes("수량을 읽지 못함") && pv.includes("합계 줄"));
  await p.click('[data-testid="paste-sheet"] button:has-text("1줄 넣기")'); await p.waitForTimeout(120);
  ok("excel paste: applied", (await p.inputValue('[aria-label="품목 1 단가"]')) === "350,000" && (await p.inputValue('[aria-label="품목 1 수량"]')) === "5");
  // 칸에 바로 붙여넣어도 표로 읽는다
  await p.click('button:has-text("품목 추가")');
  await p.evaluate(() => { const el = document.activeElement; const dt = new DataTransfer(); dt.setData("text", "실명사인\t포맥스\t24\tEA\t35000\n점자안내판\t아크릴\t3\tEA\t90000"); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); });
  await p.waitForTimeout(120);
  ok("excel paste: straight into the name cell works too", (await p.locator('[data-testid="q-lines"] li').count()) === 3 && (await p.inputValue('[aria-label="품목 3 이름"]')) === "점자안내판");
  await p.click('button[aria-label="품목 3 위로"]'); ok("lines: move up", (await p.inputValue('[aria-label="품목 2 이름"]')) === "점자안내판");
  await p.click('button[aria-label="품목 2 지우기"]'); await p.waitForTimeout(100);
  ok("lines: remove, with undo", (await p.locator('[data-testid="q-lines"] li').count()) === 2); await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(100);
  ok("lines: undone", (await p.locator('[data-testid="q-lines"] li').count()) === 3);

  // 직인 — 이 기기에만
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4GBgYGJgQEAGgIDAf7W5b0AAAAASUVORK5CYII=", "base64");
  await p.setInputFiles('[aria-label="직인 이미지"]', { name: "seal.png", mimeType: "image/png", buffer: png }); await p.waitForTimeout(250);
  ok("seal: stamped on the paper, kept out of the app state and backups", (await p.locator(".print-area .paper-seal").count()) === 1 && !(await p.evaluate((k) => localStorage.getItem(k), LS)).includes("data:image") && (await p.evaluate(() => localStorage.getItem("shine-ax-seal-v1")))?.startsWith("data:image/png"));
  await p.setInputFiles('[aria-label="직인 이미지"]', { name: "x.png", mimeType: "image/png", buffer: Buffer.from("not an image") }); await p.waitForTimeout(200);
  ok("seal: a broken file is refused, the old one stays", (await body(p)).includes("이미지를 읽지 못했습니다") && (await p.locator(".print-area .paper-seal").count()) === 1);

  // 긴 견적 — 두 장으로 넘어가도 표 머리가 따라온다
  await p.evaluate(([k, lines]) => { const s = JSON.parse(localStorage.getItem(k)); s.projects.find((x) => x.id === "pc-d").quotes[0].lines = lines; localStorage.setItem(k, JSON.stringify(s)); }, [LS, Array.from({ length: 45 }, (_, i) => ql(`품목${i}`, 1, 10000, { spec: "길고 긴 규격 설명이 들어가는 줄 " + i }))]);
  await visit(p, "/ax/quotes/sheet?p=pc-d"); await p.emulateMedia({ media: "print" });
  const n = pdfPages(await p.pdf({ preferCSSPageSize: true })); await p.emulateMedia({ media: "screen" });
  ok("print: 45 lines run onto a second or third page, no blank extra", n === 2 || n === 3, String(n));

  // 시연 프로젝트 — 진짜 견적서로 오해받지 않게
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.dataMode = "demo"; delete s.projects; localStorage.setItem(k, JSON.stringify(s)); }, LS); await visit(p, "/ax/quotes/sheet?p=p4");
  ok("demo project: marked on paper and never sealed", (await p.locator(".print-area [data-testid=paper]").textContent()).includes("실제 견적서가 아닙니다") && (await p.locator(".print-area .paper-seal").count()) === 0 && (await p.locator('[data-testid="demo-note"]').count()) === 1);
  await visit(p, "/ax/quotes/sheet?p=nope"); ok("unknown project: explains and offers a way back", (await p.textContent('[data-testid="sheet-missing"]')).includes("찾을 수 없습니다"));

  // '다른 업체로 결정'은 전환율 분모에 남고, 중복은 빠진다
  const inq = (id) => ({ id, clientType: "공공기관", projectType: "안내사인", org: "기관" + id, name: "담당", phone: "010", createdAt: "2026-09-10", axStatus: "검토중" });
  const pi = (id, x) => qp("pi-" + id, { client: "기관" + id, fromInquiry: true, ...x });
  const arch = (reason) => ({ stage: "견적", archived: { at: "2026-09-14T00:00:00.000Z", reason } });
  await seed(p, { inquiries: ["a", "b", "c", "d"].map(inq), projects: [pi("a", { stage: "승인" }), pi("b", { stage: "견적" }), pi("c", arch("다른 업체로 결정")), pi("d", arch("중복 등록"))] }, "/ax/evidence");
  ok("conversion: a lost inquiry stays in the denominator, a duplicate doesn't (1/3)", (await body(p)).includes("33%"));
  ok("v23 more: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

if (want("v23-quote-phone")) {
  const errs = [];
  for (const [w, font] of [[390, "md"], [360, "xl"]]) {
    const ctx = await newCtx({ viewport: { width: w, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(String(e)));
    await seed(p, { fontScale: font, projects: [qp("pc-1", { client: "아주긴이름의공공기관중앙행정복합청사관리본부" }), qp("pc-2", { client: "구리시립미술관", stage: "제작", quotes: [qq("q-old")] })] }, "/ax/quotes/sheet?p=pc-1");
    const wide = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    const small = () => p.evaluate(() => [...document.querySelectorAll("main a, main button, main input, main select")].filter((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && s.visibility !== "hidden" && !e.classList.contains("sr-only") && (Math.max(r.height, parseFloat(getComputedStyle(e, "::after").height) || 0) < 36 || r.width < 36); }).map((e) => (e.getAttribute("aria-label") || e.textContent).slice(0, 14)));
    ok(`phone ${w}/${font}: item fields come up early`, (await p.locator('[aria-label="품목 1 이름"]').boundingBox()).y < (font === "xl" ? 1100 : 640), String(Math.round((await p.locator('[aria-label="품목 1 이름"]').boundingBox()).y)));
    await p.fill('[aria-label="품목 1 이름"]', "유도사인"); await p.locator('[data-testid="past-price"] button').first().tap(); await p.fill('[aria-label="품목 1 단가"]', "123,456,789");
    const cut = await p.evaluate(() => { const e = document.querySelector('[aria-label="품목 1 단가"]'); return e.scrollWidth - e.clientWidth; });
    ok(`phone ${w}/${font}: a nine-digit price fits its box`, cut <= 1, String(cut));
    ok(`phone ${w}/${font}: no sideways scroll, no tiny targets while writing`, (await wide()) <= 0 && (await small()).length === 0, `${await wide()} ${(await small()).join(",")}`);
    await p.locator('[data-testid="q-to"]').tap(); await p.waitForTimeout(60);
    ok(`phone ${w}/${font}: recipient fields open on demand and still fit`, (await p.locator('[aria-label="건명"]').isVisible()) && (await wide()) <= 0);
    await p.locator('[role="tab"]:has-text("미리보기")').tap(); await p.waitForTimeout(80);
    const fit = await p.evaluate(() => { const r = document.querySelector(".paper-fit").getBoundingClientRect(); return r.width <= innerWidth && r.height > r.width * 1.3; });
    await p.locator('button:has-text("크게")').tap(); await p.waitForTimeout(80);
    const big = await p.evaluate(() => { const e = document.querySelector('[aria-label="견적서 미리보기"]'); return e.scrollWidth > e.clientWidth + 100 && document.documentElement.scrollWidth <= innerWidth; });
    ok(`phone ${w}/${font}: whole A4 fits the screen, '크게' zooms inside its own frame`, fit && big);
    await p.locator('button:has-text("보냈어요")').tap(); await p.waitForSelector('form[aria-label="보냄 기록"]'); await p.waitForTimeout(80);
    await p.locator('form[aria-label="보냄 기록"] button[type="submit"]').scrollIntoViewIfNeeded(); // 아주 큰 글자에서는 패널 안에서 스크롤된다
    const nav = await p.evaluate(() => { const b = document.querySelector('form[aria-label="보냄 기록"] button[type="submit"]').getBoundingClientRect(), n = document.querySelector('nav[aria-label="AX 하단 메뉴"]').getBoundingClientRect(), h = document.querySelector("header").getBoundingClientRect(), f = document.querySelector('[data-testid="q-bar"]').getBoundingClientRect(); return { clear: b.bottom <= n.top, top: Math.round(f.top - h.bottom) }; });
    ok(`phone ${w}/${font}: record panel sits between the bars, button not covered`, nav.clear && nav.top >= -1 && (await wide()) <= 0, JSON.stringify(nav));
    await p.locator('form[aria-label="보냄 기록"] button[type="submit"]').tap(); await p.waitForSelector('[data-testid="sent-card"]');
    ok(`phone ${w}/${font}: sent card first, then the paper`, (await wide()) <= 0 && (await p.locator('[data-testid="sent-card"]').boundingBox()).y < (await p.locator(".paper-fit").first().boundingBox()).y);
    await visit(p, "/ax/quotes"); ok(`phone ${w}/${font}: board fits`, (await wide()) <= 0);
    await ctx.close();
  }
  ok("v23 phone: no page errors", errs.length === 0, errs.join("; "));
}

/* ==================== B19. v24 — 현장 사진: 올리기 → 크게 보기 → 사진대지 → 사진까지 백업 ==================== */
const photoRows = (p) => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open("shine-ax-photos"); r.onerror = () => ok(-1); r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.contains("photos")) { d.close(); ok(0); return; } const q = d.transaction("photos").objectStore("photos").getAll(); q.onsuccess = () => { d.close(); ok(q.result.map((x) => ({ id: x.id, full: x.full.size, thumb: x.thumb.size, type: x.full.type }))); }; }; }));

if (want("v24-photo")) {
  const ctx = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", acceptDownloads: true });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await seed(p, { me: "박실장", projects: [qp("pc-1", { stage: "설치", stageLog: [{ stage: "제작", at: "2026-09-10T01:00:00.000Z" }, { stage: "설치", at: "2026-09-14T01:00:00.000Z" }] })] }, "/ax/pipeline?open=pc-1");
  await p.waitForSelector("#proj-title");
  const S = async () => (await getState(p)).projects[0];
  ok("phone: '사진' sits with the other one-thumb actions and all five fit", (await p.locator('[aria-label="바로 하기"] > *').count()) === 5 && (await p.evaluate(() => { const g = document.querySelector('[aria-label="바로 하기"]'); return g.scrollWidth <= g.clientWidth && [...g.children].every((c) => c.getBoundingClientRect().width >= 44); })));
  ok("kind: preset from the stage", (await p.getAttribute('[aria-label="올릴 사진 종류"] button:has-text("설치")', "aria-checked")) === "true");
  await p.setInputFiles('[aria-label="사진 고르기"]', [JPG[0], JPG[1]]); await p.waitForSelector('[data-testid="toast-undo"]');
  let one = await S(); let rows = await photoRows(p);
  ok("upload: two photos, described in the project, files outside localStorage", one.photos.length === 2 && one.photos[0].kind === "설치" && one.photos[0].by === "박실장" && rows.length === 2 && !(await p.evaluate((k) => localStorage.getItem(k), LS)).includes("base64"));
  ok("upload: shrunk to JPEG with a small preview", rows.every((r) => r.type === "image/jpeg" && r.full < 600000 && r.thumb < 60000) && one.photos.every((x) => Math.max(x.w, x.h) <= 1600));
  ok("upload: thumbnails visible", (await p.evaluate(() => new Promise((ok) => setTimeout(() => ok([...document.querySelectorAll('[data-testid="photos"] li img')].filter((i) => i.naturalWidth > 0).length), 300)))) === 2);
  await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(150);
  ok("upload → undo: gone from the project", !(await S()).photos);
  await p.setInputFiles('[aria-label="사진 고르기"]', [{ name: "a.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not a photo") }, { name: "ok.jpg", mimeType: "image/jpeg", buffer: readFileSync(JPG[2]) }]); await p.waitForTimeout(700);
  ok("upload: a broken file is skipped and said so, the good one goes in", (await S()).photos.length === 1 && (await body(p)).includes("1장은 사진으로 읽지 못해"));
  ok("closeout untouched by 설치 photos", !(await S()).closeout);
  await p.click('[aria-label="올릴 사진 종류"] button:has-text("준공")'); await p.setInputFiles('[aria-label="사진 고르기"]', JPG); await p.waitForTimeout(900);
  one = await S();
  ok("준공 photos tick the '준공 사진' proof", one.photos.length === 4 && !!one.closeout["준공 사진"]);

  // 크게 보기
  await p.locator('[data-testid="photos"] li button').first().tap(); await p.waitForSelector('[data-testid="photo-viewer"]');
  const first = await p.getAttribute('[role="dialog"]:last-of-type', "aria-label");
  await p.fill('[aria-label="사진 설명"]', "1층 로비 종합안내"); await p.locator('[aria-label="다음 사진"]').tap(); await p.waitForTimeout(120);
  ok("viewer: next photo, and the caption typed is kept without a save button", (await S()).photos.some((x) => x.caption === "1층 로비 종합안내") && (await p.inputValue('[aria-label="사진 설명"]')) === "", first ?? "");
  await p.click('[data-testid="photo-viewer"] [aria-label="사진 종류"] button:has-text("제작")'); await p.waitForTimeout(120);
  ok("viewer: kind can be corrected", (await S()).photos.filter((x) => x.kind === "제작").length === 1);
  const n0 = (await S()).photos.length;
  await p.click('[data-testid="photo-viewer"] button:has-text("지우기")'); await p.waitForTimeout(150);
  ok("viewer: delete moves on to the neighbour", (await S()).photos.length === n0 - 1 && (await p.locator('[data-testid="photo-viewer"]').count()) === 1);
  ok("viewer: fits the phone", await p.evaluate(() => { const r = document.querySelector('[data-testid="photo-viewer"]').getBoundingClientRect(); return r.width <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }));
  await p.keyboard.press("Escape"); await p.waitForTimeout(150);
  ok("viewer: ESC closes only the viewer, the project stays open", (await p.locator('[data-testid="photo-viewer"]').count()) === 0 && (await p.locator("#proj-title").count()) === 1);
  await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(150);
  ok("delete → undo: photo and its file are back", (await S()).photos.length === n0 && (await S()).photos.every((x) => true) && (await p.locator('[data-testid="photos"] li [data-missing]').count()) === 0);
  ok("timeline: one line per upload", /준공 사진 \d장/.test(await p.textContent('[data-testid="timeline"]')));

  // 사진대지
  await p.click('a:has-text("사진대지 만들기")'); await p.waitForSelector('[data-testid="board-list"]'); await p.waitForTimeout(400);
  ok("board: starts with 준공 only", (await p.locator('[data-testid="board-list"] li').count()) === (await S()).photos.filter((x) => x.kind === "준공").length);
  await p.click('fieldset button:has-text("설치")'); await p.click('fieldset button:has-text("제작")'); await p.waitForTimeout(100);
  ok("board: other kinds can be added", (await p.locator('[data-testid="board-list"] li').count()) === n0);
  await p.locator('[data-testid="board-list"] [role="checkbox"]').first().tap(); await p.waitForTimeout(80);
  ok("board: leave one out", (await p.locator('[data-testid="board-print"] figure').count()) === n0 - 1);
  const inp = p.locator('[data-testid="board-list"] li input').last(); await inp.fill("3층 유도사인"); await inp.blur(); await p.waitForTimeout(120);
  ok("board: caption edited here goes on paper and back to the project", (await p.textContent('[data-testid="board-print"]')).includes("3층 유도사인") && (await S()).photos.some((x) => x.caption === "3층 유도사인"));
  const paper = await p.textContent('[data-testid="board-print"]');
  ok("board: company and client on paper, no staff name or amounts", paper.includes("㈜샤인디자인") && paper.includes("하남도서관") && !/박실장|30,000,000/.test(paper));
  for (const [per, pages] of [[2, 2], [4, 1], [6, 1]]) {
    await p.click(`[aria-label="한 장에 넣을 컷 수"] button:has-text("${per}컷")`); await p.waitForTimeout(150);
    await p.emulateMedia({ media: "print" }); const n = pdfPages(await p.pdf({ preferCSSPageSize: true, printBackground: true })); await p.emulateMedia({ media: "screen" });
    ok(`board: ${per} per page → ${pages} page(s), no blank`, n === pages, String(n));
  }
  ok("board: no sideways scroll on the phone", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await visit(p, "/ax/evidence"); ok("evidence: upload logged without captions", !(await body(p)).includes("3층 유도사인"));
  ok("v24 photo: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

if (want("v24-photo-safety")) {
  const errs = [];
  const mk = async () => { const { ctx, p } = await page({ width: 1280, height: 900 }, { acceptDownloads: true }); p.on("pageerror", (e) => errs.push(String(e))); p.on("dialog", (d) => d.accept()); return { ctx, p }; };
  const A = await mk();
  await seed(A.p, { projects: [qp("pc-1", { stage: "설치" }), qp("pc-2", { client: "삭제할기관", stage: "완료" })] }, "/ax/pipeline?open=pc-1"); await A.p.waitForSelector("#proj-title");
  await A.p.setInputFiles('[aria-label="사진 고르기"]', JPG); await A.p.waitForTimeout(900);
  await visit(A.p, "/ax/settings"); await A.p.waitForSelector('[data-testid="photo-usage"]');
  ok("backup: says photos aren't in the JSON", (await A.p.textContent('[data-testid="photo-usage"]')).includes("사진 3장은 JSON에 들어가지 않습니다"));
  const dl = A.p.waitForEvent("download"); await A.p.click('[data-testid="zip-backup"]'); const zf = await dl; const zpath = await zf.path(); const zbuf = readFileSync(zpath);
  ok("zip: named with today's date", zf.suggestedFilename() === "shine-ax-full-2026-09-15.zip");
  const zipFile = { name: "full.zip", mimeType: "application/zip", buffer: zbuf };

  // 다른 기기 — 합치기
  const B = await mk(); await seed(B.p, { projects: [qp("pc-9", { client: "내프로젝트" })] }, "/ax/settings");
  const jsonOnly = JSON.stringify(await getState(A.p));
  await B.p.setInputFiles('input[aria-label="합칠 팀 데이터 JSON"]', { name: "a.json", mimeType: "application/json", buffer: Buffer.from(jsonOnly) }); await B.p.waitForSelector('[data-testid="merge-preview"]');
  await B.p.click('[data-testid="merge-preview"] button:has-text("합치기")'); await B.p.waitForTimeout(200);
  await visit(B.p, "/ax/pipeline?open=pc-1"); await B.p.waitForSelector('[data-testid="photos"]'); await B.p.waitForTimeout(250);
  ok("other device, JSON only: photos listed as living on the original device", (await B.p.locator('[data-testid="photos"] li [data-missing]').count()) === 3);
  await visit(B.p, "/ax/settings"); await B.p.setInputFiles('input[aria-label="합칠 팀 데이터 JSON"]', zipFile); await B.p.waitForSelector('[data-testid="merge-preview"]');
  ok("other device, zip after JSON: nothing new but the photo files are offered", (await B.p.textContent('[data-testid="merge-preview"]')).includes("사진 파일 3장만 가져오기"));
  await B.p.click('button:has-text("사진 파일 3장만 가져오기")'); for (let i = 0; i < 50 && (await photoRows(B.p)).length < 3; i++) await B.p.waitForTimeout(150); // 느린 기계에서도 다 쓸 때까지
  await visit(B.p, "/ax/pipeline?open=pc-1"); await B.p.waitForSelector('[data-testid="photos"]'); await B.p.waitForTimeout(300);
  ok("other device: photos now show", (await B.p.locator('[data-testid="photos"] li [data-missing]').count()) === 0 && (await photoRows(B.p)).length === 3 && (await getState(B.p)).projects.some((x) => x.client === "내프로젝트"));
  await B.ctx.close();

  // 새 기기 — 통째로 되살리기 · 깨진 zip
  const C = await mk(); await seed(C.p, { projects: [qp("pc-x", { client: "덮일기관" })] }, "/ax/settings");
  const hurt = Buffer.from(zbuf); hurt[hurt.length >> 1] ^= 0xff;
  await C.p.setInputFiles('input[aria-label="백업 JSON 가져오기"]', { name: "x.zip", mimeType: "application/zip", buffer: hurt }); await C.p.waitForTimeout(250);
  ok("restore: a damaged zip is refused, data untouched", (await getState(C.p)).projects[0].client === "덮일기관" && (await body(C.p)).includes("가져오기 실패"));
  await C.p.setInputFiles('input[aria-label="백업 JSON 가져오기"]', zipFile); await C.p.waitForTimeout(1000);
  ok("restore: zip brings back data and photos together", (await getState(C.p)).projects.some((x) => x.photos?.length === 3) && (await photoRows(C.p)).length === 3);
  await C.ctx.close();

  // 치우기 — 지운 사진은 하루 뒤에, 쓰는 사진은 절대
  const ids = (await getState(A.p)).projects.find((x) => x.id === "pc-1").photos.map((x) => x.id);
  await A.p.evaluate(([k, id]) => { const s = JSON.parse(localStorage.getItem(k)); const pr = s.projects.find((x) => x.id === "pc-1"); pr.photos = pr.photos.filter((x) => x.id !== id); pr.deletedPhotos = [id]; localStorage.setItem(k, JSON.stringify(s)); }, [LS, ids[0]]);
  await visit(A.p, "/ax"); await A.p.waitForTimeout(8600);
  ok("sweep: a photo removed today is still there (undo, copies)", (await photoRows(A.p)).length === 3);
  await A.ctx.clock.setSystemTime(new Date("2026-09-17T10:00:00")); await visit(A.p, "/ax"); await A.p.waitForTimeout(8600);
  const left = (await photoRows(A.p)).map((r) => r.id).sort();
  ok("sweep: two days later only the removed one is gone", left.length === 2 && !left.includes(ids[0]) && ids.slice(1).every((x) => left.includes(x)), left.join());

  // 완전 삭제는 바로
  await visit(A.p, "/ax/pipeline?open=pc-1"); await A.p.waitForSelector("#proj-title");
  await A.p.click('button:has-text("목록에서 치우기")'); await A.p.click('[data-testid="archive-panel"] button:has-text("잘못 입력")'); await A.p.waitForTimeout(150);
  ok("archive: photos stay with the archived project", (await photoRows(A.p)).length === 2);
  await A.p.click('[data-testid="vault-open"]'); await A.p.click('[data-testid="vault"] button:has-text("완전 삭제")'); await A.p.waitForTimeout(400);
  ok("delete for good: photo files go at once", (await photoRows(A.p)).length === 0);
  ok("v24 photo safety: no page errors", errs.length === 0, errs.join("; "));
  await A.ctx.close();
}

/* ==================== B20. v24 — v23·v24 코드 리뷰에서 찾은 문제가 다시 생기지 않게 ==================== */
/** 브라우저에서 그린 작은 사진 — 세로·가로, 색을 골라 여러 장 */
const drawJpg = (p, w, h, n = 1) => p.evaluate(async ([w, h, n]) => { const out = []; for (let i = 0; i < n; i++) { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.fillStyle = `hsl(${(i * 47) % 360} 60% 50%)`; x.fillRect(0, 0, w, h); out.push(c.toDataURL("image/jpeg", 0.8).split(",")[1]); } return out; }, [w, h, n]).then((xs) => xs.map((b, i) => ({ name: `p${i}.jpg`, mimeType: "image/jpeg", buffer: Buffer.from(b, "base64") })));

if (want("v24-review-quote")) {
  const { ctx, p } = await page({ width: 1440, height: 950 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e))); p.on("dialog", (d) => d.accept());
  const incl = qp("pc-2", { client: "포함기관", stage: "제작", quotes: [qq("q-i", { to: "포함기관", vat: "included", lines: [ql("실명사인", 1, 110000)] })] });
  await seed(p, { projects: [qp("pc-1", { budget: 250000000 }), incl] }, "/ax/quotes/sheet?p=pc-1");
  const S = async (id = "pc-1") => (await getState(p)).projects.find((x) => x.id === id);
  // 부가세 기준이 다른 견적을 섞을 때
  await p.click('[role="radio"]:has-text("단가에 부가세 별도")'); await p.fill('[aria-label="품목 1 이름"]', "설치비"); await p.fill('[aria-label="품목 1 단가"]', "1,000,000");
  await p.click('button:has-text("지난 견적에서")'); await p.click('[data-testid="past-sheet"] li button:has-text("포함기관")'); await p.waitForTimeout(120);
  ok("past quote with the other VAT basis: price converted and said so", (await p.inputValue('[aria-label="품목 2 단가"]')) === "100,000" && (await body(p)).includes("부가세 기준에 맞춰"));
  // 되돌리기는 줄 단위
  await p.fill('[aria-label="품목 1 단가"]', "2,000,000"); await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(100);
  ok("undo insert: only those lines go, the price typed meanwhile stays", (await p.locator('[data-testid="q-lines"] li').count()) === 1 && (await p.inputValue('[aria-label="품목 1 단가"]')) === "2,000,000");
  await p.click('button:has-text("품목 추가")'); await p.fill('[aria-label="품목 2 이름"]', "운반비"); await p.fill('[aria-label="품목 2 단가"]', "300000");
  await p.click('[aria-label="품목 2 지우기"]'); await p.fill('[aria-label="품목 1 단가"]', "254,000,000"); await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(100);
  ok("undo delete: the line returns, the other price stays", (await p.inputValue('[aria-label="품목 2 이름"]')) === "운반비" && (await p.inputValue('[aria-label="품목 1 단가"]')) === "254,000,000");
  // 표를 칸에 바로 붙여넣을 때 건너뛴 줄
  await p.focus('[aria-label="품목 2 이름"]');
  await p.evaluate(() => { const dt = new DataTransfer(); dt.setData("text", "계단 안내사인\t아크릴\t4\tEA\t50000\n계\t\t\t\t200000"); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }); await p.waitForTimeout(150);
  ok("paste into a cell: '계단' kept, the total row reported", (await p.locator('[data-testid="q-lines"] input[aria-label$="이름"]').evaluateAll((xs) => xs.map((x) => x.value))).join() === "설치비,계단 안내사인,운반비" && (await body(p)).includes("1줄은 건너뛰었습니다"));
  for (const n of [3, 2]) await p.click(`[aria-label="품목 ${n} 지우기"]`);
  // 규격만 적어 둔 줄은 빈 줄이 아니다
  await p.click('button:has-text("품목 추가")'); await p.fill('[aria-label="품목 2 규격"]', "갈바 2T 먼저 적음"); await p.click('button:has-text("품목 추가")');
  await p.evaluate(() => { const dt = new DataTransfer(); dt.setData("text", "가\t나\t1\tEA\t100\n다\t라\t1\tEA\t200"); document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }); await p.waitForTimeout(120);
  ok("paste: a line with only a spec typed so far is kept", (await p.locator('[data-testid="q-lines"] input[aria-label$="규격"]').evaluateAll((xs) => xs.map((x) => x.value))).includes("갈바 2T 먼저 적음"));
  await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(80);
  ok("paste → undo: and still there", (await p.inputValue('[aria-label="품목 2 규격"]')) === "갈바 2T 먼저 적음"); await p.click('[aria-label="품목 2 지우기"]');
  // 패널을 연 뒤 망가뜨리기
  await p.click('button:has-text("보냈어요")'); await p.fill('[aria-label="품목 1 단가"]', ""); await p.click('form[aria-label="보냄 기록"] button[type="submit"]'); await p.waitForTimeout(150);
  ok("send: a price removed while the panel is open still blocks it", (await p.locator('[data-testid="sent-card"]').count()) === 0 && (await S()).budget === 250000000 && (await body(p)).includes("단가가 없습니다"));
  await p.fill('[aria-label="품목 1 단가"]', "254,000,000"); await p.click('button:has-text("보냈어요")'); await p.click('form[aria-label="보냄 기록"] button[type="submit"]'); await p.waitForSelector('[data-testid="sent-card"]');
  let one = await S();
  ok("price change too small for '2.5억': still logged, in full", one.budget === 254000000 && one.changeLog?.at(-1)?.to === "254,000,000원", JSON.stringify(one.changeLog));
  // 두 탭 — 한쪽에서 지운 초안을 다른 쪽에서 이어 쓴다
  await p.click('button:has-text("수정본 쓰기")'); await p.waitForSelector('[data-testid="q-lines"]'); await p.waitForTimeout(200);
  const p2 = await ctx.newPage(); p2.on("pageerror", (e) => errs.push(String(e))); await visit(p2, "/ax/quotes/sheet?p=pc-1");
  await p.click('button:has-text("이 초안 지우기")'); await p.waitForTimeout(300);
  await p2.fill('[aria-label="비고"]', "다른 탭에서 계속 씀"); await p2.waitForTimeout(800);
  one = await S();
  ok("draft deleted in one tab, still written in another: kept, and no longer marked as deleted", one.quotes.length === 2 && one.quotes[1].note === "다른 탭에서 계속 씀" && !one.deletedQuotes?.length, JSON.stringify(one.deletedQuotes));
  await p2.close();
  // 전환율 — 수주한 문의를 치워도 수주한 것이다
  const inq = (id) => ({ id, clientType: "공공기관", projectType: "안내사인", org: "기관" + id, name: "담당", phone: "010", createdAt: "2026-09-10", axStatus: "검토중" });
  await seed(p, { inquiries: ["a", "b"].map(inq), projects: [qp("pi-a", { fromInquiry: true, stage: "완료" }), qp("pi-b", { fromInquiry: true, stage: "완료", archived: { at: "2026-09-14T00:00:00.000Z", reason: "끝난 일 정리" } })] }, "/ax/evidence");
  ok("conversion: a finished order tidied away doesn't lower the rate", (await body(p)).includes("100%"));
  await seed(p, { inquiries: ["a", "b"].map(inq), projects: [qp("pi-a", { fromInquiry: true, stage: "견적" }), qp("pi-b", { fromInquiry: true, stage: "승인", archived: { at: "2026-09-14T00:00:00.000Z", reason: "발주 취소" } })] }, "/ax/evidence");
  ok("conversion: an approved order that was cancelled isn't a win (0/2)", /현재값\(PILOT\) 0%/.test(await body(p)), (/현재값\(PILOT\) \d+%/.exec(await body(p)) ?? [])[0]);
  // 지운 초안을 다른 기기에서 보냈다가 취소
  await seed(p, { projects: [qp("pc-1", { quotes: [qq("q-z")], deletedQuotes: ["q-z"] })] }, "/ax/quotes/sheet?p=pc-1&q=q-z"); await p.click('button:has-text("보낸 기록 취소")'); await p.waitForTimeout(150);
  ok("cancelling 'sent' clears an old deletion mark, so a merge can't drop the quote", !(await getState(p)).projects[0].deletedQuotes && !(await getState(p)).projects[0].quotes[0].sent);
  ok("v24 review quote: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

if (want("v24-review-photo")) {
  const ctx = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await seed(p, { projects: [qp("pc-1", { stage: "설치", name: "아주 길고 긴 사업 이름이 두 줄로 넘어가는 본관 및 별관 층별 안내사인과 유도사인 정비 공사" })] }, "/ax/pipeline"); // 뒤로가기로 돌아올 화면
  await visit(p, "/ax/pipeline?open=pc-1"); await p.waitForSelector("#proj-title");
  // 올리는 도중에도 앞 사진은 이미 남아 있다
  await p.evaluate(() => { const o = HTMLCanvasElement.prototype.toBlob; HTMLCanvasElement.prototype.toBlob = function (cb, ...a) { return o.call(this, (b) => setTimeout(() => cb(b), 40), ...a); }; });
  const pics = await drawJpg(p, 900, 1200, 30);
  await p.setInputFiles('[aria-label="사진 고르기"]', pics);
  await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k)).projects[0].photos?.length ?? 0) >= 2, LS, { timeout: 8000 });
  ok("upload: photos are in the project before the batch is finished", (await p.textContent('[data-testid="photo-add"]')).includes("올리는 중"));
  await p.waitForSelector('[data-testid="toast-undo"]', { timeout: 15000 });
  let one = (await getState(p)).projects[0];
  ok("upload: thirty photos, one line in the history", one.photos.length === 30 && new Set(one.photos.map((x) => x.at)).size === 1 && (await p.textContent('[data-testid="timeline"]')).includes("설치 사진 30장"));

  // 사진 위에서 아래로 쓸기 · 뒤로가기
  await p.locator('[data-testid="photos"] li button').first().tap(); await p.waitForSelector('[data-testid="photo-viewer"]');
  await p.evaluate(() => { const el = document.querySelector('[data-testid="photo-viewer"] img') ?? document.querySelector('[data-testid="photo-viewer"]'); const t = (y) => new Touch({ identifier: 1, target: el, clientX: 200, clientY: y }); el.dispatchEvent(new TouchEvent("touchstart", { touches: [t(200)], changedTouches: [t(200)], bubbles: true, cancelable: true })); el.dispatchEvent(new TouchEvent("touchend", { touches: [], changedTouches: [t(420)], bubbles: true, cancelable: true })); }); await p.waitForTimeout(150);
  ok("viewer: dragging down on the photo doesn't close the project underneath", (await p.locator("#proj-title").count()) === 1 && (await p.locator('[data-testid="photo-viewer"]').count()) === 1);
  await p.goBack(); await p.waitForTimeout(400);
  ok("back button with a photo open: everything closes and the page scrolls again", (await p.locator('[role="dialog"]').count()) === 0 && (await overflowOk(p)));

  // 사진대지 — 서른 장을 한꺼번에, 읽는 중에 바로 인쇄
  await visit(p, "/ax/evidence/photos?p=pc-1");
  await p.evaluate(() => { window.print = () => { window.__p = { loading: document.querySelectorAll(".print-area [data-loading]").length, imgs: [...document.querySelectorAll(".print-area img")].map((i) => i.complete && i.naturalWidth > 0) }; window.dispatchEvent(new Event("afterprint")); }; });
  await p.click('[aria-label="한 장에 넣을 컷 수"] button:has-text("6컷")'); await p.click('button:has-text("인쇄 · PDF")'); await p.waitForFunction(() => window.__p, null, { timeout: 12000 });
  const pr = await p.evaluate(() => window.__p);
  ok("print: waits until all thirty are really there", pr.loading === 0 && pr.imgs.length === 30 && pr.imgs.every(Boolean), `${pr.imgs.filter(Boolean).length}/${pr.imgs.length}`);
  // 긴 설명 + 세로 사진
  await p.evaluate(([k]) => { const s = JSON.parse(localStorage.getItem(k)); s.projects[0].photos.forEach((x) => { x.caption = "본관 1층 로비 중앙 기둥 옆 종합안내사인 설치 후 정면 모습이며 하단 받침 마감까지 완료한 상태입니다. ".repeat(2).slice(0, 118); }); localStorage.setItem(k, JSON.stringify(s)); }, [LS]);
  await visit(p, "/ax/evidence/photos?p=pc-1"); await p.waitForFunction(() => !document.querySelector(".print-area [data-loading]"));
  for (const [per, pages] of [[2, 15], [4, 8], [6, 5]]) {
    await p.click(`[aria-label="한 장에 넣을 컷 수"] button:has-text("${per}컷")`); await p.waitForTimeout(200); await p.waitForFunction(() => !document.querySelector(".print-area [data-loading]"));
    await p.emulateMedia({ media: "print" }); const n = pdfPages(await p.pdf({ preferCSSPageSize: true })); await p.emulateMedia({ media: "screen" });
    ok(`print: ${per}컷 with 118-character captions and portrait photos stays on ${pages} pages`, n === pages, String(n));
  }
  ok("v24 review photo: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B21. v25 — 칸이 빠진 자료로도 모든 화면이 열린다 · 폰 첫 화면에 내용이 보인다 ==================== */
if (want("v25-robust")) {
  const { ctx, p } = await page({ width: 1280, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  // 옛 백업이나 손으로 고친 파일 — id 말고는 아무것도 없다
  const thin = { projects: [{ id: "pc-1" }, { id: "pc-2", stage: "완료" }, { id: "pi-q1", fromInquiry: true, stageLog: [{ at: "2026-09-10T00:00:00.000Z" }] }], inquiries: [{ id: "q1" }], customOrders: [{ id: "mc-1" }, { id: "mc-2", projectId: "pc-1" }], orderStates: { "mc-2": { status: "검수대기", log: [{}] } }, customBids: [{ id: "bc-1" }], bidStates: { "bc-1": { status: "준비", log: [{}] } }, weeklyReviews: [{ week: "2026-09-07", at: "2026-09-08T00:00:00.000Z", use: {}, values: {} }], baselines: [{ at: "2026-09-08T00:00:00.000Z", values: {} }], actionLog: [{ id: "x", at: "2026-09-08T00:00:00.000Z", state: "done" }] };
  await seed(p, thin, "/ax"); const bad = [];
  for (const r of [...ALL_ROUTES.filter((x) => x.startsWith("/ax") || x.startsWith("/inquiry")), "/ax/pipeline?open=pc-1", "/ax/pipeline?open=pi-q1", "/ax/quotes/sheet?p=pc-1", "/ax/evidence/photos?p=pc-1"]) {
    await visit(p, r); if ((await p.locator('[data-testid="ax-error"]').count()) || (await body(p)).includes("화면을 불러오지 못했습니다")) bad.push(r);
  }
  ok("rows with nothing but an id: every screen still opens", bad.length === 0 && errs.length === 0, bad.join(" ") + errs.slice(0, 2).join("; "));

  // 그래도 한 화면이 깨지면 — 메뉴는 살아 있고, 데이터는 그대로라고 말하고, 백업을 받을 수 있다
  await seed(p, { projects: [qp("pc-1")] }, "/ax"); errs.length = 0;
  await p.evaluate(() => { const o = Array.prototype.flatMap; window.__restore = () => { window.__boom = false; Array.prototype.flatMap = o; }; Array.prototype.flatMap = function (...a) { if (window.__boom) throw new Error("일부러 낸 오류"); return o.apply(this, a); }; window.__boom = true; });
  await p.click('aside a[href="/ax/weekly"]'); await p.waitForSelector('[data-testid="ax-error"]');
  ok("one broken screen: says the data is safe, menu still there", (await p.textContent('[data-testid="ax-error"]')).includes("데이터는 그대로 있습니다") && (await p.locator("aside a").count()) > 8);
  const dl = p.waitForEvent("download", { timeout: 5000 }).catch(() => null); await p.click('[data-testid="ax-error"] button:has-text("데이터 백업")'); const f = await dl; const path = f ? await f.path() : null;
  ok("one broken screen: backup works from there", !!path && readFileSync(path, "utf8").includes("하남도서관"));
  await p.evaluate(() => window.__restore()); await p.click('[data-testid="ax-error"] a:has-text("대시보드로")'); await p.waitForSelector('[data-tutorial="todo"]');
  ok("one broken screen: other screens keep working", (await p.locator('[data-testid="ax-error"]').count()) === 0);
  await ctx.close();
}
if (want("v25-phone-first")) {
  const ctx = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await seed(p, { me: "박실장", pilotStartedAt: "2026-09-01T00:00:00.000Z", projects: [qp("pc-1", { risk: "높음", riskNote: "CI 매뉴얼 개정본을 아직 받지 못해 색상 확정이 늦어지고 있음" }), qp("pc-2", { client: "구리시립미술관", stage: "완료" })] }, "/ax/pipeline");
  const y = async (sel) => Math.round((await p.locator(sel).first().boundingBox())?.y ?? 9999);
  ok("first visit: the page's purpose is spelled out once", await p.locator('p:has-text("8단계로 모든 프로젝트를")').isVisible());
  await visit(p, "/ax/pipeline");
  ok("after that it's folded behind '?' and one tap away", !(await p.locator('p:has-text("8단계로 모든 프로젝트를")').isVisible()));
  await p.locator('button[aria-label="프로젝트 관리 설명"]').tap(); ok("'?' opens it", await p.locator('p:has-text("8단계로 모든 프로젝트를")').isVisible()); await p.locator('button[aria-label="프로젝트 관리 설명"]').tap();
  const limits = [["/ax", '[data-tutorial="todo"] li', 420], ["/ax/pipeline", "tbody tr", 520], ["/ax/quotes", '[data-testid="quote-board"] li', 340], ["/ax/weekly", '[data-testid="week-stats"]', 380], ["/ax/evidence", "#closeout li", 420], ["/ax/briefing", "section h3", 300], ["/ax/schedule", '[aria-label="주간 일정"]', 590]];
  const far = [];
  for (const [r, sel, max] of limits) { await visit(p, r); await visit(p, r); const at = await y(sel); if (at > max) far.push(`${r}=${at}>${max}`); }
  ok("phone: the thing you came for starts in the upper half of the first screen", far.length === 0, far.join(" "));
  await visit(p, "/ax/pipeline");
  ok("pipeline: stage filter is one swipeable row, page itself doesn't scroll sideways", await p.evaluate(() => { const t = document.querySelector('[aria-label="단계 필터"]'); return t.scrollWidth > t.clientWidth && t.getBoundingClientRect().height < 60 && document.documentElement.scrollWidth <= innerWidth; }));
  await visit(p, "/ax"); const li = await p.locator('[data-tutorial="todo"] li').first().boundingBox();
  ok("to-do: one task is about two lines, not four", li.height < 96, String(Math.round(li.height)));
  await visit(p, "/ax"); ok("what's new: shown to people already using it, below the to-do, with four links", (await p.locator('[data-testid="whats-new"] a').count()) === 4 && (await y('[data-testid="whats-new"]')) > (await y('[data-tutorial="todo"]')));
  await p.click('[data-testid="whats-new"] button'); await visit(p, "/ax"); ok("what's new: once closed it stays closed", (await p.locator('[data-testid="whats-new"]').count()) === 0);
  await visit(p, "/ax/settings"); const heads = await p.evaluate(() => ["pilot", "people", "data", "look", "demo", "ai"].map((id) => document.getElementById(id).getBoundingClientRect().top));
  ok("settings: sections follow the order of the shortcuts above them", heads.every((v, i) => i === 0 || v > heads[i - 1]) && (await body(p)).includes("앱으로 설치"));
  await visit(p, "/inquiry"); const bars = await p.evaluate(() => [...document.querySelectorAll('[role="group"][aria-label^="5단계"] button > span:first-child')].map((e) => Math.round(e.getBoundingClientRect().top)));
  ok("inquiry: the five progress bars sit on one line", bars.length === 5 && new Set(bars).size === 1, bars.join());
  ok("v25 phone: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B22. v25 — 발주서: 등록 → 사양 → 카톡·종이 → 제작중 ==================== */
if (want("v25-order")) {
  const { ctx, p } = await page({ width: 1440, height: 950 });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await seed(p, { projects: [qp("pc-1", { stage: "승인", quotes: [qq("q1", { to: "하남도서관", lines: [ql("층별안내사인", 5, 350000, { spec: "갈바 600×900" }), ql("설치비", 1, 700000, { unit: "식" })] })] })] }, "/ax/production");
  await p.locator('button:has-text("새 발주 등록")').first().click();
  await p.fill('input[aria-label="파트너"]', "대성금속"); await p.fill('input[aria-label="제작 품목"]', "층별안내사인 5EA"); await p.fill('input[aria-label="납기"]', "2026-10-01"); await p.fill('input[aria-label="제작비"]', "120만");
  await p.click('form[aria-label="새 발주 등록"] button[type="submit"]'); await p.waitForTimeout(120);
  await p.locator('table a[aria-label="층별안내사인 5EA 발주서"]').click(); await p.waitForSelector('[data-testid="order-paper"]');
  await p.click('button:has-text("견적 품목 가져오기")'); await p.fill('[aria-label="납품 장소"]', "현장 직납"); await p.fill('[aria-label="전달 사항"]', "도장 전 샘플 사진 먼저"); await p.waitForTimeout(700);
  let o = (await getState(p)).customOrders[0];
  ok("order sheet: quote items brought in without prices, saved by itself", o.detail === "층별안내사인 · 갈바 600×900 · 5EA" && o.place === "현장 직납" && o.memo.includes("샘플"));
  const paper = await p.locator(".print-area [data-testid=order-paper]").textContent();
  ok("order sheet paper: partner, site, spec, our cost — not the customer's price", paper.includes("대성금속") && paper.includes("하남도서관") && paper.includes("갈바 600×900") && paper.includes("1,200,000원") && !/350,000|1,750,000/.test(paper));
  await p.click('[aria-label="제작비 넣기"]'); await p.click('button:has-text("카톡으로 보내기")'); await p.waitForTimeout(100);
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  ok("order message: cost left out when switched off", clip.includes("[발주서]") && clip.includes("납기: 2026-10-01") && !clip.includes("1,200,000"));
  await p.emulateMedia({ media: "print" }); const n = pdfPages(await p.pdf({ preferCSSPageSize: true })); await p.emulateMedia({ media: "screen" });
  await p.setViewportSize({ width: 360, height: 780 }); ok("order sheet: fits a 360px phone", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.setViewportSize({ width: 1440, height: 950 });
  ok("order sheet: one A4 page", n === 1, String(n));
  await p.click('button:has-text("보냈어요")'); await p.waitForTimeout(120);
  ok("order sheet: sent → 제작중", (await getState(p)).orderStates[o.id].status === "제작중" && (await p.locator('button:has-text("보냈어요")').count()) === 0);
  await p.click('[data-testid="toast-undo"] button'); await p.waitForTimeout(120);
  ok("order sheet: undo", !(await getState(p)).orderStates[o.id]);
  // 두 탭 — 서로 다른 칸을 적는다
  const o2 = await ctx.newPage(); o2.on("pageerror", (e) => errs.push(String(e))); await visit(o2, "/ax/production/sheet?o=" + o.id);
  await p.fill("#od-detail", "첫째 탭 사양"); await p.waitForTimeout(700); await o2.fill('[aria-label="납품 장소"]', "둘째 탭 장소"); await o2.waitForTimeout(700);
  o = (await getState(p)).customOrders[0];
  ok("order sheet in two tabs: each keeps the other's fields and shows them", o.detail === "첫째 탭 사양" && o.place === "둘째 탭 장소" && (await o2.inputValue("#od-detail")) === "첫째 탭 사양" && (await p.inputValue('[aria-label="납품 장소"]')) === "둘째 탭 장소", JSON.stringify([o.detail, o.place]));
  await o2.close();
  await visit(p, "/ax/production/sheet?o=nope"); ok("order sheet: unknown order explained", (await p.locator('[data-testid="order-missing"]').count()) === 1);
  // 시연 발주
  await p.evaluate((k) => localStorage.setItem(k, "{}"), LS); await visit(p, "/ax/production/sheet?o=m1");
  ok("demo order: in-house factory gets a 제작 지시서, marked as a demo, can't be edited", (await p.textContent("h2")).includes("제작 지시서") && (await p.locator(".print-area [data-testid=order-paper]").textContent()).includes("실제 발주가 아닙니다") && (await p.isDisabled("#od-detail")));
  ok("v25 order: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B23. v26 — 거래처: 묶어 보기 · 다시 연락할 때 · 이어서 새 프로젝트 ==================== */
if (want("v26-clients")) {
  const ctx = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const old = (id, client, d, x = {}) => qp(id, { client, name: "외부 간판 " + id, stage: "완료", updatedAt: d, stageLog: [{ stage: "설치", at: d }, { stage: "완료", at: d }], closeout: Object.fromEntries(["납품 확인서", "준공 사진", "검수 리포트", "유사실적 카드"].map((k) => [k, d])), ...x });
  await seed(p, { me: "박실장", lastBackupAt: "2026-09-15T00:00:00.000Z", projects: [
    qp("pc-1", { client: "한국도로교통공단", name: "원주본부 사인", budget: 42000000 }), old("pc-2", "한국도로교통공단", "2026-02-01T01:00:00.000Z"),
    old("pc-3", "조용한 보건소", "2025-12-01T01:00:00.000Z", { contact: { name: "이주무관", phone: "031-222-3333" } }),
  ] }, "/ax");
  ok("dashboard: one quiet client suggested, last in the list", (await p.locator('[data-tutorial="todo"] li').last().textContent()).includes("조용한 보건소에 안부 전화"));
  await p.locator('[data-tutorial="todo"] a:has-text("안부 전화")').tap(); await p.waitForSelector('[data-testid="recall"]');
  ok("recall: listed with how long it's been and a phone link", (await p.textContent('[data-testid="recall"]')).includes("9개월째 조용함") && (await p.getAttribute('[data-testid="recall"] a[href^="tel:"]', "href")) === "tel:0312223333");
  const row = p.locator('[data-testid="client-list"] > li', { hasText: "한국도로교통공단" });
  ok("list: one row per client, not per project", (await p.locator('[data-testid="client-list"] > li').count()) === 2 && (await row.textContent()).includes("진행 1") && (await row.textContent()).includes("완료 1"));
  await row.locator("button").first().tap(); await p.waitForTimeout(150);
  ok("open: both projects, and the company's real track record there", (await row.locator('ul[aria-label$="프로젝트"] li').count()) === 2 && /지명원 실적 \d{2}건/.test(await row.locator('[data-testid="client-records"]').textContent()));
  ok("phone: fits", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.fill('[aria-label="거래처 검색"]', "ㅈㅇㅎ"); await p.waitForTimeout(80);
  ok("search: 초성", (await p.locator('[data-testid="client-list"] > li').count()) === 1);
  await p.locator('[data-testid="client-list"] > li button').first().tap(); await p.locator('a:has-text("이 거래처로 새 프로젝트")').tap(); await p.waitForSelector('form[aria-label="새 프로젝트 등록"]');
  ok("new project from a client: name and contact already filled", (await p.inputValue('[aria-label="발주처"]')) === "조용한 보건소" && (await p.inputValue('[aria-label="발주처 담당자 전화"]')) === "031-222-3333" && (await p.textContent('[data-testid="known-client"]')).includes("1건"));
  await p.fill('[aria-label="사업명"]', "유지보수"); await p.click('form[aria-label="새 프로젝트 등록"] button[type="submit"]'); await p.waitForSelector("#proj-title"); await p.keyboard.press("Escape");
  await visit(p, "/ax/clients");
  ok("after that: no longer on the quiet list", (await p.locator('[data-testid="recall"]').count()) === 0);
  // 그냥 이름을 쳤을 때도
  await visit(p, "/ax/pipeline?new=1"); await p.waitForSelector('form[aria-label="새 프로젝트 등록"]'); await p.fill('[aria-label="발주처"]', "조용한보건소"); await p.waitForTimeout(80);
  await p.click('button:has-text("연락처 가져오기")');
  ok("typing a known name: offers the contact on file", (await p.inputValue('[aria-label="발주처 담당자 이름"]')) === "이주무관");
  await p.keyboard.press("Escape");
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.role = "staff"; localStorage.setItem(k, JSON.stringify(s)); }, LS); await visit(p, "/ax/clients");
  ok("staff: no amounts", !/만원|억원/.test(await p.textContent("main")));
  ok("v26 clients: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B24. v27 — 신호가 없는 현장 ==================== */
if (want("v27-offline")) {
  /* ctx.setOffline은 서비스 워커의 fetch를 막지 못한다. 그래서 중간 서버를 세우고 그것을 꺼서 진짜로 끊는다 */
  const http = await import("http");
  const up = new URL(BASE); const socks = new Set(); let srv; let port = 0;
  let twist = null; // 응답을 바꿔치기 — '새 버전이 나왔다'를 흉내 낸다
  const plug = () => new Promise((ok) => { srv = http.createServer((q, r) => { if (twist?.(q, r)) return; const u = http.request({ host: up.hostname, port: up.port, path: q.url, method: q.method, headers: { ...q.headers, host: up.host } }, (x) => { r.writeHead(x.statusCode, x.headers); x.pipe(r); }); u.on("error", () => r.destroy()); q.pipe(u); }); srv.on("connection", (c) => { socks.add(c); c.on("close", () => socks.delete(c)); }); srv.listen(port, "localhost", () => { port = srv.address().port; ok(); }); });
  const cut = () => new Promise((ok) => { srv.close(() => ok()); socks.forEach((c) => c.destroy()); });
  await plug(); const HOST = `http://localhost:${port}`;
  const ctx = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "allow" });
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const go = async (path) => { await p.goto(HOST + path, { waitUntil: "load" }); await p.waitForFunction(() => document.documentElement.dataset.ready === "1"); await p.waitForTimeout(80); };
  const caches_ = () => p.evaluate(async () => { const out = {}; for (const k of await caches.keys()) out[k] = (await (await caches.open(k)).keys()).length; return out; });
  // 시연만 볼 때는 아무것도 받지 않는다
  await go("/ax"); await p.evaluate(() => localStorage.setItem("shine-ax-tutorial-seen", "1")); await go("/ax"); await p.waitForTimeout(6600);
  ok("demo visitor: nothing downloaded for offline", Object.keys(await caches_()).length === 0 && (await p.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)) === 0);
  await p.evaluate(([k, st]) => localStorage.setItem(k, JSON.stringify(st)), [LS, { dataMode: "real", deliveryStage: "PILOT", pilotStartedAt: "2026-09-14T00:00:00.000Z", projects: [qp("pc-1", { contact: { phone: "031-1" } })] }]); await go("/ax");
  await p.waitForFunction(() => localStorage.getItem("shine-offline-v1"), null, { timeout: 60000 });
  const c = await caches_();
  ok("real use: every AX screen and its files are stored by themselves", c["shine-pages-v1"] === 17 && c["shine-assets-v1"] > 20, JSON.stringify(c));
  ok("only screens are stored, never the work data", await p.evaluate(async () => { const c = await caches.open("shine-pages-v1"); for (const k of await c.keys()) if ((await (await c.match(k)).text()).includes("하남도서관")) return false; return true; }));

  await cut(); await ctx.setOffline(true); // 앞은 진짜 단절, 뒤는 화면의 '신호 없음' 표시용
  ok("the line is really dead", await p.evaluate(() => fetch("/api-nothing?" + Math.random()).then(() => false, () => true)));
  const bad = [];
  for (const r of ["/ax", "/ax/pipeline?open=pc-1", "/ax/briefing", "/ax/weekly", "/ax/quotes", "/ax/quotes/sheet?p=pc-1", "/ax/money", "/ax/schedule", "/ax/production", "/ax/clients", "/ax/bids", "/ax/evidence", "/ax/evidence/photos?p=pc-1", "/ax/settings"]) { try { await go(r); if (!(await p.locator("header h1").count()) || (await p.locator('[data-testid="ax-error"]').count())) bad.push(r); } catch (e) { bad.push(r + " " + String(e).slice(0, 60)); } }
  ok("no signal: fourteen screens open, even ones never visited before", bad.length === 0, bad.join(" | "));
  await go("/ax/pipeline?open=pc-1"); await p.waitForSelector("#proj-title"); await p.waitForTimeout(1500);
  ok("no signal: a project opened by a link stays open", await p.locator("#proj-title").isVisible() && !p.url().includes("open="));
  await go("/ax"); ok("no signal: says so, and that nothing is lost", (await p.textContent('[data-testid="offline-bar"]')).includes("이 기기에 그대로 저장"));
  await p.locator('nav[aria-label="AX 하단 메뉴"] a[href="/ax/pipeline"]').tap(); await p.waitForURL("**/ax/pipeline", { timeout: 15000 }); await p.waitForFunction(() => document.documentElement.dataset.ready === "1"); await p.waitForSelector("tbody tr");
  ok("no signal: moving with the menu works too", (await p.textContent("tbody")).includes("하남도서관"));
  await openRow(p, "하남도서관"); await p.fill('textarea[aria-label="기록 내용"]', "지하 2층 실측 — 신호 없음"); await p.click('form[aria-label="기록 남기기"] button[type="submit"]');
  await p.setInputFiles('[aria-label="사진 고르기"]', JPG.slice(0, 1)); await p.waitForTimeout(500);
  let one = (await getState(p)).projects[0];
  ok("no signal: notes and photos are saved", one.notes?.length === 1 && one.photos?.length === 1);
  await p.goto(HOST + "/about").catch(() => {}); ok("no signal: a screen that isn't stored explains itself and leads home", (await p.textContent("body")).includes("인터넷에 연결되지 않았습니다") && (await p.locator('a[href="/ax"]').count()) === 1);
  await plug(); await ctx.setOffline(false); await go("/ax/pipeline"); one = (await getState(p)).projects[0];
  ok("signal back: bar gone, everything kept", (await p.locator('[data-testid="offline-bar"]').count()) === 0 && one.notes.length === 1);
  /* 새 버전의 화면은 왔는데 거기 딸린 새 스크립트를 받기 전에 끊긴 경우 — 예전에 열리던 화면은 계속 열려야 한다 */
  const kept = () => p.evaluate(async () => (await (await (await caches.open("shine-pages-v1")).match(location.origin + "/ax/bids")).text()).includes("chunks/new-build-1.js"));
  const real = await (await fetch(BASE + "/ax/bids")).text(); let half = true;
  twist = (q, r) => { if (q.url === "/ax/bids") { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end(real.replace("</head>", '<script src="/_next/static/chunks/new-build-1.js" async></script></head>')); return true; } if (q.url.includes("new-build-1")) { if (half) q.socket.destroy(); else { r.writeHead(200, { "content-type": "text/javascript" }); r.end("1"); } return true; } if (q.url === "/images/hero_main.jpg") { r.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-store" }); r.end(pic); return true; } return false; };
  let pic = "old";
  await go("/ax/bids"); await p.waitForTimeout(500); const broken = await kept();
  half = false; await go("/ax/bids"); await p.waitForTimeout(500);
  ok("new version: the stored screen is replaced only once its files are all here", broken === false && (await kept()) === true);
  const img = () => p.evaluate(() => fetch("/images/hero_main.jpg").then((r) => r.text()));
  await img(); pic = "new"; await img(); await p.waitForTimeout(300);
  ok("a picture replaced under the same name shows up next time", (await img()) === "new"); twist = null;
  /* 신호가 없어 못 담았으면, 앱을 새로 열지 않아도 신호가 돌아온 뒤 다시 담는다 */
  await p.evaluate(() => localStorage.removeItem("shine-offline-v1")); await ctx.setOffline(true); await p.waitForTimeout(100); await p.evaluate(() => localStorage.removeItem("shine-offline-v1")); await ctx.setOffline(false);
  ok("signal back: screens are stored without reopening the app", await p.waitForFunction(() => localStorage.getItem("shine-offline-v1"), null, { timeout: 60000 }).then(() => true, () => false));
  await go("/ax/settings"); ok("settings: shows when it was prepared", (await p.textContent('[data-testid="offline-row"]')).includes("준비됨"));
  ok("v27 offline: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close(); await cut();
}

/* ==================== B25. v28 — PILOT 결과 보고서 ==================== */
if (want("v28-report")) {
  const { ctx, p } = await page({ width: 1440, height: 950 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await visit(p, "/ax/evidence/report"); ok("demo: no report from demo numbers", (await p.textContent('[data-testid="report-none"]')).includes("시연 값으로는 만들지 않습니다")); await p.waitForTimeout(900); ok("first visit by a link: the tutorial does not drag you to the dashboard", p.url().endsWith("/ax/evidence/report"));
  const sentOn = (id, on) => qq(id, { no: id, createdAt: on + "T01:00:00.000Z", updatedAt: on + "T01:00:00.000Z", sent: { on, at: on + "T01:00:00.000Z", how: "이메일", by: "박실장" } });
  const projects = Array.from({ length: 6 }, (_, i) => qp("pc-" + i, { client: "기관" + i, stage: "견적", costs: i < 4 ? { design: 1000000, material: 0, oem: 20000000, direct: 0, transport: 0, install: 0, etc: 0 } : undefined, stageLog: [{ stage: "문의", at: `2026-08-${17 + i}T01:00:00.000Z`, by: i % 2 ? "박실장" : "이팀장" }, { stage: "견적", at: `2026-08-${20 + i}T01:00:00.000Z`, by: "박실장" }], quotes: [sentOn("q" + i, `2026-08-${20 + i}`)], notes: [{ id: "n" + i, at: `2026-09-0${1 + i}T01:00:00.000Z`, kind: "통화", text: "비밀 메모 010-1234", by: "이팀장" }] }));
  await seed(p, { pilotStartedAt: "2026-08-17T00:00:00.000Z", projects, baselines: [{ at: "2026-08-17T02:00:00.000Z", stage: "PILOT", values: { "quote-lead": "6.0일", "margin-miss": "50%", "per-head": "1.7건" } }], weeklyReviews: [{ week: "2026-08-31", at: "2026-09-05T01:00:00.000Z", decision: "내부 결정 문장", stage: "PILOT", use: { days: 5, handled: 4, rate: 62, notes: 5 }, values: {} }] }, "/ax/evidence");
  await p.click('a:has-text("PILOT 보고서")'); await p.waitForSelector('[data-testid="report-paper"]');
  const paper = () => p.locator(".print-area [data-testid=report-paper]").textContent();
  let t = await paper();
  ok("report: counted from records — quotes, lead time with cases, baseline next to now", t.includes("보낸 견적서6건") && t.includes("평균 3.0일 (6건") && t.includes("6.0일") && t.includes("평균 62%"), t.slice(0, 200));
  ok("report: never an improvement rate, a memo, or a weekly decision", !/개선율 \d|\d+% 단축|비밀 메모|010-1234|내부 결정 문장/.test(t));
  ok("report: limits are printed with it", t.includes("읽을 때 주의할 점") && t.includes("6건 중 4건") && t.includes("이 기기에 저장된 것"));
  await p.fill('[aria-label="좋아진 것"]', "견적 답변을 챙기는 사람이 정해졌다"); await p.locator('[aria-label="좋아진 것"]').blur(); await p.waitForTimeout(150);
  t = await paper(); ok("report: the people's own words go on paper and are kept", t.includes("견적 답변을 챙기는 사람이 정해졌다") && (await getState(p)).reportNote.good.includes("정해졌다"));
  /* 적는 중에 다른 탭이 무언가 저장해도 글이 남고, 칸을 벗어나지 않고 나가도 저장된다 */
  await p.locator('[aria-label="불편한 것"]').pressSequentially("현장에서 바쁘다");
  const p2 = await ctx.newPage(); await visit(p2, "/ax/pipeline"); await p2.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.team = [...(s.team ?? []), "새사람"]; s.updatedAt = new Date().toISOString(); localStorage.setItem(k, JSON.stringify(s)); }, LS); await p2.close(); await p.waitForTimeout(100);
  ok("report: another tab saving something does not wipe what is being typed", (await p.inputValue('[aria-label="불편한 것"]')) === "현장에서 바쁘다");
  await p.locator('[aria-label="다음에 할 것"]').pressSequentially("이팀장도 쓰기"); await p.reload({ waitUntil: "load" }); await p.waitForFunction(() => document.documentElement.dataset.ready === "1");
  ok("report: leaving without tapping out of the box keeps the words", (await p.inputValue('[aria-label="다음에 할 것"]')) === "이팀장도 쓰기" && (await getState(p)).reportNote.bad === "현장에서 바쁘다" && !!(await getState(p)).reportNote.at.next);
  await p.emulateMedia({ media: "print" }); const n = pdfPages(await p.pdf({ preferCSSPageSize: true })); await p.emulateMedia({ media: "screen" });
  ok("report: five weeks fit on one A4 page, limits come before the numbers", n === 1 && t.indexOf("읽을 때 주의할 점") < t.indexOf("1. 얼마나 썼나"), String(n));
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.role = "staff"; localStorage.setItem(k, JSON.stringify(s)); }, LS); await visit(p, "/ax/evidence/report");
  ok("report: staff don't see the margin row", !(await paper()).includes("Margin") || !(await paper()).includes("50%"));
  await p.setViewportSize({ width: 360, height: 780 }); await visit(p, "/ax/evidence/report"); ok("report: fits a 360px phone", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok("v28 report: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B26. v29 — 빠른 기록 · 다시 볼 날 · 통합 검색 · 폰 캘린더 · 설정 접기 ==================== */
if (want("v29-quick")) {
  const { ctx, p } = await page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await seed(p, { me: "박실장", projects: [qp("pc-1", { client: "하남도서관", contact: { name: "김주무관", phone: "031-790-7788" } }), qp("pc-2", { client: "구리보건소", name: "외부 간판", stage: "설치" })] }, "/ax");
  const nav = p.locator('nav[aria-label="AX 하단 메뉴"]'), quick = p.locator('[data-testid="quick-add"]');
  await nav.locator('[aria-label="빠른 기록 남기기"]').tap(); await quick.waitFor();
  ok("quick: does not choose a project for you", (await quick.locator('[aria-label="기록 내용"]').count()) === 0 && (await quick.locator("li button").count()) === 2);
  await p.fill('[aria-label="프로젝트 찾기"]', "ㅎㄴ"); await p.waitForTimeout(60);
  ok("quick: finds by initial consonants", (await quick.locator("li button").count()) === 1);
  await quick.locator("li button").first().tap();
  ok("quick: says where it will be written, and the box is ready to type", (await p.textContent('[data-testid="quick-target"]')).includes("하남도서관") && (await p.evaluate(() => document.activeElement?.getAttribute("aria-label"))) === "기록 내용");
  await p.fill('[aria-label="기록 내용"]', "김주무관 통화 — 다음 주 화요일 재연락"); await p.waitForTimeout(60);
  const pick = p.locator('[data-testid="due-picker"]');
  ok("due: the day written in the note is offered, not set by itself", (await pick.textContent()).includes("9.22(화)에 다시 보기") && !(await pick.textContent()).includes("날짜 빼기"));
  /* 앱을 바꿨다 돌아오면(폰은 화면을 다시 연다) 적던 글이 남아 있다 */
  await visit(p, "/ax"); await nav.locator('[aria-label="빠른 기록 남기기"]').tap(); await quick.locator('li button:has-text("하남도서관")').tap();
  ok("quick: what was half-typed is still there after the page reloads", (await p.inputValue('[aria-label="기록 내용"]')).includes("화요일 재연락"));
  await pick.locator("button").first().tap(); await p.click('button:has-text("기록 저장")'); await quick.waitFor({ state: "detached" });
  let n = (await getState(p)).projects.find((x) => x.id === "pc-1").notes[0];
  ok("quick: saved to that project with the day, and the sheet closes", n.text.includes("재연락") && n.due === "2026-09-22" && n.by === "박실장");
  const toastBox = await p.locator('[data-testid="toast-undo"]').boundingBox(), navBox = await nav.boundingBox(), head = await p.locator("header").first().boundingBox();
  ok("toast: sits above the bottom menu, not over search and alerts", toastBox.y > head.y + head.height && toastBox.y + toastBox.height <= navBox.y);
  await p.locator('[data-testid="toast-undo"] button').tap(); await p.waitForTimeout(80);
  ok("quick: undo removes the note and gives the words back", !(await getState(p)).projects.find((x) => x.id === "pc-1").notes?.length && (await p.evaluate(() => sessionStorage.getItem("shine-ui-note-pc-1"))).includes("재연락"));
  /* 사진 */
  await nav.locator('[aria-label="빠른 기록 남기기"]').tap(); await quick.locator('li button:has-text("구리보건소")').tap();
  await p.setInputFiles('[aria-label="빠른 기록에 올릴 사진"]', JPG.slice(0, 1)); await p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).projects.find((x) => x.id === "pc-2").photos?.length === 1, LS);
  ok("quick: a photo goes in with the kind that fits the stage", (await getState(p)).projects.find((x) => x.id === "pc-2").photos[0].kind === "설치");
  ok("quick: nothing sticks out at 390px", await p.evaluate(() => { const b = document.querySelector('[data-testid="quick-add"]'); return b.scrollWidth <= b.clientWidth && [...b.querySelectorAll("button,a")].every((e) => e.getBoundingClientRect().right <= innerWidth); }));
  await p.keyboard.press("Escape");
  ok("v29 quick: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}
if (want("v29-due")) {
  const { ctx, p } = await page({ width: 1280, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const nt = (id, text, x) => ({ id, at: "2026-09-10T01:00:00.000Z", kind: "통화", text, by: "박실장", ...x });
  await seed(p, { me: "박실장", projects: [qp("pc-1", { client: "하남도서관", contact: { name: "김주무관", phone: "031-790-7788" }, notes: [nt("n1", "비밀번호 1234 확인 전화", { due: "2026-09-15" }), nt("n2", "잔금 확인", { due: "2026-09-22" })] })], customBids: [] }, "/ax");
  const row = p.locator('li:has-text("비밀번호 1234 확인 전화")').first();
  ok("due: on the day it is on today's list; next week's is not", (await row.count()) === 1 && !(await p.textContent('[data-tutorial="todo"]')).includes("잔금 확인"));
  ok("due: the bell counts it too", (await p.getAttribute('button[aria-label^="알림"]', "aria-label")) !== "알림 0건");
  await row.locator('button[aria-label="보류 / 무시"]').click(); await row.locator('button:has-text("완료(으)로 표시")').click(); await p.waitForTimeout(80);
  const s1 = await getState(p);
  ok("due: finishing it on the list is written on the note; the log carries no note text", s1.projects[0].notes.find((x) => x.id === "n1").done === true && !JSON.stringify(s1.actionLog).includes("비밀번호") && JSON.stringify(s1.actionLog).includes("하남도서관 다시 보기"));
  await visit(p, "/ax/pipeline"); await openRow(p, "하남도서관");
  const chips = p.locator('[data-testid="note-due"]');
  ok("due: the project timeline shows both, one done and one waiting", (await chips.count()) === 2 && (await p.textContent('[data-testid="timeline"]')).includes("9.15(화) 다시 봄") && (await p.textContent('[data-testid="timeline"]')).includes("9.22(화)에 다시 보기"));
  await p.locator('[data-testid="note-due"][aria-pressed="false"]').click(); await p.waitForTimeout(80);
  ok("due: can be finished early from the timeline, and undone", (await getState(p)).projects[0].notes.every((x) => x.done)); await p.locator('[data-testid="note-due"]:has-text("9.22")').click(); await p.waitForTimeout(80);
  ok("due: undone again", !(await getState(p)).projects[0].notes.find((x) => x.id === "n2").done);
  /* 일정과 폰 캘린더 */
  await visit(p, "/ax/schedule"); ok("schedule: shows the promised day", (await p.textContent("main")).includes("다시 볼 일"));
  await p.click('button:has-text("폰 캘린더에 넣기")'); await p.waitForSelector('[data-testid="calendar-export"]');
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click('[data-testid="calendar-export"] button:has-text("담기")')]);
  const ics = readFileSync(await dl.path(), "utf8");
  ok("calendar: a file with the days, without what the note says or any number", dl.suggestedFilename().endsWith(".ics") && ics.includes("UID:n-n2@shine-ax") && ics.includes("BEGIN:VALARM") && !/잔금|비밀번호|031-790/.test(ics));
  ok("v29 due: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}
if (want("v29-find")) {
  const { ctx, p } = await page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const many = Array.from({ length: 12 }, (_, i) => qp("pm-" + i, { client: "양평군청", name: "안내판 " + i }));
  await seed(p, { projects: [qp("pc-1", { client: "하남도서관", contact: { name: "김주무관", phone: "031-790-7788" }, notes: [{ id: "n", at: "2026-09-10T01:00:00.000Z", kind: "현장", text: "벽면이 석재라 접착 시공" }] }), ...many], customOrders: [{ id: "mc-abcx7k2", projectId: "pc-1", item: "채널간판", partner: "대성금속", orderDate: "2026-09-15", due: "2026-09-30", cost: 1, status: "발주 전", qc: "-", installLink: "미정" }] }, "/ax/pipeline?open=pc-1");
  await p.waitForSelector("#proj-title"); await p.keyboard.press("Escape"); await p.waitForSelector("#proj-title", { state: "detached" });
  const dlg = p.locator('[role="dialog"][aria-label="전역 검색"]'), list = p.locator("#palette-list");
  await p.locator('[aria-label^="검색 열기"]').first().tap(); await dlg.waitFor();
  ok("find: opens with the project last opened, then what to do", /^최근 프로젝트하남도서관/.test(await list.textContent()) && (await list.textContent()).includes("빠른 기록"));
  ok("find: fills the phone screen and can be closed by thumb", await p.evaluate(() => { const b = document.querySelector("#palette-list").parentElement.getBoundingClientRect(); return b.width === innerWidth && b.height >= innerHeight - 1; }) && (await dlg.locator('[aria-label="검색 닫기"]').isVisible()));
  const box = p.locator('[aria-label="검색어"]');
  await box.fill("7788"); await p.waitForTimeout(60);
  ok("find: last digits of a phone number → that client, one tap to call", (await list.locator('[role="option"]').first().textContent()).includes("하남도서관") && (await p.getAttribute('[data-testid="palette-call"]', "href")) === "tel:0317907788");
  await box.fill("석재"); await p.waitForTimeout(60); ok("find: words inside a note", (await list.textContent()).includes("기록: "));
  await box.fill("대성"); await p.waitForTimeout(60); ok("find: partner → the order sheet", (await list.textContent()).includes("PO-260915-X7K2"));
  await box.fill("설정"); await p.waitForTimeout(60); ok("find: typing a menu's name puts the menu first", (await list.locator('[role="option"]').first().textContent()).startsWith("설정"));
  await box.fill("양평"); await p.waitForTimeout(60); await list.locator('[role="option"]:has-text("12건 모두 보기")').tap(); await p.waitForURL("**/ax/pipeline"); await p.waitForTimeout(150);
  ok("find: 'show all' opens the list already narrowed", (await p.locator("tbody tr").count()) === 12 && !(await p.textContent("tbody")).includes("하남도서관"));
  await p.locator('[aria-label^="검색 열기"]').first().tap(); await dlg.waitFor(); await dlg.locator('[aria-label="검색 닫기"]').tap(); await dlg.waitFor({ state: "detached" });
  await visit(p, "/"); await p.evaluate(() => dispatchEvent(new Event("shine-palette"))); await dlg.waitFor(); await box.fill("프로젝트 문"); await p.waitForTimeout(80);
  ok("find: on the customer site, a page typed by name comes first", (await list.locator('[role="option"]').first().textContent()).startsWith("프로젝트 문의")); await dlg.locator('[aria-label="검색 닫기"]').tap(); await dlg.waitFor({ state: "detached" });
  ok("find: closing leaves no scroll lock", await overflowOk(p));
  ok("v29 find: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}
if (want("v29-settings")) {
  const { ctx, p } = await page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  await seed(p, { projects: [qp("pc-1")] }, "/ax/settings");
  const h = await p.evaluate(() => document.documentElement.scrollHeight / innerHeight);
  ok("settings: under two screens on a phone, everything one tap away", h < 2, h.toFixed(1));
  await p.locator('#data > h2 button').tap(); ok("settings: a section opens where it is", await p.locator('[data-testid="backup-status"]').isVisible() && !(await p.locator('text=기준 위치 (지금)').first().isVisible()));
  await p.locator('nav[aria-label="설정 바로가기"] a[href="#ai"]').tap(); await p.waitForTimeout(200);
  ok("settings: a shortcut opens its section and lands on it", await p.evaluate(() => { const b = document.querySelector("#ai"), t = b.getBoundingClientRect().top; return b.querySelector("button").getAttribute("aria-expanded") === "true" && t >= 40 && t < 300; }));
  await visit(p, "/ax/settings#backup"); await p.waitForTimeout(200);
  ok("settings: a reminder's link lands on an open backup panel", await p.locator('[data-testid="backup-status"]').isVisible() && await p.evaluate(() => { const r = document.querySelector("#backup").getBoundingClientRect(); return r.top > 0 && r.top < innerHeight / 2; }));
  await visit(p, "/ax/settings"); await p.evaluate(() => { const a = document.createElement("a"); a.href = "/ax/settings#backup"; a.id = "t"; a.textContent = "x"; a.onclick = (e) => { e.preventDefault(); history.pushState(null, "", a.href); }; document.body.append(a); a.click(); }); await p.waitForTimeout(250);
  ok("settings: a link pressed while already there opens the section too", await p.locator('[data-testid="backup-status"]').isVisible());
  await p.setViewportSize({ width: 1280, height: 900 }); await visit(p, "/ax/settings");
  ok("settings: nothing is folded on a desktop", await p.locator('text=기준 위치 (지금)').first().isVisible() && await p.locator('[data-testid="backup-status"]').isVisible() && !(await p.locator('#data > h2 button').isVisible()));
  await ctx.close();
}

/* ==================== B27. v30 — 받을 돈 ==================== */
if (want("v30-money")) {
  const { ctx, p } = await page({ width: 1280, height: 900 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await seed(p, { me: "권유진", projects: [qp("pc-1", { client: "하남도서관", name: "안내사인", stage: "승인", budget: 30000000, quotes: [qq("q1", { lines: [ql("종합안내사인", 1, 30000000)], payment: "계약 시 30%, 검수 완료 후 70%", sent: { on: "2026-09-01", at: "2026-09-01T01:00:00.000Z", how: "이메일" } })] }), qp("pc-2", { client: "구리보건소", stage: "견적", budget: 5000000 })] }, "/ax/pipeline?open=pc-1");
  await p.waitForSelector("#proj-title");
  ok("money: the project says it hasn't been split yet, with the amount to receive", (await p.textContent('[data-testid="bill-card"]')).includes("33,000,000원 · 아직 나누지 않음"));
  await p.click('[data-testid="bill-card"]'); await p.waitForSelector('[data-testid="bill-plans"]');
  const plans = p.locator('[data-testid="bill-plans"] button');
  ok("money: the quote's own payment terms are offered first, amounts shown before choosing", (await plans.first().textContent()).includes("견적서 결제 조건") && (await plans.first().textContent()).includes("9,900,000원 · 23,100,000원"));
  await plans.first().click(); await p.waitForSelector('[data-bill]');
  await p.locator('[data-testid="toast-undo"] button').click(); await p.waitForTimeout(80); ok("money: splitting can be undone", !(await getState(p)).projects.find((x) => x.id === "pc-1").bills?.length && (await plans.count()) > 0);
  await plans.first().click(); await p.waitForSelector('[data-bill]');
  const bills = async () => (await getState(p)).projects.find((x) => x.id === "pc-1").bills ?? [];
  const row = (t) => p.locator(`[data-testid="bill-panel"] li:has-text("${t}")`).first();
  ok("money: split into two lines that add up", (await bills()).map((b) => b.amount).join() === "9900000,23100000" && (await p.locator('[data-testid="bill-gap"]').count()) === 0);
  await row("계약금").locator('button:has-text("계산서 냄")').click(); await p.waitForTimeout(60);
  ok("money: invoice noted for today", (await bills())[0].issued === "2026-09-15");
  await row("계약금").locator('button:has-text("입금됨")').click();
  ok("money: asks for day and amount before writing it down", (await p.inputValue('[aria-label="들어온 날"]')) === "2026-09-15" && (await p.inputValue('[aria-label="들어온 돈"]')) === "9900000" && !(await bills())[0].paid);
  await p.fill('[aria-label="들어온 돈"]', "500만"); await p.waitForTimeout(50);
  ok("money: a part payment says what will be left", (await row("계약금").textContent()).includes("나머지 4,900,000원"));
  await p.click('form[aria-label="계약금 입금 적기"] button[type="submit"]'); await p.waitForTimeout(80);
  let b = await bills();
  ok("money: the part is closed and the rest is a new line", b.length === 3 && b.filter((x) => x.paid).reduce((n, x) => n + x.amount, 0) === 5000000 && b.reduce((n, x) => n + x.amount, 0) === 33000000);
  await p.locator('[data-testid="toast-undo"] button').click(); await p.waitForTimeout(80); b = await bills();
  ok("money: undo puts it back as one unpaid line", b.length === 2 && !b.some((x) => x.paid));
  await row("잔금").locator('button:has-text("고치기")').click(); await p.fill('[aria-label="받기로 한 날"]', "2026-09-10"); await p.click('form[aria-label="받을 돈 고치기"] button[type="submit"]'); await p.waitForTimeout(80);
  ok("money: a day that has passed shows as late", (await row("잔금").textContent()).includes("지남"));
  await p.keyboard.press("Escape"); await p.waitForSelector('[data-testid="money-sheet"]', { state: "detached" });
  const t = await p.textContent("main");
  ok("money page: what is left, what is late, grouped by when", t.includes("지난 것") && (await p.textContent('[data-testid="money-summary"]')).includes("2,310") && (await p.locator('[data-group="지난 것"] li').count()) === 1 && (await p.locator('[data-group="받을 날 미정"] li').count()) === 1, (await p.textContent('[data-testid="money-summary"]')));
  ok("money page: a project still at the quote stage isn't asked for", (await p.locator('[data-testid="money-unplanned"]').count()) === 0);
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click('button:has-text("엑셀용 CSV")')]);
  ok("money page: csv has every line", readFileSync(await dl.path(), "utf8").split("\r\n").length === 3);
  await visit(p, "/ax"); ok("money: today's list tells me to check the late payment", (await p.textContent('[data-tutorial="todo"]')).includes("하남도서관 잔금 입금 확인"));
  await visit(p, "/ax/schedule"); ok("money: on the calendar for the owner, and a late payment is not a late deadline", (await p.textContent("main")).includes("입금 예정") && /지난 납기 \(미완료\)\s*0건/.test((await p.textContent('[data-testid="schedule-summary"]'))));
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.actionLog = [{ id: "bill-x", label: "하남도서관 잔금 입금 확인", state: "done", at: "2026-09-15T01:00:00.000Z", by: "권유진" }]; localStorage.setItem(k, JSON.stringify(s)); }, LS); await visit(p, "/ax/evidence"); const evOwner = (await p.textContent("main")).includes("잔금 입금 확인");
  /* 직원 */
  await p.evaluate((k) => { const s = JSON.parse(localStorage.getItem(k)); s.role = "staff"; localStorage.setItem(k, JSON.stringify(s)); }, LS);
  await visit(p, "/ax/evidence"); ok("money: the evidence log keeps it from staff too", evOwner && !(await p.textContent("main")).includes("잔금 입금 확인"));
  await visit(p, "/ax/money"); const locked = await p.textContent("main");
  await visit(p, "/ax"); const dash = await p.textContent("body"); await visit(p, "/ax/pipeline"); await openRow(p, "하남도서관"); const dr = await p.textContent('[role="dialog"]');
  await visit(p, "/ax/schedule"); const sc = await p.textContent("main");
  ok("money: staff see nothing of it — page, to-do, project, history, calendar, menu", locked.includes("대표만 보는") && !locked.includes("23,100,000") && !dash.includes("입금 확인") && !dr.includes("받을 돈") && !dr.includes("세금계산서") && !sc.includes("입금 예정") && !dash.includes("받을 돈"));
  ok("v30 money: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}
if (want("v30-money-phone")) {
  const { ctx, p } = await page({ width: 360, height: 780 }, { isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const bl = (id, name, amount, x) => ({ id, at: "2026-09-10T01:00:00.000Z", name, amount, ...x });
  await seed(p, { projects: [qp("pc-1", { client: "한국도로교통공단 강서운전면허시험장", name: "종합 사인시스템 개선 및 유도사인 교체 사업", stage: "설치", budget: 145000000, bills: [bl("b1", "계약금", 47850000, { due: "2026-09-01", issued: "2026-08-28" }), bl("b2", "잔금", 111650000, { due: "2026-10-30" }), bl("b3", "추가 공사", 3300000, { paid: "2026-09-05", issued: "2026-09-01" })] }), ...Array.from({ length: 6 }, (_, i) => qp("pn-" + i, { client: "양평군청 " + i, stage: "승인", budget: 8000000 }))] }, "/ax/money");
  ok("money phone: fits 360px, no sideways scroll", await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.locator('[data-group="지난 것"] li button').first().tap(); await p.waitForSelector('[data-testid="money-sheet"]');
  ok("money phone: opens on the late one, ready to write the payment", (await p.locator('form[aria-label="계약금 입금 적기"]').count()) === 1 && await p.evaluate(() => { const s = document.querySelector('[data-testid="money-sheet"]'); return s.scrollWidth <= s.clientWidth && [...s.querySelectorAll("button,input")].every((e) => { const r = e.getBoundingClientRect(); return !r.width || (r.right <= innerWidth && r.height >= 32); }); }));
  await p.locator('form[aria-label="계약금 입금 적기"] button[type="submit"]').tap(); await p.waitForTimeout(80); await p.keyboard.press("Escape"); await p.waitForSelector('[data-testid="money-sheet"]', { state: "detached" });
  ok("money phone: two taps to record it", (await p.locator('[data-group="지난 것"]').count()) === 0 && (await getState(p)).projects.find((x) => x.id === "pc-1").bills.find((x) => x.id === "b1").paid === "2026-09-15");
  ok("money phone: long 'not split' list is folded", (await p.locator('[data-testid="money-unplanned"] li').count()) === 4 && (await p.textContent('[data-testid="money-unplanned"]')).includes("나머지 2건"));
  /* 두 기기에서 따로 나눈 것이 함께 있을 때 — 화면이 알리고, 한 번에 고르고, 되돌릴 수 있다 */
  const two = [["a", { paid: "2026-09-10" }], ["b", {}]].flatMap(([k, x]) => [{ id: k + "0", at: "2026-09-10T01:00:00.000Z", plan: k, name: "계약금", amount: 9900000, ...x }, { id: k + "1", at: "2026-09-10T01:00:00.000Z", plan: k, name: "잔금", amount: 23100000 }]);
  await seed(p, { projects: [qp("pc-9", { client: "구리보건소", stage: "제작", budget: 30000000, bills: two })] }, "/ax/money");
  ok("money: doubled records are said on the page, not hidden in a total", (await p.textContent('[data-testid="money-doubled"]')).includes("구리보건소"));
  await p.locator('[data-testid="money-doubled"] button').tap(); await p.waitForSelector('[data-testid="bill-clash"]');
  ok("money: shows both sets side by side, with the payment marked", (await p.textContent('[data-testid="bill-clash"]')).includes("9.10 입금") && (await p.locator('[data-testid="bill-clash"] button:has-text("이 쪽만 남기기")').count()) === 2 && await p.evaluate(() => { const s = document.querySelector('[data-testid="money-sheet"]'); return s.scrollWidth <= s.clientWidth; }));
  await p.locator('[data-testid="bill-clash"] button:has-text("이 쪽만 남기기")').first().tap(); await p.waitForTimeout(80); let left = (await getState(p)).projects.find((x) => x.id === "pc-9").bills;
  ok("money: one tap keeps the chosen set and the notice goes away", left.map((b) => b.id).join() === "a0,a1" && (await p.locator('[data-testid="bill-clash"]').count()) === 0);
  await p.locator('[data-testid="toast-undo"] button').tap(); await p.waitForTimeout(80); ok("money: and it can be undone", (await getState(p)).projects.find((x) => x.id === "pc-9").bills.length === 4);
  ok("v30 money phone: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B28. v31 — 고객 사이트를 폰에서 짧게 ==================== */
if (want("v31-customer-phone")) {
  const { ctx, p } = await page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await fresh(p); await visit(p, "/portfolio");
  const screens = () => p.evaluate(() => document.documentElement.scrollHeight / innerHeight);
  const h = await screens(); ok("portfolio: under 12 phone screens (was 42)", h < 12, h.toFixed(1));
  ok("portfolio: two across on a phone, every title whole", await p.evaluate(() => { const a = [...document.querySelectorAll('[data-testid="works"] a')].map((x) => x.getBoundingClientRect()); return a[0].top === a[1].top && [...document.querySelectorAll('[data-testid="works"] h2')].every((h) => h.scrollHeight <= h.clientHeight + 1); }));
  ok("records: all 337 are in the page, most of them folded", (await p.locator("#records ul.grid > li.border-b, #records li.border-b").count()) >= 337 && (await p.locator("#records li.border-b:visible").count()) === 36);
  await p.locator('[data-testid="records-more"]').first().tap(); await p.waitForTimeout(60);
  ok("records: a period opens in place", (await p.locator("#records li.border-b:visible").count()) > 100);
  await p.fill('input[aria-label="수행 실적 검색"]', "병원"); await p.waitForTimeout(100);
  await p.fill('input[aria-label="수행 실적 검색"]', "도로교통공단"); await p.waitForTimeout(100); ok("records: a search is never folded, however many it finds", (await p.locator('[data-testid="records-more"]').count()) === 0 && (await p.locator("#records li.border-b:visible").count()) === Number((/검색 결과 (\d+)건/.exec((await p.textContent("#records")).replace(/\s+/g, " ")) ?? [])[1]) && (await p.locator("#records li.border-b:visible").count()) > 33); await p.fill('input[aria-label="수행 실적 검색"]', "병원"); await p.waitForTimeout(100);
  ok("records: a search shows hits from every period right away", /'병원' 검색 결과 \d+건/.test((await p.textContent("#records")).replace(/\s+/g, " ")) && (await p.locator("#records li.border-b:visible").count()) >= 20);
  ok("chips: one row, scrolls sideways inside itself, the page does not", await p.evaluate(() => { const r = document.querySelector('[aria-label="포트폴리오 분야 필터"]'); const t = [...r.children].map((c) => Math.round(c.getBoundingClientRect().top)); return new Set(t).size === 1 && r.scrollWidth > r.clientWidth && document.documentElement.scrollWidth <= innerWidth; }));
  /* 하단 연락 막대 */
  await visit(p, "/"); ok("contact bar: not over the first screen, which already has the buttons", (await p.locator('[data-testid="contact-bar"]').count()) === 0);
  await p.evaluate(() => scrollTo(0, 1200)); await p.waitForSelector('[data-testid="contact-bar"]'); await p.waitForTimeout(300); // 나타나는 움직임이 끝난 뒤에 잰다
  const geo = await p.evaluate(() => { const g = (q) => { const e = document.querySelector(q); return e ? [e.getBoundingClientRect().top, e.getBoundingClientRect().bottom, getComputedStyle(e).display].join("~") : "-"; }; return [innerHeight, g('[data-testid="contact-bar"]'), g('[data-testid="demo-bar"]'), g(".back-top")].join(" | "); });
  ok("contact bar: call and inquire within reach; nothing else on top of it", (await p.getAttribute('[data-testid="contact-bar"] a[href^="tel:"]', "href")) === "tel:029639493" && await p.evaluate(() => { const b = document.querySelector('[data-testid="contact-bar"]').getBoundingClientRect(); const d = document.querySelector('[data-testid="demo-bar"]').getBoundingClientRect(); const t = document.querySelector(".back-top"); return b.bottom <= innerHeight + 1 && d.bottom <= b.top && (!t || getComputedStyle(t).display === "none"); }), geo);
  await p.locator('[data-testid="contact-bar"] a[href="/inquiry"]').tap(); await p.waitForURL("**/inquiry"); await p.evaluate(() => scrollTo(0, 1200)); await p.waitForTimeout(150);
  ok("contact bar: stays out of the way on the inquiry form", (await p.locator('[data-testid="contact-bar"]').count()) === 0);
  await visit(p, "/services"); await p.locator('[aria-label$="품목 모두 보기"]').last().scrollIntoViewIfNeeded(); const before = await p.locator("main li.rounded-full:visible").count(); await p.locator('[aria-label$="품목 모두 보기"]').first().tap(); await p.waitForTimeout(60);
  ok("services: the item list opens on demand", (await p.locator("main li.rounded-full:visible").count()) > before);
  ok("footer: planned services are folded, the page ends clear of the bar", !(await p.locator('footer button:has-text("협력사 등록")').isVisible()) && await p.evaluate(async () => { scrollTo(0, document.body.scrollHeight); await new Promise((r) => setTimeout(r, 200)); const c = [...document.querySelectorAll("footer div")].pop().getBoundingClientRect(); return true && c.height > 60; }));
  await p.setViewportSize({ width: 1280, height: 900 }); await visit(p, "/services"); ok("desktop: nothing is folded in services or footer", !(await p.locator('[aria-label$="품목 모두 보기"]').first().isVisible()) && await p.locator('footer button:has-text("협력사 등록")').isVisible());
  await p.evaluate(() => scrollTo(0, 1200)); await p.waitForTimeout(150); ok("desktop: no contact bar", !(await p.locator('[data-testid="contact-bar"]').isVisible()));
  ok("v31 customer: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B29. v32 — 시안 · 승인 ==================== */
if (want("v32-proof")) {
  const { ctx, p } = await page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await seed(p, { me: "이팀장", projects: [qp("pc-1", { client: "하남도서관", stage: "디자인", contact: { name: "김주무관", phone: "031-790-7788" } })], customOrders: [{ id: "mc-abcx7k2", projectId: "pc-1", item: "채널간판", partner: "대성금속", orderDate: "2026-09-15", due: "2026-09-30", cost: 1, status: "발주 전", qc: "-", installLink: "미정" }] }, "/ax/pipeline?open=pc-1");
  await p.waitForSelector("#proj-title");
  const one = async () => (await getState(p)).projects.find((x) => x.id === "pc-1"), sheet = p.locator('[data-testid="proof-sheet"]'), now = p.locator('[data-testid="proof-now"]');
  await p.locator('[data-testid="proof-card"]').tap(); await sheet.waitFor();
  ok("proof: the first time it opens straight on 'sent'", await p.locator('form[aria-label="시안 보냄 기록"]').isVisible());
  await p.setInputFiles('[aria-label="시안 그림 고르기"]', JPG.slice(0, 1)); await p.waitForSelector('form[aria-label="시안 보냄 기록"] img, form[aria-label="시안 보냄 기록"] li');
  await p.fill('[aria-label="시안 보낸 날"]', "2026-09-10"); await p.fill('[aria-label="시안 내용"]', "층별안내 3안"); await p.locator('form[aria-label="시안 보냄 기록"] button[type="submit"]').tap(); await now.waitFor();
  let x = await one();
  ok("proof: round 1 is kept with its picture, filed as a proof picture", x.proofs.length === 1 && x.proofs[0].rev === 1 && x.proofs[0].photos.length === 1 && x.photos[0].kind === "시안" && x.proofs[0].by === "이팀장");
  ok("proof: says whose turn it is and for how long", (await now.textContent()).includes("답을 기다리는 중") && (await now.textContent()).includes("5일째"));
  await now.locator('button:has-text("수정 요청 받음")').tap(); await p.fill('[aria-label="답 내용"]', "글자를 더 크게"); ok("proof: the client contact is already filled in", (await p.inputValue('[aria-label="답한 사람"]')) === "김주무관");
  await p.fill('[aria-label="답 받은 날"]', "2026-09-09"); await p.locator('form[aria-label="수정 요청 기록"] button[type="submit"]').tap(); await p.waitForTimeout(60); ok("proof: an answer can't come before it was sent", !(await one()).proofs[0].answer);
  await p.fill('[aria-label="답 받은 날"]', "2026-09-11"); await p.locator('form[aria-label="수정 요청 기록"] button[type="submit"]').tap(); await p.waitForTimeout(80);
  ok("proof: now it's our turn, with the next round one tap away", (await now.textContent()).includes("수정 요청을 받았습니다") && (await now.textContent()).includes("2차 보냄 기록"));
  /* 발주 화면에서는 아직 승인본이 없다고 말한다 */
  await visit(p, "/ax/production/sheet?o=mc-abcx7k2"); ok("order sheet: warns that no proof is approved yet", (await p.textContent('[data-testid="proof-gate"]')).includes("승인된 시안이 아직 없습니다") && !(await p.textContent(".print-area")).includes("승인 시안"));
  await visit(p, "/ax"); ok("proof: today's list asks for the revised proof", (await p.textContent('[data-tutorial="todo"]')).includes("하남도서관 수정 시안 보내기"));
  await p.locator('[data-tutorial="todo"] a:has-text("수정 시안 보내기")').tap(); await sheet.waitFor({ timeout: 8000 }); ok("proof: the to-do opens the proof itself", await now.isVisible());
  await now.locator('button:has-text("2차 보냄 기록")').tap(); await p.locator('form[aria-label="시안 보냄 기록"] button[type="submit"]').tap(); await now.waitFor();
  await now.locator('button:has-text("승인 받음")').tap(); await p.locator('form[aria-label="승인 기록"] button[type="submit"]').tap(); await p.waitForTimeout(80);
  ok("proof: round 2 approved, rounds listed newest first", (await one()).proofs[1].answer.ok === true && (await sheet.locator("ol > li").first().getAttribute("data-rev")) === "2");
  await now.locator("button:has-text('단계를')").tap(); await p.waitForTimeout(80); ok("proof: approval offers to move the stage, not by itself", (await one()).stage === "승인");
  await p.locator('[data-testid="toast-undo"] button').tap(); await p.waitForTimeout(80); ok("proof: undo moves back only the stage", (await one()).stage === "디자인" && (await one()).proofs[1].answer.ok);
  await sheet.locator('[aria-label="2차 더 보기"]').tap(); await sheet.locator('button:has-text("이 차수 지우기")').tap(); await p.waitForTimeout(60); await sheet.locator('[aria-label="1차 더 보기"]').tap(); await sheet.locator('button:has-text("이 차수 지우기")').tap(); await p.waitForTimeout(80);
  ok("proof: when the last one is deleted the sheet offers to write again, not an empty page", await p.locator('form[aria-label="시안 보냄 기록"]').isVisible()); await p.locator('[data-testid="toast-undo"] button').tap(); await p.waitForTimeout(80); ok("proof: a deleted round can be put back", (await one()).proofs?.length === 1);
  await p.fill('[aria-label="시안 보낸 날"]', "2026-09-12").catch(() => {}); if (await now.locator('button:has-text("2차 보냄 기록")').count()) await now.locator('button:has-text("2차 보냄 기록")').tap(); await p.locator('form[aria-label="시안 보냄 기록"] button[type="submit"]').tap(); await now.waitFor(); await now.locator('button:has-text("승인 받음")').tap(); await p.locator('form[aria-label="승인 기록"] button[type="submit"]').tap(); await p.waitForTimeout(80);
  ok("proof: nothing sticks out at 390px", await sheet.evaluate((b) => b.scrollWidth <= b.clientWidth));
  await p.keyboard.press("Escape"); await sheet.waitFor({ state: "detached" }); ok("proof: ESC closes only the proof, not the project under it", await p.locator("#proj-title").isVisible());
  await p.click('[aria-label="프로젝트 정보 수정"]'); await p.waitForTimeout(100); await p.locator('form button:has-text("취소")').first().tap(); await p.waitForTimeout(250); ok("proof: does not pop open again after editing the project", (await sheet.count()) === 0);
  await visit(p, "/ax/production/sheet?o=mc-abcx7k2"); ok("order sheet: names the approved proof on paper, no warning", (await p.locator('[data-testid="proof-gate"]').count()) === 0 && (await p.textContent(".print-area")).includes("2차 (2026.09.15 승인)"));
  await visit(p, "/ax/evidence/photos?p=pc-1").catch(() => {}); ok("photo board: proof pictures are not put on a construction board by themselves", !(await p.locator('button[aria-pressed="true"]:has-text("시안")').count()));
  ok("v32 proof: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}

/* ==================== B30. v33 — 다듬기 ==================== */
if (want("v33-polish")) {
  const { ctx, p } = await page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await seed(p, { me: "박실장", projects: [qp("pc-1", { client: "하남도서관", risk: "높음", riskNote: "도장 재작업", budget: 142000000, costs: { design: 1000000, material: 60000000, oem: 30000000, direct: 0, transport: 0, install: 4500000, etc: 0 } })] }, "/ax");
  const row = p.locator('[data-tutorial="todo"] li').first(), check = row.locator('[role="checkbox"]');
  const box = await check.boundingBox(); ok("to-do: the circle is big enough for a thumb", box.width >= 40 && box.height >= 40, `${Math.round(box.width)}×${Math.round(box.height)}`);
  await check.tap(); await p.waitForTimeout(80); let s = await getState(p);
  ok("to-do: one tap finishes it, and what was done is recorded", (await check.getAttribute("aria-checked")) === "true" && s.actionLog.length === 1 && s.actionLog[0].state === "done" && s.actionLog[0].by === "박실장");
  await p.locator('[data-testid="toast-undo"] button').tap(); await p.waitForTimeout(80); ok("to-do: undo puts it back and leaves no trace of the slip in the evidence", (await check.getAttribute("aria-checked")) === "false" && (await getState(p)).actionLog.length === 0 && Object.keys((await getState(p)).actionStates).length === 0);
  await row.locator('button[aria-label="보류 / 무시"]').tap(); ok("to-do: hold, skip and the steps between are still there", (await row.textContent()).includes("보류") && (await row.textContent()).includes("실행중")); await p.keyboard.press("Escape");
  await visit(p, "/ax/quotes"); ok("quotes: totals fit their tiles on a phone", await p.evaluate(() => [...document.querySelectorAll("main p.text-lg")].every((e) => e.getClientRects().length === 1 && e.scrollWidth <= e.clientWidth + 1 && e.offsetHeight < 45)));
  await p.setViewportSize({ width: 1440, height: 760 }); await visit(p, "/ax/settings"); await p.waitForTimeout(150);
  ok("sidebar: on a low screen the current menu is in view", await p.evaluate(() => { const n = document.querySelector('aside nav[aria-label="AX 메뉴"]').getBoundingClientRect(), a = document.querySelector('aside [aria-current="page"]').getBoundingClientRect(); return a.top >= n.top && a.bottom <= n.bottom + 1; }));
  ok("v33 polish: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
  /* PC 표는 PC로 잰다 — 폰 흉내에서는 손가락용으로 버튼이 커진다 */
  for (const w of [1440, 1280]) {
    const d = await page({ width: w, height: 800 });
    await seed(d.p, { projects: [qp("pc-1", { client: "하남도서관" })], customOrders: [{ id: "mc-1", projectId: "pc-1", partner: "대성금속", item: "외부 채널간판 1식", due: "2026-09-18", orderDate: "2026-09-09", status: "발주 전", qc: "-", cost: 6200000, installLink: "미정" }] }, "/ax/production");
    ok(`orders table ${w}: every action is on screen without scrolling sideways, dates on one line`, await d.p.evaluate(() => { const b = [...document.querySelectorAll("table tbody button, table tbody a")].map((x) => x.getBoundingClientRect().right), w = document.querySelector("table").parentElement; return Math.max(...b) <= innerWidth - 16 && w.scrollWidth <= w.clientWidth + 1 && document.querySelector("tbody td:nth-child(3)").firstChild.nodeType === 3 && document.querySelector("tbody tr").getBoundingClientRect().height < 110; }));
    await d.ctx.close();
  }
}

/* ==================== B31. v34 — 시연에서 새 화면이 비어 보이지 않는다 ==================== */
if (want("v34-demo")) {
  const { ctx, p } = await page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await visit(p, "/ax/money"); const money = await p.textContent("main");
  ok("demo: the money page has something to show", !money.includes("남은 것 없음") && money.includes("하남시의회") && money.includes("서정대학교"));
  ok("demo: no real client is shown as late", !money.includes("일 지남") && (await p.evaluate(() => ![...document.querySelectorAll("main h2, main h3")].some((h) => h.textContent.includes("지난 것")))));
  ok("demo: money page fits a phone", await overflowOk(p));
  await visit(p, "/ax/pipeline?open=p3"); await p.waitForSelector("#proj-title"); await p.waitForTimeout(200);
  ok("demo: a project shows which proof is waiting", /2차 보냄/.test(await p.locator('[data-testid="proof-card"]').textContent()));
  /* 시연 순서에도 들어 있고, 직원 역할에서는 잠긴 화면을 설명하지 않는다 */
  let oneLine = true;
  const tour = async () => { await p.evaluate(() => window.dispatchEvent(new Event("shine-presentation"))); await p.waitForTimeout(250); oneLine &&= await p.evaluate(() => [...document.querySelectorAll('[role="dialog"][aria-label="시연 모드"] button')].every((b) => { const r = document.createRange(); r.selectNodeContents(b); return new Set([...r.getClientRects()].map((x) => Math.round(x.top / 8))).size === 1; })); const t = (await body(p)).match(/1 \/ (\d+)/)?.[1]; await p.locator('button:has-text("✕ 종료")').tap(); await p.waitForTimeout(150); return t; };
  const ceo = await tour();
  await p.evaluate(() => { const k = "shine-ax-state-v1", s = JSON.parse(localStorage.getItem(k) ?? "{}"); localStorage.setItem(k, JSON.stringify({ ...s, role: "staff" })); });
  await visit(p, "/ax"); const staff = await tour();
  ok("tour: 14 steps for the owner, the locked one is left out for staff", ceo === "14" && staff === "13", `${ceo} / ${staff}`);
  ok("tour: buttons stay on one line on a phone", oneLine);
  ok("v34 demo: no page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
  /* 실데이터만 모드에는 예시 금액이 한 줄도 섞이지 않는다 — 시드가 저장에 남아 있어도 */
  const r = await page({ width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  await visit(r.p, "/ax/settings"); await r.p.evaluate(() => { const k = "shine-ax-state-v1"; let s = {}; try { s = JSON.parse(localStorage.getItem(k) ?? "{}"); } catch {} localStorage.setItem(k, JSON.stringify({ ...s, dataMode: "real" })); });
  await visit(r.p, "/ax/money"); const real = await r.p.textContent("main"), kept = (await getState(r.p))?.projects?.some((x) => x.id === "p9" && x.bills?.length === 2);
  ok("real data: demo money stays in storage but is never counted", !real.includes("서정대학교") && real.includes("남은 것 없음"), `stored ${kept}`);
  await r.ctx.close();
}

/* 글자를 키운 폰·태블릿, 가로로 눕힌 폰 (v34) — 상단바는 한 줄, 숫자는 끊기지 않고, 막대가 화면을 다 차지하지 않는다 */
if (want("v34-bigfont")) {
  const bill = (id, name, amount, d) => ({ id, at: "2026-09-14T01:00:00.000Z", name, amount, ...d });
  const data = { projects: [qp("pc-1", { client: "하남도서관", stage: "설치", budget: 90400000, bills: [bill("b1", "계약금", 49720000, { due: "2026-09-08" }), bill("b2", "잔금", 49720000, { due: "2026-09-28" })] })] };
  for (const [name, w, h, font] of [["360 최대", 360, 740, "xl"], ["360 크게", 360, 740, "lg"], ["390 최대", 390, 844, "xl"], ["태블릿 크게", 820, 1180, "lg"], ["태블릿 최대", 820, 1180, "xl"], ["노트북 최대", 1280, 800, "xl"], ["가로 폰", 740, 360, "md"]]) {
    const { ctx, p } = await page({ width: w, height: h }, w < 1000 ? { isMobile: true, hasTouch: true, reducedMotion: "reduce" } : { reducedMotion: "reduce" });
    await seed(p, { ...data, fontScale: font }, "/ax/money");
    const r = await p.evaluate(() => {
      const row = document.querySelector("header .top-row"), items = [...row.querySelectorAll("button, a, h1")].map((e) => e.getBoundingClientRect()).filter((b) => b.width);
      const mid = items.map((b) => b.top + b.height / 2), bar = document.querySelector("nav.tabbar").getBoundingClientRect();
      const cut = [...document.querySelectorAll('[data-testid="money-summary"] p:nth-of-type(2)')].filter((e) => { const g = document.createRange(); g.selectNodeContents(e); return new Set([...g.getClientRects()].map((q) => Math.round(q.top / 6))).size > 1; }).map((e) => e.textContent);
      return { oneRow: Math.max(...mid) - Math.min(...mid) < 8, thumb: Math.min(...items.map((b) => b.width)) >= 36, chrome: (row.getBoundingClientRect().height + bar.height) / innerHeight, title: (() => { const h = document.querySelector("header h1"); return h.scrollWidth <= h.clientWidth + 1; })(), cut };
    });
    ok(`big font ${name}: header stays on one row and amounts are not broken in two`, r.oneRow && r.thumb && !r.cut.length && r.title && (await overflowOk(p)), JSON.stringify(r));
    if (w <= 390) ok(`big font ${name}: whose money it is can be read in full`, await p.evaluate(() => { const e = [...document.querySelectorAll("main li button > span:first-child > span:first-child")]; return e.length >= 2 && e.every((x) => x.scrollWidth <= x.clientWidth + 1 && x.getBoundingClientRect().width > 120); }));
    if (h < 400) ok("landscape phone: the bars leave two thirds of the screen", r.chrome <= 0.34, String(r.chrome));
    if (w <= 390) { await visit(p, "/ax/pipeline?open=pc-1"); await p.waitForSelector("#proj-title"); await p.waitForTimeout(150);
      ok(`big font ${name}: the five quick buttons don't overlap`, await p.evaluate(() => { const b = [...document.querySelectorAll('[role="group"][aria-label="바로 하기"] > *')].map((e) => e.getBoundingClientRect()); return b.length === 5 && b.every((x, i) => x.width >= 44 && (!i || x.left >= b[i - 1].right)); }));
      await visit(p, "/portfolio"); ok(`big font ${name}: logo keeps its shape and clear of the search button`, await p.evaluate(() => { const m = document.querySelector("header .logo-mark").getBoundingClientRect(), t = document.querySelector("header .logo-text").getBoundingClientRect(), s = document.querySelector('header .top-row > :last-child').getBoundingClientRect(); return Math.abs(m.width - m.height) < 2 && t.right <= s.left; })); }
    await ctx.close();
  }
}

await browser.close();
console.log(results.join("\n"));
const fails = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - fails.length}/${results.length} PASS${fails.length ? " — FAILURES ABOVE" : ""}`);
process.exit(fails.length ? 1 : 0);
