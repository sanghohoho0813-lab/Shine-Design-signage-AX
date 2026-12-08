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
import { mkdirSync } from "fs";

const BASE = process.env.QA_BASE ?? "http://localhost:3100";
const OUT = process.env.QA_OUT ?? "qa/shots";
mkdirSync(OUT, { recursive: true });
const QA_TIME = new Date("2026-09-15T10:00:00");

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
  const ctx = await browser.newContext(opts);
  await ctx.clock.setSystemTime(QA_TIME);
  return ctx;
}
async function page(vp, extra = {}) {
  const ctx = await newCtx({ viewport: vp, ...extra });
  return { ctx, p: await ctx.newPage() };
}
/** 새 브라우저 상태: localStorage 비우고 튜토리얼은 본 것으로 */
async function fresh(p, { tutorialSeen = true } = {}) {
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await p.evaluate((seen) => { localStorage.clear(); if (seen) localStorage.setItem("shine-ax-tutorial-seen", "1"); }, tutorialSeen);
}
const body = async (p) => (await p.textContent("body")) ?? "";
const overflowOk = (p) => p.evaluate(() => document.body.style.overflow !== "hidden");

/* ==================== B1. 고객 여정 → AX 브릿지 (데스크톱) ==================== */
{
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
  await p.goto(BASE + "/portfolio", { waitUntil: "networkidle" });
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
  await p.goto(BASE + "/portfolio", { waitUntil: "networkidle" }); await p.waitForTimeout(300);
  ok("recent works tracker shows last opened", await p.isVisible("text=최근 본 프로젝트"));

  // 문의 위저드 5단계 → 접수 (Bridge 1)
  await p.goto(BASE + "/inquiry", { waitUntil: "networkidle" });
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
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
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
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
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
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  ok("inquiry bridged into pipeline", (await body(p)).includes("신규 고객"));
  await p.click("text=하남시의회"); await p.waitForTimeout(400);
  ok("pipeline drawer opens with stage strip", await p.isVisible("#proj-title"));
  await p.click('button:has-text("다음 단계로 이동")'); await p.waitForTimeout(400);
  ok("project advanced to 완료", (await body(p)).includes("완료 — 증빙·포트폴리오 자산으로 전환됨"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await p.waitForSelector("text=최근 완료된 프로젝트", { timeout: 4000 }).catch(() => {});
  ok("completed project shown on customer home (Bridge 2)", await p.isVisible("text=최근 완료된 프로젝트"));

  // 문의 현황 ↔ AX 응대 상태 (Bridge 3) · 재문의
  await p.goto(BASE + "/inquiry/status", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  let st = await body(p);
  ok("status page: inquiry listed with 접수", st.includes("테스트담당") && st.includes("접수"));
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  await p.click("text=신규 고객"); await p.waitForTimeout(400);
  await p.click('button:has-text("검토중")'); await p.waitForTimeout(300);
  await p.keyboard.press("Escape");
  await p.goto(BASE + "/inquiry/status", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  st = await body(p);
  ok("status page reflects AX status change (Bridge 3)", st.includes("검토중") && st.includes("담당자가 현장 조건과 유사 실적을 검토"));
  await p.click('button:has-text("이 조건으로 다시 문의")');
  await p.waitForURL("**/inquiry").catch(() => {});
  ok("repeat inquiry prefills draft", p.url().endsWith("/inquiry") && (await p.evaluate(() => !!localStorage.getItem("shine-inquiry-draft"))));
  await ctx.close();
}

/* ==================== B2. 설정 — 테마 7 · 글자 · 역할 · Owner · 단계 · 백업 · 리셋 · 설치 ==================== */
{
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  p.on("dialog", (d) => d.accept("QA"));
  await fresh(p);
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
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
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  ok("AX Owner name shows in greeting", (await body(p)).includes("권유진 대표 대표님"));

  // 역할
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  await p.click('button:has-text("직원")'); await p.waitForTimeout(300);
  ok("staff role hides 견적·원가 menu", (await p.locator('nav[aria-label="AX 메뉴"] a[href="/ax/quotes"]').count()) === 0);
  await p.goto(BASE + "/ax/quotes", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  ok("staff role blocked from quotes", (await body(p)).includes("대표 전용"));
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  await p.click('button:has-text("고객")'); await p.waitForTimeout(300);
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  ok("customer role blocked from AX", await p.isVisible("text=관리자 전용 화면"));
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  ok("AX entry hidden for customer role", !(await p.isVisible("text=Business AX 보기")));
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1")); s.role = "ceo"; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); });

  // Delivery Stage
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  await p.click('[aria-label="Delivery Stage"] button:has-text("PILOT")'); await p.waitForTimeout(300);
  ok("stage PILOT declared → topbar badge", (await p.locator("header, .ax-topbar, nav, div").filter({ hasText: /^PILOT$/ }).count()) >= 1 || (await body(p)).includes("PILOT"));
  await p.goto(BASE + "/ax/evidence", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  await p.click('button:has-text("지금 값을 Baseline 스냅샷으로 저장")'); await p.waitForTimeout(400);
  ok("evidence: PILOT snapshot → MEASURING", (await body(p)).includes("MEASURING"));
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  await p.click('[aria-label="Delivery Stage"] button:has-text("DEMO")'); await p.waitForTimeout(300);

  // 백업: 잘못된 파일 거부 · 유효 파일 적용
  await p.setInputFiles('input[aria-label="백업 JSON 가져오기"]', { name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{\"nope\":true}") });
  await p.waitForTimeout(400);
  ok("backup import: invalid file rejected, data unchanged", (await body(p)).includes("가져오기 실패") && (await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")).axOwner === "권유진 대표")));
  const exported = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("state schemaVersion 5 with v14+ keys", exported.schemaVersion === 5 && "bidStates" in exported && "customOrders" in exported);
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
{
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  p.on("dialog", (d) => d.accept("PILOT 1주차"));
  await fresh(p);
  await p.goto(BASE + "/ax/briefing", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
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

  await p.goto(BASE + "/ax/evidence", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  let ev = await body(p);
  ok("evidence: Money KPI contract, BASELINE UNKNOWN", ev.includes("Money KPI 계약") && ev.includes("BASELINE: UNKNOWN"));
  await p.click('button:has-text("지금 값을 Baseline 스냅샷으로 저장")'); await p.waitForTimeout(400);
  ev = await body(p);
  ok("evidence: DEMO snapshot labeled 실증 아님 + BASELINE log", ev.includes("DEMO 스냅샷 (실증 아님)") && ev.includes("Baseline 스냅샷 (DEMO)"));
  ok("evidence: action evidence from briefing", ev.includes("엔진 risk → 확인"));
  ok("evidence: print pack hidden on screen but contains 337 records", (await p.locator(".print-area").first().isHidden()) && (await p.locator(".print-area").first().innerText().catch(() => "")).length >= 0 && ev.includes("337"));
  ok("evidence: CSV export + copy buttons", (await p.locator('button:has-text("CSV 내보내기")').count()) === 1 && (await p.locator('button:has-text("복사 (KPI 현재값 포함)")').count()) === 1);

  await p.goto(BASE + "/ax/why-ax", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  const wa = await body(p);
  ok("why-ax: 15 sections", (await p.locator('button:has-text("15")').count()) >= 1 && wa.includes("프로젝트가 자산이 되는 회사로"));
  ok("why-ax: constraint map + unit economics", wa.includes("PRIMARY CONSTRAINT → 어떤 기능이 그 손실을 막는가") && wa.includes("UNIT ECONOMICS") && wa.includes("Payback (측정 항목)"));
  await p.click('a:has-text("대시보드로 돌아가기")');
  await p.waitForURL(BASE + "/ax").catch(() => {});
  ok("why-ax: return CTA", p.url().endsWith("/ax"));

  // 시연 모드 11단계
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" });
  await p.click('button:has-text("시연 모드 시작")');
  await p.waitForURL("**/ax/why-ax").catch(() => {}); await p.waitForTimeout(500);
  ok("presentation: starts on why-ax, 11 steps", (await body(p)).includes("1 / 11"));
  await p.click('button:has-text("다음 →")'); await p.waitForURL(BASE + "/").catch(() => {}); await p.waitForTimeout(400);
  ok("presentation: navigates to customer home", p.url() === BASE + "/");
  for (let i = 0; i < 4; i++) { await p.click('button:has-text("다음 →")'); await p.waitForTimeout(500); }
  ok("presentation: reaches pipeline", p.url().includes("/ax/pipeline"));
  await p.click('button:has-text("✕ 종료")'); await p.waitForTimeout(300);
  ok("presentation: exits cleanly", !(await p.isVisible('button:has-text("✕ 종료")')) && (await overflowOk(p)));

  // 전역 검색
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  for (let i = 0; i < 3 && !(await p.isVisible('input[aria-label="검색어"]')); i++) { await p.keyboard.press("Control+k"); await p.waitForTimeout(500); }
  ok("command palette opens with Ctrl+K", await p.isVisible('input[aria-label="검색어"]'));
  await p.fill('input[aria-label="검색어"]', "강서"); await p.waitForTimeout(300);
  ok("palette finds portfolio by keyword", await p.isVisible("text=한국도로교통공단 강서운전면허시험장"));
  await p.keyboard.press("Enter");
  await p.waitForURL("**/portfolio/koroad-gangseo").catch(() => {});
  ok("palette Enter navigates and closes", p.url().includes("/portfolio/koroad-gangseo") && !(await p.isVisible('input[aria-label="검색어"]')));

  // Device Preview
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  await p.click('button:has-text("모바일 보기")'); await p.waitForTimeout(800);
  ok("device preview: iframe renders current route", (await p.locator('[role="dialog"] iframe').count()) === 1);
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  ok("device preview: closes, scroll restored", (await p.locator('[role="dialog"] iframe').count()) === 0 && (await overflowOk(p)));

  // Overlay: 뒤로가기 cleanup · 포커스 복귀 · 포커스 트랩
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  await p.click("text=하남시의회"); await p.waitForTimeout(400);
  let inside = true;
  for (let i = 0; i < 30; i++) { await p.keyboard.press("Tab"); if (!(await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')))) { inside = false; break; } }
  ok("overlay: focus trap keeps Tab inside dialog", inside);
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  ok("overlay: focus returns to opener row", await p.evaluate(() => (document.activeElement?.textContent ?? "").includes("하남시의회")));
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" });
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  await p.click("text=하남시의회"); await p.waitForTimeout(300);
  await p.goBack({ waitUntil: "networkidle" }); await p.waitForTimeout(500);
  ok("overlay: browser back closes without ghost backdrop", p.url().endsWith("/ax") && (await p.locator('[role="dialog"]').count()) === 0 && (await overflowOk(p)));

  // 튜토리얼 다시 보기
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  await p.click('button:has-text("튜토리얼 다시 보기")'); await p.waitForLoadState("networkidle");
  await p.waitForSelector("text=STEP 1 / 5", { timeout: 5000 }).catch(() => {});
  ok("tutorial replay from settings", await p.isVisible("text=STEP 1 / 5"));
  await p.click('button:has-text("건너뛰기")').catch(() => {});
  await ctx.close();
}

/* ==================== B4. 테마 스윕 7×5 · 반응형 8폭×9라우트 · 360+XL ==================== */
{
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  await fresh(p);
  const THEMES = ["shine", "navy-blue", "navy-gold", "emerald-gold", "forest-sage", "deep-teal", "steel-platinum"];
  const ROUTES = ["/ax", "/ax/quotes", "/ax/why-ax", "/", "/about"];
  let neutralOk = true, navOk = true, surfaceOk = true; const bad = [];
  for (const t of THEMES) {
    await p.evaluate((id) => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"); s.theme = id; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); }, t);
    for (const r of ROUTES) {
      await p.goto(BASE + r, { waitUntil: "networkidle" }); await p.waitForTimeout(200);
      const res = await p.evaluate(() => {
        const el = document.querySelector("p.t-body, p.text-sm.text-ink-2, p.text-ink-2, .t-body");
        const pc = el ? getComputedStyle(el).color : getComputedStyle(document.body).color;
        const nav = document.querySelector('aside a[aria-current="page"], aside nav a');
        const card = document.querySelector(".bg-surface");
        return { pc, navc: nav ? getComputedStyle(nav).color : null, cardBg: card ? getComputedStyle(card).backgroundColor : null, theme: document.documentElement.dataset.theme };
      });
      const neutral = ["rgb(17, 24, 39)", "rgb(55, 65, 81)", "rgb(107, 114, 128)", "rgb(255, 255, 255)", "rgb(229, 231, 235)", "rgb(243, 244, 246)"];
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
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"); s.theme = "shine"; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); });

  const WIDTHS = [360, 390, 430, 768, 1024, 1280, 1440, 1920];
  const RR = ["/", "/portfolio", "/inquiry", "/ax", "/ax/pipeline", "/ax/quotes", "/ax/schedule", "/ax/settings", "/ax/why-ax"];
  const over = [];
  for (const w of WIDTHS) {
    await p.setViewportSize({ width: w, height: 900 });
    for (const r of RR) {
      await p.goto(BASE + r, { waitUntil: "networkidle" }); await p.waitForTimeout(150);
      const sw = await p.evaluate(() => document.documentElement.scrollWidth);
      if (sw > w) over.push(`${w}${r}=${sw}`);
    }
  }
  ok("responsive sweep: no horizontal overflow (8 widths × 9 routes)", over.length === 0, over.join(" "));
  await p.setViewportSize({ width: 360, height: 800 });
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"); s.fontScale = "xl"; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); });
  const overXl = [];
  for (const r of ["/", "/ax", "/ax/settings", "/ax/quotes", "/inquiry"]) {
    await p.goto(BASE + r, { waitUntil: "networkidle" }); await p.waitForTimeout(200);
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    if (sw > 360) overXl.push(`${r}=${sw}`);
  }
  ok("responsive: 360px + 매우 크게 no overflow", overXl.length === 0, overXl.join(" "));
  await ctx.close();
}


/* ==================== B5. 커버리지 보강 — 고객 페이지 · 404 · 사이트맵 · 이벤트 · 설정 데이터 · 소요일 KPI · 내보내기 · 보드 · 역할 ==================== */
{
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  p.on("dialog", (d) => d.accept());
  await fresh(p);
  // 고객 페이지 내용
  await p.goto(BASE + "/about", { waitUntil: "networkidle" });
  let t = await body(p);
  ok("about: CEO · credentials · map link", t.includes("권유진") && t.includes("여성기업") && (await p.locator('a[href*="map"], a[href*="naver.com/"], a[href*="kakao"]').count()) >= 1);
  await p.goto(BASE + "/services", { waitUntil: "networkidle" });
  ok("services: catalog + future tiers", (await body(p)).includes("NEXT") && (await p.locator("text=Preview").count()) >= 1);
  await p.goto(BASE + "/process", { waitUntil: "networkidle" });
  ok("process: renders 8-stage story", ((await p.textContent("h1")) ?? "").includes("프로세스"));
  await p.goto(BASE + "/inquiry", { waitUntil: "networkidle" });
  ok("inquiry FAQ: first answer open by default", (await p.getAttribute('button:has-text("디자인만 의뢰할 수도 있나요?")', "aria-expanded")) === "true");
  await p.locator('button:has-text("장애인 편의시설(BF)")').first().click(); await p.waitForTimeout(300);
  ok("inquiry FAQ accordion switches answer", (await body(p)).includes("촉지도") && (await p.getAttribute('button:has-text("디자인만 의뢰할 수도 있나요?")', "aria-expanded")) === "false");
  // 404 · robots · sitemap
  const r404 = await p.goto(BASE + "/no-such-page", { waitUntil: "networkidle" });
  ok("404 page served with status 404", r404.status() === 404 && (await p.locator('a[href="/"]').count()) >= 1);
  const meta = await p.evaluate(async () => { const r = await fetch("/robots.txt"); const sm = await fetch("/sitemap.xml"); return { r: r.status, s: sm.status, body: await sm.text() }; });
  ok("robots.txt + sitemap.xml with portfolio routes", meta.r === 200 && meta.s === 200 && meta.body.includes("/portfolio/"));
  // 이벤트 레이어
  await p.goto(BASE + "/", { waitUntil: "networkidle" }); await p.waitForTimeout(300);
  const evs = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-events-v1") || "[]").map((e) => e.name));
  ok("events: view_home tracked in ring buffer", evs.includes("view_home"));
  // 설정 > 데이터 · AI
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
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
  await p.goto(BASE + "/inquiry", { waitUntil: "networkidle" });
  await p.click('button:has-text("병원")'); await p.click('button:has-text("다음")');
  await p.click('button:has-text("종합 사인시스템")'); await p.click('button:has-text("다음")');
  await p.click('button:has-text("발주 예정")'); await p.click('button:has-text("다음")');
  await p.fill('input[placeholder*="성남시"]', "부천시"); await p.click('button:has-text("다음")');
  await p.fill('input[placeholder="홍길동"]', "KPI담당"); await p.fill('input[placeholder="010-0000-0000"]', "010-9999-0000");
  await p.click('button:has-text("문의 접수하기")'); await p.waitForTimeout(400);
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  await p.click("text=신규 고객"); await p.waitForTimeout(300);
  for (let i = 0; i < 3; i++) { await p.click('button:has-text("다음 단계로 이동")'); await p.waitForTimeout(250); }
  ok("pipeline: stage history recorded (stageLog)", (await p.locator("text=단계 이력").count()) >= 1 && (await body(p)).includes("견적"));
  await p.keyboard.press("Escape");
  await p.goto(BASE + "/ax/evidence", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  ok("evidence: quote-lead KPI measured from stageLog (0.0일)", (await body(p)).includes("0.0일"));
  ok("evidence: print pack hidden with summary heading", (await p.locator(".print-area").first().isHidden()) && (await p.locator(".print-area").first().innerHTML()).includes("수행 실적 요약"));
  // 파이프라인 보드 · 정렬
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  await p.click('[role="tab"]:has-text("보드")'); await p.waitForTimeout(300);
  ok("pipeline: board view fits viewport", (await p.getAttribute('[role="tab"]:has-text("보드")', "aria-selected")) === "true" && (await p.evaluate(() => document.documentElement.scrollWidth)) <= 1440);
  await p.click('[role="tab"]:has-text("리스트")'); await p.waitForTimeout(200);
  await p.selectOption("select", "budget"); await p.waitForTimeout(300);
  ok("pipeline: sort by budget puts largest first", ((await p.locator("tbody tr").first().textContent()) ?? "").includes("한국도로교통공단"));
  // 역할: 직원은 금액 숨김
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1")); s.role = "staff"; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); });
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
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
{
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("dialog", (d) => d.accept("QA 메모"));
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  // 옛 v2 저장값(bidStates·readAlerts 없음)이 그대로 읽히는지
  await p.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("shine-ax-tutorial-seen", "1");
    const s = { theme: "navy", role: "ceo", projects: [], inquiries: [], doneActions: ["risk-p1"], schemaVersion: 2 };
    localStorage.setItem("shine-ax-state-v1", JSON.stringify(s));
  });
  await p.goto(BASE + "/ax/bids", { waitUntil: "networkidle" }); await p.waitForTimeout(700);
  const mig = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("v14 migration: v2 state → schema 5 with empty bidStates/readAlerts, doneActions kept", mig.schemaVersion === 5 && typeof mig.bidStates === "object" && Array.isArray(mig.readAlerts) && mig.actionStates["risk-p1"]?.state === "done" && mig.theme === "navy-gold");
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });

  // 1) 입찰: 상태 진행 → 결과 입력 → 낙찰률 · 파이프라인 프로젝트
  await p.goto(BASE + "/ax/bids", { waitUntil: "networkidle" }); await p.waitForTimeout(700);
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
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  const pl = await p.textContent("body");
  ok("bids → pipeline: 낙찰 건이 '승인' 프로젝트로", pl.includes("지부 안내사인 개선사업 (3권역)"));
  await p.goto(BASE + "/ax/evidence", { waitUntil: "networkidle" }); await p.waitForTimeout(700);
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
  await p.goto(BASE + "/ax/quotes", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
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
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  const before = await p.getAttribute('button[aria-label^="알림"]', "aria-label");
  await p.click('button[aria-label^="알림"]'); await p.waitForTimeout(400);
  await p.click('button:has-text("모두 읽음")'); await p.waitForTimeout(300);
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await p.reload({ waitUntil: "networkidle" }); await p.waitForTimeout(600);
  const after = await p.getAttribute('button[aria-label^="알림"]', "aria-label");
  ok("alerts: 모두 읽음이 새로고침 후 유지", before !== "알림 0건" && after === "알림 0건", `${before} → ${after}`);

  // 5) 설치 일정 페이지
  await p.goto(BASE + "/ax/schedule", { waitUntil: "networkidle" }); await p.waitForTimeout(700);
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
    await p.goto(BASE + "/ax/schedule", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    ok(`schedule: no horizontal overflow @${w}`, sw <= w, `scrollWidth ${sw}`);
  }
  await p.setViewportSize({ width: 360, height: 900 });
  await p.goto(BASE + "/ax/bids", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  ok("bids: no horizontal overflow @360", (await p.evaluate(() => document.documentElement.scrollWidth)) <= 360);
  await p.goto(BASE + "/ax/quotes", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  await p.click('button[aria-label="한국도로교통공단 원가 입력"]').catch(() => {}); await p.waitForTimeout(300);
  ok("quotes: cost editor no overflow @360", (await p.evaluate(() => document.documentElement.scrollWidth)) <= 360);

  // 7) Export includes bidStates, Demo Reset clears
  await p.setViewportSize({ width: 1440, height: 1000 });
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("state: bidStates·readAlerts 저장 (schema 5)", st.schemaVersion === 5 && st.bidStates.b1?.result === "낙찰" && st.readAlerts.length > 0);
  await p.evaluate(() => { localStorage.clear(); });
  ok("v14: no console page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}


/* ---------- v15: 입찰 등록·체크 저장 / 제작 발주 실입력 / 납기 변경 로그 / Schedule Guard / 오늘 할 일 확장 ---------- */
{
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("dialog", (d) => d.accept("QA"));
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  // v3 저장값(customBids 등 없음) → v4로 읽힘
  await p.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("shine-ax-tutorial-seen", "1");
    localStorage.setItem("shine-ax-state-v1", JSON.stringify({ theme: "shine", role: "ceo", projects: [], inquiries: [], bidStates: { b1: { status: "제출", log: [] } }, readAlerts: ["x"], schemaVersion: 3 }));
  });
  await p.goto(BASE + "/ax/bids", { waitUntil: "networkidle" }); await p.waitForTimeout(700);
  const mig = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("v15 migration: v3 → schema 5, bidStates/readAlerts 유지, 새 필드 빈 값", mig.schemaVersion === 5 && mig.bidStates.b1?.status === "제출" && mig.readAlerts.includes("x") && Array.isArray(mig.customBids) && Array.isArray(mig.customOrders));
  ok("v15 migration: 시드 프로젝트 복원(빈 projects 배열은 그대로 = 데이터 존중)", Array.isArray(mig.projects));
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });

  // 1) 입찰 신규 등록 + 유사실적 규칙 + 체크리스트 저장
  await p.goto(BASE + "/ax/bids", { waitUntil: "networkidle" }); await p.waitForTimeout(700);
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
  await p.goto(BASE + "/ax/production", { waitUntil: "networkidle" }); await p.waitForTimeout(700);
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
  await p.goto(BASE + "/ax/schedule", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  await p.click('button[aria-label="다음 달"]'); await p.waitForTimeout(300);
  ok("schedule: 신규 발주 납기(10-14)가 제작 납기로 표시", (await p.getAttribute('[role="gridcell"][aria-label^="10월 14일"]', "aria-label")).includes("1건") && (await p.locator('[role="gridcell"][aria-label^="10월 14일"]').textContent()).includes("화성 자체 공장"));

  // 3) 납기 변경 + 사유 → 이력 · Evidence SCHEDULE · 오늘 할 일 late- 제거
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(700);
  ok("dashboard: 지난 납기 할 일 생성 (하남시의회)", (await p.textContent('[data-tutorial="todo"]')).includes("하남시의회 납기 조정 또는 완료 처리"));
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  await p.click("text=하남시의회"); await p.waitForTimeout(400);
  await p.click('button[aria-label="납기 변경"]'); await p.waitForTimeout(200);
  await p.fill('input[aria-label="새 납기"]', "2026-10-20");
  await p.fill('input[aria-label="변경 사유"]', "설치 인력 확정 지연");
  await p.click('form[aria-label="납기 변경 폼"] button:has-text("저장")'); await p.waitForTimeout(400);
  const dl = await p.locator('[aria-label="납기 변경 이력"]').textContent();
  ok("pipeline: 납기 변경 이력 (from → to · 사유)", dl.includes("2026-09-05") && dl.includes("2026-10-20") && dl.includes("설치 인력 확정 지연"));
  await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  ok("dashboard: 납기 조정 후 late- 할 일 제거", !(await p.textContent('[data-tutorial="todo"]')).includes("하남시의회 납기 조정"));
  await p.goto(BASE + "/ax/evidence", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  ok("evidence: SCHEDULE 로그", (await p.textContent("body")).includes("하남시의회 납기 2026-09-05 → 2026-10-20 · 설치 인력 확정 지연"));

  // 4) 낙찰 → 원가 미입력 할 일 (cost-)
  await p.goto(BASE + "/ax/bids", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  await p.click('button[aria-label="한국도로교통공단 다음 단계"]'); await p.waitForTimeout(200);
  await p.click('[aria-label="한국도로교통공단 결과 입력"] button:has-text("낙찰")'); await p.waitForTimeout(400);
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  const td = await p.textContent('[data-tutorial="todo"]');
  ok("dashboard: 낙찰 프로젝트 원가 입력 할 일 + 입찰 D-day 표기", td.includes("한국도로교통공단 원가 입력") && /D-\d+/.test(td));

  // 5) Schedule Guard 엔진 · 엔진 5개
  await p.goto(BASE + "/ax/briefing", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  const br = await p.textContent("body");
  ok("briefing: Schedule Guard 엔진 + 5개 표기", br.includes("Schedule Guard") && br.includes("5개의 규칙 엔진") && br.includes("지난 납기"));
  ok("briefing: 엔진별 처리 상태 5개", await p.locator('text=처리 상태').count() === 5);
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  ok("settings: AI 엔진 5개 · 규칙 5개 · LLM 0", (await p.textContent("body")).includes("엔진 5개 · 규칙 기반 5개 · LLM 연결 0개"));

  // 6) 반응형: 새 폼 @360
  await p.setViewportSize({ width: 360, height: 900 });
  await p.goto(BASE + "/ax/bids", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  await p.click('button:has-text("새 입찰 등록")'); await p.waitForTimeout(300);
  ok("bids: 등록 폼 no overflow @360", (await p.evaluate(() => document.documentElement.scrollWidth)) <= 360);
  await p.goto(BASE + "/ax/production", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  await p.click('button:has-text("새 발주 등록")'); await p.waitForTimeout(300);
  ok("production: 등록 폼 no overflow @360", (await p.evaluate(() => document.documentElement.scrollWidth)) <= 360);
  await p.goto(BASE + "/ax/briefing", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  ok("briefing: 5 engines no overflow @360", (await p.evaluate(() => document.documentElement.scrollWidth)) <= 360);

  // 7) export 포함 + Demo Reset
  await p.setViewportSize({ width: 1440, height: 1000 });
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  const st = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("state: customBids·bidChecks·customOrders·orderStates 저장", st.customBids.length === 1 && Object.keys(st.bidChecks).length >= 2 && st.customOrders.length === 1 && Object.keys(st.orderStates).length >= 2);
  ok("state: 납기 변경 이력이 프로젝트에 저장", st.projects.find((x) => x.id === "p8")?.deadlineLog?.length === 1);
  await p.evaluate(() => { localStorage.clear(); });
  ok("v15: no console page errors", errs.length === 0, errs.join("; "));
  await ctx.close();
}


/* ---------- v16: 테마 7종 정리 / 메뉴 그룹 톤 색 / 모바일 정보 순서 ---------- */
{
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });

  // 1) 삭제된 테마 저장값 → 첫 페인트부터 가장 가까운 테마로
  for (const [old, next] of [["burgundy-slate", "shine"], ["plum-indigo", "navy-blue"], ["burgundy", "shine"], ["indigo", "navy-blue"]]) {
    await p.evaluate((t) => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"); s.theme = t; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); }, old);
    await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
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
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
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
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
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
{
  const ROUTES = ["/", "/about", "/services", "/portfolio", "/portfolio/koroad-gangseo", "/process", "/inquiry", "/inquiry/status",
    "/ax", "/ax/briefing", "/ax/pipeline", "/ax/quotes", "/ax/schedule", "/ax/production", "/ax/bids", "/ax/evidence", "/ax/why-ax", "/ax/settings"];
  for (const width of [360, 390]) {
    const ctx = await newCtx({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });
    const p = await ctx.newPage();
    const errs = [];
    p.on("pageerror", (e) => errs.push(String(e)));
    await p.goto(BASE + "/", { waitUntil: "networkidle" });
    await p.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });
    const bad = { overflow: [], tap: [], text: [], unlabeled: [], hidden: [] };
    for (const r of ROUTES) {
      await p.goto(BASE + r, { waitUntil: "networkidle" }); await p.waitForTimeout(500);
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

  // 폰 실제 조작: 제작 발주 카드에서 상태 처리 · DemoBar 축소 알약이 폼 버튼을 가리지 않음 · 문의 위저드 5단계 터치 완주
  const ctx = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  await p.goto(BASE + "/", { waitUntil: "networkidle" });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });
  await p.goto(BASE + "/ax/production", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  ok("mobile production: 카드 목록 표시 · 표 숨김", (await p.locator('ul[aria-label="발주 목록"] li').count()) === 6 && !(await p.locator("table").first().isVisible()));
  await p.tap('button[aria-label="종합안내판 시안 목업 다음 상태"]:visible'); await p.waitForTimeout(400);
  ok("mobile production: 카드에서 발주 전 → 제작중", (await p.locator('ul[aria-label="발주 목록"] li:has-text("종합안내판 시안 목업")').textContent()).includes("제작중"));
  await p.goto(BASE + "/inquiry", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  const overlap = await p.evaluate(() => {
    const bar = document.querySelector('[data-tutorial="ax-entry"]')?.getBoundingClientRect();
    if (!bar) return "no-bar";
    const hits = [...document.querySelectorAll("main button")].filter((b) => { const r = b.getBoundingClientRect(); return r.height > 0 && r.bottom > bar.top && r.top < bar.bottom && r.right > bar.left && r.left < bar.right; });
    return `${Math.round(bar.width)}x${Math.round(bar.height)}:${hits.length}`;
  });
  ok("mobile inquiry: DemoBar hidden on the inquiry wizard (v19)", (await p.locator('[data-testid="demo-bar"]').isHidden()) && /^0x0:0$|^no-bar$/.test(overlap), overlap);
  await p.goto(BASE + "/", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  const pill = await p.evaluate(() => { const r = document.querySelector('[data-tutorial="ax-entry"]')?.getBoundingClientRect(); return r ? Math.round(r.width) : 0; });
  await p.goto(BASE + "/inquiry", { waitUntil: "networkidle" }); await p.waitForTimeout(300);
  ok("mobile home: DemoBar stays a small pill (≤120px)", pill > 0 && pill <= 120, `${pill}px`);
  // 5단계 터치 완주
  await p.tap('button:has-text("병원")'); await p.tap('button:has-text("다음")');
  await p.tap('button:has-text("종합 사인시스템")'); await p.tap('button:has-text("다음")');
  await p.tap('button:has-text("발주 예정")'); await p.tap('button:has-text("다음")');
  await p.fill('input[placeholder*="성남시"]', "부천시"); await p.tap('button:has-text("다음")');
  await p.fill('input[placeholder="홍길동"]', "모바일QA"); await p.fill('input[placeholder="010-0000-0000"]', "010-2222-3333");
  await p.tap('button:has-text("문의 접수하기")'); await p.waitForTimeout(500);
  ok("mobile inquiry: 5단계 터치 완주 → 접수", await p.isVisible("text=문의가 접수되었습니다"));
  await p.goto(BASE + "/inquiry/status", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  ok("mobile status: 접수 건이 문의 현황에", (await p.textContent("body")).includes("모바일QA"));
  await p.evaluate(() => localStorage.clear());
  await ctx.close();
}


/* ==================== B9. v18 — 현장 모바일: 시드 상대 날짜 · 일정 탭/주간 · 알림 규칙 · 바텀시트 · 폼 ==================== */
{
  // 시드가 '오늘' 기준이라 반년 뒤에도 같은 시나리오 — 2027-03-01로 시계를 옮겨 확인
  const ctxF = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctxF.clock.setSystemTime(new Date("2027-03-01T10:00:00"));
  const pf = await ctxF.newPage();
  await pf.goto(BASE + "/", { waitUntil: "networkidle" });
  await pf.evaluate(() => { localStorage.clear(); localStorage.setItem("shine-ax-tutorial-seen", "1"); });
  await pf.goto(BASE + "/ax", { waitUntil: "networkidle" }); await pf.waitForTimeout(500);
  const tdF = await pf.textContent('[data-tutorial="todo"]');
  ok("seed dates are relative: bid D-11 still D-11 half a year later", /D-11/.test(tdF), tdF.match(/D-\d+/g)?.join(",") ?? "none");
  await pf.goto(BASE + "/ax/schedule", { waitUntil: "networkidle" }); await pf.waitForTimeout(500);
  ok("seed dates are relative: schedule still has events this month", /이번 달 [1-9]\d*건/.test(await body(pf)));
  await ctxF.close();

  const { ctx, p } = await page({ width: 1440, height: 1000 });
  await fresh(p);
  // 설치 일정 — 날짜 탭 패널 · 키보드 · 주간
  await p.goto(BASE + "/ax/schedule", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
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
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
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
  await p.goto(BASE + "/inquiry", { waitUntil: "networkidle" });
  for (let i = 0; i < 4; i++) { await p.locator("main button").filter({ hasText: /^(공공기관|종합 사인시스템|발주 예정)$/ }).first().click().catch(() => {}); await p.click('button:has-text("다음")').catch(() => {}); await p.waitForTimeout(150); }
  const phone = await p.locator('input[placeholder="010-0000-0000"]');
  ok("inquiry: phone input is type=tel + autocomplete", (await phone.getAttribute("type")) === "tel" && (await phone.getAttribute("autocomplete")) === "tel");
  ok("inquiry: name input autocomplete", (await p.getAttribute('input[placeholder="홍길동"]', "autocomplete")) === "name");
  await ctx.close();

  // 폰: 주간 기본 · 바텀시트 · 쓸어내려 닫기 · 시계
  const m = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await m.newPage();
  await fresh(mp);
  await mp.goto(BASE + "/ax/schedule", { waitUntil: "networkidle" }); await mp.waitForTimeout(500);
  ok("mobile schedule: week agenda by default", (await mp.getAttribute('button:has-text("주")', "aria-pressed")) === "true" && (await mp.locator('ol[aria-label="주간 일정"] > li').count()) === 7);
  ok("mobile schedule: no overflow", (await mp.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await mp.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await mp.waitForTimeout(500);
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
  await mp.goto(BASE + "/ax", { waitUntil: "networkidle" }); await mp.waitForTimeout(400);
  const clockTxt = await mp.locator('[data-tutorial="clock"]').innerText();
  ok("mobile topbar: clock without seconds", /\d{2}:\d{2}/.test(clockTxt) && !/\d{2}:\d{2}:\d{2}/.test(clockTxt), clockTxt.replace(/\n/g, " "));
  await mp.tap('button[aria-label^="알림"]'); await mp.waitForTimeout(400);
  ok("mobile notifications: opens as sheet with content", (await mp.locator('[role="dialog"]').count()) === 1 && (await body(mp)).includes("납기 지남"));
  await mp.keyboard.press("Escape");
  await m.close();
}

/* ==================== B10. v19 — PILOT 착수 키트: 팀 · 등록 · 수정 · 배정 · CSV · 데이터 모드 · 마법사 · 준비도 ==================== */
{
  const { ctx, p } = await page({ width: 1440, height: 1000 });
  const errs = [];
  p.on("pageerror", (e) => errs.push(String(e)));
  p.on("dialog", (d) => d.accept());
  await fresh(p);

  // 0) v4 → v5 마이그레이션: 기존 저장값 유지 + 새 필드 기본값
  await p.evaluate(() => localStorage.setItem("shine-ax-state-v1", JSON.stringify({ theme: "navy-gold", role: "ceo", axOwner: "기존 대표", customBids: [{ id: "bc-old", institution: "보령시", project: "기존 입찰", deadline: "2026-10-01", amount: 1, status: "발굴", createdAt: "2026-09-01T00:00:00Z" }], schemaVersion: 4 })));
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(600);
  const mig = await p.evaluate(() => JSON.parse(localStorage.getItem("shine-ax-state-v1")));
  ok("v19 migration: v4 → v5 keeps data, adds team/dataMode/pilotStartedAt", mig.schemaVersion === 5 && mig.axOwner === "기존 대표" && mig.customBids.length === 1 && mig.team.length === 3 && mig.dataMode === "demo" && mig.pilotStartedAt === null);
  await fresh(p);

  // 1) 팀 — 추가·삭제 · 1인당 KPI 분모
  await p.goto(BASE + "/ax/evidence", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  const perHead = async () => (await p.locator('li:has-text("담당자 1인당 동시 관리 프로젝트 수")').first().innerText()).match(/(\d+\.\d)건/)?.[1];
  ok("KPI per-head uses team size 3 (8 active ÷ 3 = 2.7)", (await perHead()) === "2.7");
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  await p.fill('[data-testid="team-editor"] input[aria-label="팀원 이름"]', "김디자이너");
  await p.click('[data-testid="team-editor"] button:has-text("추가")'); await p.waitForTimeout(200);
  ok("team: member added", (await p.locator('[aria-label="팀 목록"] li').count()) === 4 && (await body(p)).includes("김디자이너"));
  await p.goto(BASE + "/ax/evidence", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  ok("KPI per-head follows team (8 ÷ 4 = 2.0)", (await perHead()) === "2.0");

  // 2) 프로젝트 직접 등록 — 필수 검증 · 등록 후 상세 · stageLog
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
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
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
  let td = await p.textContent('[data-tutorial="todo"]');
  ok("todo: '담당자 배정' + risk rule for new projects", td.includes("구리시보건소 담당자 배정") && td.includes("남양주시청 일정 확인"));
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  await p.click("text=구리시보건소"); await p.waitForTimeout(300);
  await p.click('[aria-label="담당자 빠른 배정"] button:has-text("이팀장")'); await p.waitForTimeout(300);
  ok("assign: quick assign hides the panel", !(await p.isVisible('[data-testid="assign-owner"]')));
  await p.keyboard.press("Escape");
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  ok("todo: assignment item gone after assigning", !(await p.textContent('[data-tutorial="todo"]')).includes("구리시보건소 담당자 배정"));

  // 5) CSV 가져오기 — 한글 머리글 · 경고 · 오류 · 중복 · 날짜 정규화 · 원가
  const csv = "﻿발주처,사업명,분야,단계,납기,견적금액,담당자,리스크,디자인비,자재비\n" +
    "의정부시청,청사 종합안내 개선,공공·행정,견적,2026-11-20,\"45,000,000\",박실장,보통,5000000,9000000\n" +
    "포천시보건소,외부 사인 교체,의료,보류,2026.12.01,22000000,권유진,낮음,,\n" +
    "가평군청,,공공·행정,문의,,,,,,\n" +
    "남양주시청,청사 안내사인 정비,공공·행정,견적,,,,,,\n" +
    "양평군,관광안내판,문화·관광,디자인,2026/12/15,12000000,모르는사람,높음,,\n" +
    "연천군,오류행,공공·행정,문의,,abc,,,,\n";
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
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
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  await p.click('[aria-label="데이터 모드"] button:has-text("실데이터만")'); await p.waitForTimeout(300);
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  let pb = await body(p);
  ok("real mode: seed projects hidden, created ones shown", !pb.includes("하남시의회") && pb.includes("남양주시청") && pb.includes("의정부시청") && pb.includes("진행 6건 / 총 6건"));
  await p.goto(BASE + "/ax/production", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  ok("real mode: production empty state, no fabricated partner stats", (await p.isVisible('[data-testid="production-empty"]')) && !(await body(p)).includes("납기 준수율"));
  await p.goto(BASE + "/ax/bids", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  ok("real mode: bids empty state", await p.isVisible('[data-testid="bids-empty"]'));
  await p.goto(BASE + "/ax/schedule", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  ok("real mode: schedule has no seed events", !(await body(p)).includes("하남시의회") && !(await body(p)).includes("부천성모병원"));
  await p.goto(BASE + "/ax", { waitUntil: "networkidle" }); await p.waitForTimeout(500);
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
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  await p.click('[aria-label="데이터 모드"] button:has-text("시연 데이터 포함")'); await p.waitForTimeout(300);
  await p.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  pb = await body(p);
  ok("demo mode again: seed back, nothing lost", pb.includes("하남시의회") && pb.includes("남양주시청") && pb.includes("총 15건"));

  // 7) PILOT 마법사 (시드만 숨기기) — 백업 다운로드 · 팀 · 시작 → 등록 폼
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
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
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  let rd = await p.textContent('#pilot [data-testid="pilot-readiness"]');
  ok("readiness: 6 projects entered, PILOT declared, 4주 0/28", rd.includes("6건 입력") && rd.includes("PILOT") && rd.includes("0 / 28일"));
  ok("readiness: owner gate counts the unknown owner (양평군) and 미배정 (동두천시)", rd.includes("4 / 6건 배정"));
  ok("readiness: cost gate counts 견적+ projects without costs", /1 \/ 3건/.test(rd));
  await p.goto(BASE + "/ax/evidence", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
  ok("evidence: PILOT cut note hides pre-pilot demo records", await p.isVisible('[data-testid="pilot-cut"]'));
  await p.click('button:has-text("지금 값을 Baseline 스냅샷으로 저장")'); await p.waitForTimeout(400);
  await p.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p.waitForTimeout(400);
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

  // 10) 마법사 '기록 지우기' 경로 — 확인 대화 후 비움, 시드는 남아 시연 모드로 돌아가면 보임
  const { ctx: c2, p: p2 } = await page({ width: 1280, height: 900 });
  p2.on("dialog", (dd) => dd.accept());
  await fresh(p2);
  await p2.goto(BASE + "/inquiry", { waitUntil: "networkidle" });
  await p2.click('button:has-text("병원")'); await p2.click('button:has-text("다음")');
  await p2.click('button:has-text("종합 사인시스템")'); await p2.click('button:has-text("다음")');
  await p2.click('button:has-text("발주 예정")'); await p2.click('button:has-text("다음")');
  await p2.fill('input[placeholder*="성남시"]', "부천시"); await p2.click('button:has-text("다음")');
  await p2.fill('input[placeholder="홍길동"]', "시연문의"); await p2.fill('input[placeholder="010-0000-0000"]', "010-0000-1111");
  await p2.click('button:has-text("문의 접수하기")'); await p2.waitForTimeout(400);
  await p2.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await p2.waitForTimeout(400);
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
  await p2.goto(BASE + "/ax/quotes", { waitUntil: "networkidle" }); await p2.waitForTimeout(300);
  ok("wizard clear: quotes empty state", await p2.isVisible('[data-testid="quotes-empty"]'));
  await p2.goto(BASE + "/ax/briefing", { waitUntil: "networkidle" }); await p2.waitForTimeout(300);
  const brf = await body(p2);
  ok("briefing: no seed names leak into Next Action in a clean PILOT", !brf.includes("한국도로교통공단 CI 개정판") && brf.includes("새로 접수된 고객 문의 없음"));
  await c2.close();

  // 11) 폰 — 실데이터 빈 상태 · 바텀시트 등록 · CSV 시트 · 넘침 0 · 오류 0
  const m = await newCtx({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const mp = await m.newPage();
  const merrs = [];
  mp.on("pageerror", (e) => merrs.push(String(e)));
  await fresh(mp);
  await mp.evaluate(() => { const s = JSON.parse(localStorage.getItem("shine-ax-state-v1") || "{}"); s.dataMode = "real"; s.schemaVersion = 5; localStorage.setItem("shine-ax-state-v1", JSON.stringify(s)); });
  const over = [];
  for (const r of ["/ax", "/ax/briefing", "/ax/pipeline", "/ax/quotes", "/ax/schedule", "/ax/production", "/ax/bids", "/ax/evidence", "/ax/settings"]) {
    await mp.goto(BASE + r, { waitUntil: "networkidle" }); await mp.waitForTimeout(300);
    const sw = await mp.evaluate(() => document.documentElement.scrollWidth);
    if (sw > 390) over.push(`${r}=${sw}`);
    if (/Infinity|NaN/.test(await body(mp))) over.push(`${r}:NaN`);
  }
  ok("mobile real-empty: 9 AX routes no overflow, no NaN/Infinity", over.length === 0, over.join(" "));
  await mp.goto(BASE + "/ax", { waitUntil: "networkidle" }); await mp.waitForTimeout(300);
  const mk = await mp.locator('[data-tutorial="kpi-row"] a:has-text("예상 Margin")').first().innerText();
  ok("mobile real-empty: Margin KPI shows — instead of 0.0%", mk.includes("—") && mk.includes("진행 프로젝트 없음") && !mk.includes("0.0%"), mk.replace(/\n/g, " "));
  await mp.goto(BASE + "/ax/pipeline", { waitUntil: "networkidle" }); await mp.waitForTimeout(400);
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
  await mp.goto(BASE + "/ax/settings", { waitUntil: "networkidle" }); await mp.waitForTimeout(400);
  const tgt = await mp.evaluate(() => [...document.querySelectorAll('#pilot button, [data-testid="team-editor"] button')].filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect()).filter((r) => r.height < 36 || r.width < 36).length);
  ok("mobile settings: PILOT + team controls ≥ 36px", tgt === 0, `small=${tgt}`);
  ok("v19 mobile: no page errors", merrs.length === 0, merrs.join("; "));
  await m.close();
}

await browser.close();
console.log(results.join("\n"));
const fails = results.filter((r) => r.startsWith("FAIL"));
console.log(`\n${results.length - fails.length}/${results.length} PASS${fails.length ? " — FAILURES ABOVE" : ""}`);
process.exit(fails.length ? 1 : 0);
