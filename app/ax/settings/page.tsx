"use client";

import { useEffect, useRef, useState } from "react";
import { useApp, THEMES, ROLE_LABELS, Role, FontScale, fmtTime, STAGE_LABELS, type DeliveryStage, SCHEMA_VERSION } from "@/lib/store";
import { RECORD_TOTAL } from "@/lib/records";
import { toast } from "@/components/Toast";
import { InstallCard } from "@/components/ax/InstallCard";
import { TeamEditor, PilotReadiness, PilotWizard } from "@/components/ax/Pilot";
import { CsvImport } from "@/components/ax/CsvImport";
import { DataSafety } from "@/components/ax/DataSafety";
import { WhoAmI } from "@/components/ax/Timeline";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { AiReadyBadge } from "@/components/ax/AiReady";
import { Provenance } from "@/components/ax/Provenance";
import { AI_ENGINES, AI_SUMMARY, METHOD_LABELS, LEVEL_LABELS, ERROR_COST_LABELS } from "@/lib/ai";
import { ENTITIES, CSV_SAMPLES } from "@/lib/dictionary";
import { CREDENTIALS, DIRECT_PRODUCTION } from "@/lib/company";
import { saveCsv } from "@/lib/file";
import { readEvents, clearEvents, EVENT_LABELS, type TrackedEvent } from "@/lib/events";

/* ---------------------------------------------------------------------------
   설정 — Unified v3.0 Settings Completion Standard
   [화면] [사용자/권한] [데모] [데이터] [AI] [기술·사업화 자산]
   보이는 토글·버튼·피커는 전부 실제로 상태를 바꾼다.
--------------------------------------------------------------------------- */

const TOKENS = ["--shell", "--primary", "--secondary", "--accent", "--highlight", "--soft"] as const;

/** 권한 매트릭스 — 화면에서 실제로 적용되는 규칙만 적는다 */
const PERMISSIONS: { area: string; ceo: string; staff: string; customer: string }[] = [
  { area: "Business AX 진입", ceo: "가능", staff: "가능", customer: "차단 · 진입점 숨김" },
  { area: "대시보드 금액 KPI (매출·Margin)", ceo: "표시", staff: "권한 제한", customer: "—" },
  { area: "견적·원가 관리 메뉴", ceo: "표시", staff: "숨김", customer: "—" },
  { area: "받을 돈 · 입금 기록", ceo: "표시", staff: "숨김", customer: "—" },
  { area: "프로젝트 단계 진행", ceo: "가능", staff: "가능", customer: "—" },
  { area: "문의 응대 상태 변경", ceo: "가능", staff: "가능", customer: "내 문의 현황에서 열람만" },
  { area: "Action 상태 기록", ceo: "가능", staff: "가능", customer: "—" },
  { area: "설정 · Demo Reset", ceo: "가능", staff: "가능", customer: "—" },
  { area: "고객 사이트 · 문의 · 문의 현황", ceo: "가능", staff: "가능", customer: "가능" },
];

export default function SettingsPage() {
  const app = useApp();
  const [resetDone, setResetDone] = useState(false);
  const [wizard, setWizard] = useState(false);
  const [owner, setOwner] = useState(app.axOwner);
  const [events, setEvents] = useState<TrackedEvent[]>([]);
  const [entity, setEntity] = useState(ENTITIES[0].entity);

  useEffect(() => setOwner(app.axOwner), [app.axOwner]);
  useEffect(() => {
    const load = () => setEvents(readEvents().slice().reverse());
    load();
    window.addEventListener("shine-events", load);
    return () => window.removeEventListener("shine-events", load);
  }, []);

  /* 이 화면에 있으면서 '복구하러 가기'처럼 #구획으로 가는 링크를 누르면 — Next는 hashchange를 내지 않는다. 접힌 구획을 직접 편다 */
  useEffect(() => {
    const f = (e: MouseEvent) => { if ((e.target as HTMLElement).closest?.('a[href^="/ax/settings#"]')) setTimeout(() => window.dispatchEvent(new CustomEvent(OPEN, { detail: decodeURIComponent(location.hash.slice(1)) })), 80); };
    document.addEventListener("click", f);
    return () => document.removeEventListener("click", f);
  }, []);

  if (!app.hydrated) return <AxSkeleton variant="cards" />;

  const download = (name: string, text: string) => {
    saveCsv(`shine-${name}-sample.csv`, text);
    toast(`${name} 샘플 CSV를 내려받았습니다`);
  };

  const ent = ENTITIES.find((e) => e.entity === entity)!;
  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-black text-ink">설정</h2>
        <Provenance />
      </div>
      {/* 바로가기 — 설정이 길어 폰에서 백업·팀까지 한참 내려가야 했다 (v20) */}
      <nav className="sticky top-[var(--ax-topbar-h,3.5rem)] z-20 -mx-4 flex gap-1.5 overflow-x-auto border-b border-line bg-canvas/95 px-4 py-2 backdrop-blur scrollbar-thin sm:-mx-6 sm:px-6" aria-label="설정 바로가기">
        {([["pilot", "PILOT"], ["people", "사용자·팀"], ["data", "데이터·백업"], ["look", "화면"], ["demo", "데모"], ["ai", "AI"]] as const).map(([id, label]) => (
          <a key={id} href={`#${id}`} onClick={() => window.dispatchEvent(new CustomEvent(OPEN, { detail: id }))} className="tap flex min-h-9 shrink-0 items-center rounded-full border border-line bg-surface px-3 text-xs font-semibold text-ink-2 hover:bg-soft">{label}</a>
        ))}
      </nav>

      {/* ------------------------------ PILOT (v19) ----------------------------- */}
      <section id="pilot" className="scroll-mt-24">
        <Card title="PILOT — 실데이터로 시작" desc="시연 시드를 숨기고 실제 프로젝트로 4주 운영해 Baseline을 잡습니다.">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-2">데이터 모드</span>
            <div className="flex rounded-lg border border-line p-0.5" role="radiogroup" aria-label="데이터 모드">
              {([["demo", "시연 데이터 포함"], ["real", "실데이터만"]] as const).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={app.dataMode === m}
                  onClick={() => { app.setDataMode(m); toast(m === "real" ? "시연 시드를 숨겼습니다 — 지우지 않았습니다" : "시연 시드를 다시 보입니다"); }}
                  className={`tap rounded-md px-3 py-1.5 text-xs font-semibold ${app.dataMode === m ? "bg-shell text-white" : "text-ink-2 hover:bg-soft"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-1.5 text-[0.6875rem] text-muted">
            &lsquo;실데이터만&rsquo;은 시드(프로젝트 9·발주 6·입찰 4)를 숨기기만 합니다. 지우지 않으므로 언제든 다시 켤 수 있습니다.
            {app.pilotStartedAt && <> PILOT 시작: <b className="text-ink-2">{fmtTime(app.pilotStartedAt)}</b></>}
          </p>
          {!app.pilotStartedAt && (
            <button type="button" onClick={() => setWizard(true)} className="tap btn btn-primary btn-sm mt-3">PILOT 시작하기 →</button>
          )}
          <div className="mt-4"><PilotReadiness /></div>
        </Card>
      </section>

      {wizard && <PilotWizard onClose={() => setWizard(false)} />}

      {/* --------------------------- 사용자 / 권한 -------------------------- */}
      <Card id="people" title="사용자 · 권한" desc="역할을 바꾸면 메뉴·금액 지표·AX 진입점이 실제로 달라집니다.">
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
            <button
              key={r}
              onClick={() => app.setRole(r)}
              aria-pressed={app.role === r}
              className={`tap rounded-xl border-2 p-3.5 text-center ${app.role === r ? "border-accent bg-accent/5" : "border-line hover:bg-soft"}`}
            >
              <span className="block text-sm font-black text-ink">{ROLE_LABELS[r]}</span>
              <span className="mt-0.5 block text-[0.625rem] leading-tight text-muted">
                {r === "ceo" ? "전체 지표 + 금액" : r === "staff" ? "금액 지표 제한" : "AX 접근 불가"}
              </span>
            </button>
          ))}
        </div>
        {app.role === "customer" && (
          <p className="mt-3 rounded-lg bg-[var(--ic-risk)]/8 p-3 text-xs leading-relaxed text-ink-2">
            &lsquo;고객&rsquo; 역할에서는 이 설정 화면을 나가면 Business AX에 다시 들어올 수 없습니다. 고객
            사이트에서 AX 진입점도 숨겨집니다.
          </p>
        )}

        {/* 권한 매트릭스 — RLS(사용자별로 볼 수 있는 데이터를 나누는 보안 규칙) 미리보기 */}
        <p className="mt-5 text-xs font-semibold text-ink-2">
          권한 매트릭스 <span className="font-normal text-muted">— RLS(사용자별로 볼 수 있는 데이터를 나누는 보안 규칙) 미리보기</span>
        </p>
        <div className="mt-2 max-w-full overflow-x-auto rounded-xl border border-line scrollbar-thin" tabIndex={0} role="region" aria-label="권한 매트릭스 표">
          <table className="w-full min-w-[30rem] text-xs">
            <thead className="bg-canvas text-left text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">영역</th>
                {(Object.keys(ROLE_LABELS) as Role[]).map((r) => (
                  <th key={r} className={`px-3 py-2 font-medium ${app.role === r ? "text-accent" : ""}`}>
                    {ROLE_LABELS[r]}
                    {app.role === r && " ●"}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMISSIONS.map((p) => (
                <tr key={p.area} className="border-t border-line hover:bg-canvas">
                  <td className="px-3 py-2 font-medium text-ink">{p.area}</td>
                  {(["ceo", "staff", "customer"] as Role[]).map((r) => (
                    <td key={r} className={`px-3 py-2 ${app.role === r ? "bg-accent/5 font-semibold text-ink" : "text-ink-2"}`}>
                      {p[r]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[0.6875rem] text-muted">실서비스에서는 이 표가 Supabase RLS 정책으로 그대로 옮겨집니다.</p>

        {/* 팀 (v19) — 담당자 선택지 · 1인당 KPI 분모 */}
        <p className="mt-5 text-xs font-semibold text-ink-2">
          팀 <span className="font-normal text-muted">— 프로젝트 담당자로 고를 수 있는 사람</span>
        </p>
        <div className="mt-2"><TeamEditor /></div>
        <div className="mt-3 rounded-xl bg-canvas p-3.5">
          <WhoAmI label="이 기기를 쓰는 사람" />
          <p className="mt-1.5 text-[0.6875rem] text-muted">고르면 단계 이동·기록·납기 변경에 이름이 남습니다. 로그인이 아니라 표시이므로, 기기를 함께 쓰면 바꿔 주세요.</p>
        </div>

        {/* AX Owner */}
        <p className="mt-5 text-xs font-semibold text-ink-2">
          AX Owner <span className="font-normal text-muted">— KPI · 데이터 품질 · 사용 교육을 책임지는 사람</span>
        </p>
        <div className="mt-2 flex gap-2">
          <input
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            aria-label="AX Owner 이름"
            className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-accent"
          />
          <button
            onClick={() => {
              const v = owner.trim();
              if (!v) return;
              app.setAxOwner(v);
              toast(`AX Owner: ${v}`);
            }}
            className="tap btn btn-primary btn-sm"
          >
            저장
          </button>
        </div>
      </Card>

      {/* ------------------------------- 데이터 ----------------------------- */}
      <Card id="data" title="데이터" desc="백업·합치기부터, 숫자가 어디서 오는지까지입니다.">
        <DataSafety />
        <p className="mt-5 text-xs font-semibold text-ink-2">
          프로젝트 CSV 가져오기 <span className="font-normal text-muted">— 쓰던 엑셀 목록을 한 번에. 적용 전 미리보기</span>
        </p>
        <div className="mt-2 rounded-xl border border-line p-3.5"><CsvImport /></div>

        {/* 폰에서는 접어 둔다 — 매일 쓰는 사람이 볼 것이 아니라 연동할 때 보는 자료다 (v29) */}
        <Fold title="연동 자료" desc="지금 상태 · 쌓인 양 · CSV 샘플 · 필드 구조 · 행동 이벤트">
        <p className="mb-2 mt-6 text-xs font-semibold text-ink-2">지금 상태</p>
        <ul className="space-y-2 text-sm">
          <Row k="데이터 소스" v={`${app.deliveryStage === "DEMO" ? "Demo Repository" : app.deliveryStage + " Repository"} — 브라우저 localStorage (shine-ax-state-v1 · schema v${SCHEMA_VERSION})`} />
          <Row k="마지막 업데이트" v={fmtTime(app.updatedAt) ?? "시드 상태 (변경 없음)"} />
          <Row k="데이터 모드" v={app.dataMode === "real" ? "실데이터만 (시연 시드 숨김)" : "시연 데이터 포함"} />
          <Row k="교체 지점" v="파일로 합치기(지금) → Supabase 실시간 공유 → 외부 API — 같은 필드 구조" />
        </ul>

        {/* 쌓이는 데이터 — 12개월 뒤 자산이 되는 것들의 현재 양 */}
        <p className="mt-5 text-xs font-semibold text-ink-2">
          쌓인 데이터 <span className="font-normal text-muted">— Data Asset이 실제로 늘고 있는지</span>
        </p>
        <ul className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ["프로젝트", app.projects.length, `문의 유입 ${app.projects.filter((p) => p.fromInquiry).length}`],
            ["단계 이력", app.projects.reduce((n, p) => n + (p.stageLog?.length ?? 0), 0), "stageLog 건"],
            ["처리 기록", Math.max(app.actionLog.length, Object.keys(app.actionStates).length), `메모·통화 ${app.projects.reduce((n, p) => n + (p.notes?.length ?? 0), 0)}`],
            ["행동 이벤트", events.length, "최근 200건 보관"],
          ].map(([k, v, sub]) => (
            <li key={String(k)} className="rounded-xl border border-line p-3">
              <p className="text-[0.6875rem] text-muted">{k}</p>
              <p className="mt-0.5 text-lg font-black tabular-nums text-ink">{v}</p>
              <p className="text-[0.625rem] text-muted">{sub}</p>
            </li>
          ))}
        </ul>
        <p className="mt-1.5 text-[0.6875rem] text-muted">수행 실적 {RECORD_TOTAL}건(지명원)은 코드에 고정된 공개 자료라 여기에 세지 않습니다.</p>

        <p className="mt-5 text-xs font-semibold text-ink-2">
          CSV 샘플 <span className="font-normal text-muted">— 실제 필드명과 같은 헤더. 이 형식으로 채우면 바로 붙습니다.</span>
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {Object.entries(CSV_SAMPLES).map(([k, v]) => (
            <button key={k} onClick={() => download(k, v)} className="tap btn btn-ghost btn-sm">
              ⬇ {k}.csv
            </button>
          ))}
        </div>

        <p className="mt-5 text-xs font-semibold text-ink-2">
          필드 구조 · SSOT <span className="font-normal text-muted">— Entity마다 기준 데이터가 한 곳에만 있습니다</span>
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5" role="tablist" aria-label="Entity 선택">
          {ENTITIES.map((e) => (
            <button
              key={e.entity}
              role="tab"
              aria-selected={entity === e.entity}
              onClick={() => setEntity(e.entity)}
              className={`tap rounded-full px-3 py-1 text-xs font-semibold ${entity === e.entity ? "bg-shell text-white" : "border border-line text-ink-2 hover:bg-soft"}`}
            >
              {e.ko}
            </button>
          ))}
        </div>
        <div className="mt-3 rounded-xl border border-line bg-canvas p-4">
          <dl className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
            <div><dt className="text-muted">기준 위치 (지금)</dt><dd className="font-medium text-ink">{ent.sor.now}</dd></div>
            <div><dt className="text-muted">기준 위치 (실서비스)</dt><dd className="font-medium text-ink">{ent.sor.next}</dd></div>
            <div><dt className="text-muted">입력 주체</dt><dd className="text-ink-2">{ent.writer}</dd></div>
            <div><dt className="text-muted">업데이트</dt><dd className="text-ink-2">{ent.update}</dd></div>
            <div><dt className="text-muted">민감도 / 보관</dt><dd className="text-ink-2">{ent.sensitivity} · {ent.retention}</dd></div>
            <div><dt className="text-muted">AI 사용</dt><dd className="text-ink-2">{ent.ai}</dd></div>
          </dl>
          <table className="mt-3 w-full text-xs">
            <thead className="text-left text-muted">
              <tr><th className="py-1 pr-3 font-medium">필드</th><th className="py-1 pr-3 font-medium">형식</th><th className="py-1 font-medium">설명</th></tr>
            </thead>
            <tbody>
              {ent.fields.map((f) => (
                <tr key={f.key} className="border-t border-line align-top">
                  <td className="py-1.5 pr-3 font-mono text-[0.6875rem] font-semibold text-ink">{f.key}</td>
                  <td className="py-1.5 pr-3 text-muted">{f.type}</td>
                  <td className="py-1.5 text-ink-2">{f.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 이벤트 로그 — Event Tracking Ready */}
        <div className="mt-5 flex items-center justify-between">
          <p className="text-xs font-semibold text-ink-2">
            행동 이벤트 <span className="font-normal text-muted">— 최근 {events.length}건 · Primary Conversion 관련만 기록</span>
          </p>
          {events.length > 0 && (
            <button onClick={() => { clearEvents(); toast("이벤트 로그를 비웠습니다"); }} className="tap tap-pad text-[0.6875rem] font-semibold text-muted hover:text-ink">
              비우기
            </button>
          )}
        </div>
        <ul className="mt-2 max-h-48 divide-y divide-line overflow-y-auto rounded-xl border border-line scrollbar-thin" tabIndex={0} aria-label="행동 이벤트 목록">
          {events.length === 0 && <li className="p-3 text-xs text-muted">아직 기록된 이벤트가 없습니다. 고객 사이트에서 문의를 접수해 보세요.</li>}
          {events.slice(0, 40).map((e, i) => (
            <li key={i} className="flex items-center justify-between gap-3 px-3 py-1.5 text-xs">
              <span className="min-w-0 truncate">
                <b className="text-ink">{EVENT_LABELS[e.name] ?? e.name}</b>
                {e.props && Object.keys(e.props).length > 0 && (
                  <span className="ml-1.5 text-muted">{Object.entries(e.props).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${v}`).join(" · ")}</span>
                )}
              </span>
              <span className="shrink-0 tabular-nums text-muted">{fmtTime(e.at)}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[0.6875rem] text-muted">실서비스에서는 GA4 / PostHog / Supabase events 로 같은 이름 그대로 보냅니다.</p>
        </Fold>
      </Card>

      {/* ------------------------------- 화면 ------------------------------- */}
      <Card id="look" title="화면" desc="Theme · Font Scale · Motion — PC와 모바일, 미리보기 안까지 동일하게 적용됩니다.">
        <p className="text-xs font-semibold text-ink-2">
          Theme <span className="text-muted">— Canonical {THEMES.length}종 · 각 6개 토큰</span>
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="테마 선택">
          {THEMES.map((t) => (
            <button
              key={t.id}
              onClick={() => app.setTheme(t.id)}
              role="radio"
              aria-checked={app.theme === t.id}
              className={`tap hover-lift rounded-xl border-2 p-3 text-left ${app.theme === t.id ? "border-accent bg-accent/5" : "border-line hover:border-secondary"}`}
            >
              {/* 해당 테마의 6개 토큰 실시간 스와치 — shell / primary / secondary / accent / highlight / soft */}
              <span data-theme={t.id} className="flex gap-1" aria-hidden>
                {TOKENS.map((v) => (
                  <span key={v} className="h-5 w-5 rounded-md border border-black/8" style={{ background: `var(${v})` }} />
                ))}
              </span>
              <span className="mt-1.5 block text-[0.6875rem] font-bold text-ink">{t.name}</span>
              <span className={`text-[0.625rem] ${app.theme === t.id ? "font-semibold text-accent" : "text-muted"}`}>
                {app.theme === t.id ? "사용 중 ✓" : t.seed}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[0.6875rem] leading-relaxed text-muted">
          테마는 사이드바·강조·선택 상태만 바꿉니다. 본문 글자·표·카드 배경은 어떤 테마에서도 같은 Neutral을 씁니다.
          번호는 목록 순번이 아니라 표준 팔레트의 원본 번호입니다 — 실제로 쓰지 않는 색(와인·자주 계열)은 뺐고,
          그 테마를 쓰고 있었다면 가장 가까운 테마로 자동 전환됩니다.
        </p>

        <p className="mt-5 text-xs font-semibold text-ink-2">Font Scale</p>
        <div className="mt-2 flex gap-2">
          {(["md", "lg", "xl"] as FontScale[]).map((f) => (
            <button
              key={f}
              onClick={() => app.setFontScale(f)}
              aria-pressed={app.fontScale === f}
              className={`tap flex-1 rounded-lg border py-2.5 font-bold ${
                app.fontScale === f ? "border-shell bg-shell text-white" : "border-line text-ink-2 hover:bg-soft"
              } ${f === "md" ? "text-sm" : f === "lg" ? "text-base" : "text-lg"}`}
            >
              가 {f === "md" ? "기본" : f === "lg" ? "크게" : "매우 크게"}
            </button>
          ))}
        </div>
        <div className="mt-2 rounded-xl border border-line bg-canvas p-4">
          <p className="text-xs text-muted">미리보기 · 현재 {app.fontScale === "md" ? "기본" : app.fontScale === "lg" ? "크게" : "매우 크게"}</p>
          <p className="mt-1 font-bold text-ink">한국도로교통공단 포항운전면허시험장 사인 개선</p>
          <p className="mt-0.5 text-sm text-ink-2">제작 단계 · 납기 2026-09-18 · 예상 Margin 17.9%</p>
        </div>

        <label className="mt-5 flex items-center justify-between rounded-xl border border-line p-3.5">
          <span>
            <span className="block text-sm font-semibold text-ink">Motion 줄이기</span>
            <span className="text-xs text-muted">장식 애니메이션을 줄이고 상태 피드백은 유지합니다.</span>
          </span>
          <button
            role="switch"
            aria-label="Motion 줄이기"
            aria-checked={app.reducedMotion}
            onClick={() => app.setReducedMotion(!app.reducedMotion)}
            className="tap flex h-11 w-14 shrink-0 items-center justify-center rounded-lg"
          >
            <span className={`relative block h-6 w-11 rounded-full transition-colors ${app.reducedMotion ? "bg-accent" : "bg-line"}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${app.reducedMotion ? "left-[22px]" : "left-0.5"}`} />
            </span>
          </button>
        </label>
      </Card>

      {/* ------------------------------ 앱 설치 ----------------------------- */}
      <Card title="앱으로 설치" desc="폰 홈 화면에 올려 현장에서 아이콘으로 바로 엽니다.">
        <InstallCard />
      </Card>

      {/* -------------------------------- 데모 ------------------------------ */}
      <Card id="demo" title="데모" desc="현재 단계와 시연 도구입니다.">
        <div className="mb-3 rounded-xl bg-canvas px-3.5 py-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-ink-2">현재 단계</span>
            <span className="rounded-full bg-[var(--ic-sales)]/12 px-2.5 py-0.5 text-xs font-bold text-[var(--ink-sales)]">{app.deliveryStage}</span>
            <span className="text-xs text-muted">{STAGE_LABELS[app.deliveryStage]}</span>
          </div>
          {/* Delivery Stage 선언 — DEMO에서는 Baseline 대비 변화를 숨겨 시연 값으로 개선율을 만들지 않는다 */}
          <div className="mt-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Delivery Stage">
            {(["DEMO", "PILOT", "PRODUCTION"] as DeliveryStage[]).map((st) => (
              <button
                key={st}
                role="radio"
                aria-checked={app.deliveryStage === st}
                onClick={() => {
                  if (st !== "DEMO" && !window.confirm(`${st} 단계로 선언합니다. 실제 프로젝트 데이터가 들어와 있을 때만 사용하세요. 이후 KPI 화면에 Baseline 대비 변화가 표시됩니다.`)) return;
                  app.setDeliveryStage(st);
                  toast(`단계: ${st}`);
                }}
                className={`tap rounded-full px-3 py-1 text-xs font-semibold ${app.deliveryStage === st ? "bg-shell text-white" : "border border-line text-ink-2 hover:bg-soft"}`}
              >
                {st}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[0.6875rem] text-muted">DEMO → PILOT(실데이터 일부) → PRODUCTION(실사용). 단계를 올려도 시연 데이터가 실제 성과가 되지는 않습니다 — Baseline은 증빙 화면에서 별도로 잡습니다.</p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            onClick={() => window.dispatchEvent(new Event("shine-presentation"))}
            className="tap hover-lift rounded-xl border border-accent/40 bg-accent/5 p-4 text-left hover:bg-accent/10"
          >
            <span className="block text-sm font-bold text-ink">▶ 시연 모드 시작</span>
            <span className="text-xs text-muted">영업·심사용 13단계 Guided Product Demo</span>
          </button>
          <button
            onClick={() => window.dispatchEvent(new Event("shine-tutorial"))}
            className="tap hover-lift rounded-xl border border-line p-4 text-left hover:bg-soft"
          >
            <span className="block text-sm font-bold text-ink">튜토리얼 다시 보기</span>
            <span className="text-xs text-muted">5단계 가이드를 실제 화면 위에서 재생</span>
          </button>
          <button
            onClick={() => {
              // 실데이터를 쓰는 중이면 한 번 더 묻는다 — 예전에는 한 번 누르면 전부 사라졌다 (v20)
              if ((app.dataMode === "real" || app.pilotStartedAt) && !window.confirm("실제로 입력한 프로젝트·문의·기록까지 모두 시연 초기 상태로 바뀝니다.\n지금 상태는 설정 > 데이터의 '되돌리기 사본'에 남습니다. 계속할까요?")) return;
              if (!app.resetDemo()) return;
              try {
                localStorage.removeItem("shine-ax-tutorial-seen");
              } catch {}
              setResetDone(true);
              toast("데모 데이터가 초기 상태로 복원되었습니다");
              setTimeout(() => setResetDone(false), 2500);
            }}
            className="tap hover-lift rounded-xl border border-[var(--ic-risk)]/30 p-4 text-left hover:bg-[var(--ic-risk)]/5"
          >
            <span className="block text-sm font-bold text-[var(--ink-risk)]">{resetDone ? "초기화 완료 ✓" : "Demo Reset"}</span>
            <span className="text-xs text-muted">문의·진행 상태·Action 기록·테마를 초기 데모 상태로 복원</span>
          </button>
        </div>
      </Card>

      {/* --------------------------------- AI ------------------------------- */}
      <Card id="ai" title="AI" desc="AI가 어디에, 어떤 방식으로, 어느 수준까지 들어가는지입니다.">
        <div className="flex flex-wrap items-center gap-2">
          <AiReadyBadge />
          <span className="text-xs text-muted">
            엔진 {AI_SUMMARY.total}개 · 규칙 기반 {AI_SUMMARY.rule}개 · LLM 연결 {AI_SUMMARY.llmConnected}개
          </span>
        </div>
        <div className="mt-3 max-w-full overflow-x-auto rounded-xl border border-line scrollbar-thin" tabIndex={0} role="region" aria-label="AI 엔진 표">
          <table className="w-full min-w-[36rem] text-xs">
            <thead className="bg-canvas text-left text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">엔진</th>
                <th className="px-3 py-2 font-medium">방법</th>
                <th className="px-3 py-2 font-medium">자동화</th>
                <th className="px-3 py-2 font-medium">오류비용</th>
                <th className="px-3 py-2 font-medium">승인</th>
              </tr>
            </thead>
            <tbody>
              {AI_ENGINES.map((e) => (
                <tr key={e.id} className="border-t border-line align-top hover:bg-canvas">
                  <td className="px-3 py-2">
                    <span className="font-semibold text-ink">{e.name}</span>
                    <span className="mt-0.5 block text-[0.6875rem] text-muted">{e.question}</span>
                  </td>
                  <td className="px-3 py-2 text-ink-2">{METHOD_LABELS[e.method]}</td>
                  <td className="px-3 py-2 text-ink-2">{LEVEL_LABELS[e.level]}</td>
                  <td className="px-3 py-2 text-ink-2">{ERROR_COST_LABELS[e.errorCost].split(" ")[0]}</td>
                  <td className="px-3 py-2 text-ink-2">{e.approval}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[0.6875rem] leading-relaxed text-muted">
          지금 {AI_SUMMARY.total}개 엔진은 모두 조건·수식·기준값으로 돌아갑니다. 규칙으로 충분한 곳에 AI라는 이름을 붙이지 않았고,
          오류비용이 높은 견적 확정은 어떤 단계에서도 사람이 승인합니다. LLM은 사유를 문장으로 쓰거나 공고문을
          읽는 곳에만 붙일 계획입니다.
        </p>
      </Card>

      {/* ------------------------- 기술 · 사업화 자산 ------------------------ */}
      <Card title="기술 · 사업화 자산" desc="실제로 있는 것만 실제 상태로 표시합니다.">
        <p className="text-xs font-semibold text-ink-2">인증 · 등록 ({CREDENTIALS.length}종)</p>
        <ul className="mt-2 grid gap-1.5 sm:grid-cols-2">
          {CREDENTIALS.map((c) => (
            <li key={c.label} className="flex items-start justify-between gap-2 rounded-lg bg-canvas px-3 py-2 text-xs">
              <span className="text-ink">{c.label}</span>
              <span className="shrink-0 tabular-nums text-muted">{c.date}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs font-semibold text-ink-2">직접생산확인 등재 품목 (7)</p>
        <p className="mt-1 text-xs text-ink-2">{DIRECT_PRODUCTION.join(" · ")}</p>

        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <Asset label="특허" value="해당없음" note="출원 이력 없음. AX 운영 데이터가 쌓인 뒤 '유사실적 매칭·견적 원가 추정' 구조의 출원 여부를 검토 (재검토: 12개월 운영 후)" />
          <Asset label="벤처기업 확인" value="해당없음" note="현재 미보유. 창업기업(~2027.08)·여성기업(~2027.06) 확인은 보유" />
          <Asset label="연구개발 조직" value="해당없음" note="연구개발전담부서 미설치" />
        </div>
        <p className="mt-3 text-[0.6875rem] leading-relaxed text-muted">
          출원하지 않은 특허를 출원된 것처럼, 없는 조직을 있는 것처럼 표시하지 않습니다. 이 화면은 정책기관 심사용
          장식이 아니라 회사의 현재 상태표입니다.
        </p>
      </Card>
    </div>
  );
}

/** 구획 하나. 폰에서는 제목만 보이고 눌러 편다(v29 — 열세 화면을 내려가던 것을 한 화면으로). PC에서는 늘 펼쳐 있다.
    주소(#backup)나 바로가기로 오면 그 구획이 저절로 펴진다 */
const OPEN = "shine-open-card";
function useFold(id?: string, wrapped = false) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const go = (h: string) => {
      const el = h ? document.getElementById(h) : null;
      if (!el || !box.current || !(h === id || box.current.contains(el) || (wrapped && el.contains(box.current)))) return;
      setOpen(true);
      if (window.innerWidth < 640) setTimeout(() => el.scrollIntoView({ block: "start" }), 60);
    };
    const onHash = () => go(decodeURIComponent(location.hash.slice(1)));
    const onAsk = (e: Event) => go((e as CustomEvent<string>).detail);
    onHash();
    window.addEventListener("hashchange", onHash); window.addEventListener(OPEN, onAsk);
    return () => { window.removeEventListener("hashchange", onHash); window.removeEventListener(OPEN, onAsk); };
  }, [id, wrapped]);
  return { open, setOpen, box };
}
const Chevron = ({ open }: { open: boolean }) => <svg viewBox="0 0 24 24" className={`h-4 w-4 shrink-0 text-muted transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>;

function Card({ id, title, desc, children }: { id?: string; title: string; desc: string; children: React.ReactNode }) {
  const { open, setOpen, box } = useFold(id, true);
  return (
    <section ref={box} id={id} className="scroll-mt-32 min-w-0 max-w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-sm sm:p-6">
      <div className="hidden sm:block">
        <h2 className="font-bold text-ink">{title}</h2>
        <p className="mt-0.5 text-xs text-muted">{desc}</p>
      </div>
      <h2 className="sm:hidden">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="tap flex min-h-16 w-full items-center justify-between gap-3 px-5 py-3 text-left hover:bg-soft">
          <span className="min-w-0"><span className="block font-bold text-ink">{title}</span><span className={`mt-0.5 block text-xs font-normal leading-snug text-muted ${open ? "" : "line-clamp-2"}`}>{desc}</span></span>
          <Chevron open={open} />
        </button>
      </h2>
      <div className={`px-5 pb-5 pt-1 sm:mt-4 sm:p-0 ${open ? "" : "max-sm:hidden"}`}>{children}</div>
    </section>
  );
}

/** 구획 안에서 한 번 더 접는 것 — 폰에서만 접힌다 */
function Fold({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  const { open, setOpen, box } = useFold();
  return (
    <section ref={box} className="mt-5 sm:mt-6">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="tap flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-2 text-left hover:bg-soft sm:hidden">
        <span className="min-w-0"><span className="block text-xs font-bold text-ink">{title}</span><span className="block truncate text-[0.6875rem] text-muted">{desc}</span></span>
        <Chevron open={open} />
      </button>
      <div className={open ? "mt-3 sm:mt-0" : "max-sm:hidden"}>{children}</div>
    </section>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg bg-canvas px-3.5 py-2.5">
      <span className="text-ink-2">{k}</span>
      <span className="font-semibold text-ink">{v}</span>
    </li>
  );
}

function Asset({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-line p-3">
      <p className="text-[0.6875rem] font-bold tracking-wide text-muted">{label}</p>
      <p className="mt-0.5 text-sm font-bold text-ink">{value}</p>
      <p className="mt-1 text-[0.6875rem] leading-relaxed text-muted">{note}</p>
    </div>
  );
}
