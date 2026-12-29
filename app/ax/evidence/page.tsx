"use client";

import Link from "next/link";
import { useApp } from "@/lib/store";
import { IMG, portfolio } from "@/lib/data";
import { PageHeader } from "@/components/ax/PageHeader";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { COMPANY, CREDENTIALS } from "@/lib/company";
import { BUSINESS_RECORDS, RECORD_TOTAL } from "@/lib/records";
import { MONEY_KPIS, KPI_KIND_LABELS } from "@/lib/kpi";
import { fmtTime, STAGE_LABELS } from "@/lib/store";
import { toast } from "@/components/Toast";
import { buildEvidence, evidenceCsv, EVIDENCE_TYPES } from "@/lib/evidence";
import { useAllOrders, useBids, useKpiNow, useVisibleBidStates } from "@/lib/hooks";
import { track } from "@/lib/events";
import { saveCsv, copyText } from "@/lib/file";
import { localDate } from "@/lib/date";
import { CLOSEOUT_DOCS, isSeedProjectId } from "@/lib/data";
import { ink } from "@/components/ax/stage";
import { photoCount } from "@/lib/photo";
import { boardHref } from "@/components/ax/photo/PhotoPanel";

export default function EvidencePage() {
  const { projects, archivedProjects, hydrated, inquiries, actionLog, actionStates, weeklyReviews, deliveryStage, baselines, captureBaseline, dataMode, pilotStartedAt, setCloseout, role } = useApp();
  const allBids = useBids();
  const allOrders = useAllOrders();
  const visibleBidStates = useVisibleBidStates();
  const kpi = useKpiNow();
  if (!hydrated) return <AxSkeleton variant="cards" />;
  const seedBids = allBids;
  const canSeeMoney = role !== "staff";
  const now: Record<string, string> = canSeeMoney ? kpi : { ...kpi, "margin-miss": "권한 제한" };
  const baseline = baselines.length ? baselines[baselines.length - 1] : null;
  /* DEMO 단계에서는 Baseline 대비 변화를 계산하지 않는다 — 시연 값으로 개선율을 만들지 않기 위해 */
  const showDelta = deliveryStage !== "DEMO" && !!baseline && baseline.stage !== "DEMO";

  /* Evidence Log — 사람이 무엇을 했는지가 남는다 (v3.0 §9 Evidence Type). 화면과 CSV가 같은 목록 */
  const evidenceAll = buildEvidence({
    // 보관한 건의 이력도 증빙에는 남긴다 — 목록에서 치웠을 뿐 있었던 일이다
    projects: [...projects, ...archivedProjects],
    orders: allOrders,
    inquiries, actionLog, actionStates, baselines, weeklyReviews,
    bidStates: visibleBidStates,
    hideMoney: !canSeeMoney,
    bidName: (id) => seedBids.find((b) => b.id === id)?.institution ?? id,
  });
  const decidedBids = allBids.filter((b) => b.record?.result);
  /* v19 — 실데이터 모드에서는 PILOT 시작 이후 기록만 증빙으로 센다(시연 기록이 실증에 섞이지 않게) */
  const pilotCut = dataMode === "real" && pilotStartedAt ? pilotStartedAt : null;
  const hiddenBefore = pilotCut ? evidenceAll.filter((e) => e.at < pilotCut).length : 0;
  const evidence = pilotCut ? evidenceAll.filter((e) => e.at >= pilotCut) : evidenceAll;
  const csv = () => evidenceCsv(evidence, MONEY_KPIS.map((k) => ({ name: k.name, value: now[k.id] ?? "—", stage: deliveryStage })));
  const downloadCsv = () => {
    saveCsv(`shine-evidence-${localDate()}.csv`, csv());
    track("export_evidence", { rows: evidence.length, how: "csv" });
    toast("Evidence Log를 CSV로 내려받았습니다");
  };
  const copyCsv = async () => {
    const ok = await copyText(csv());
    toast(ok ? "Evidence Log를 복사했습니다 — 엑셀·시트에 붙여넣으세요" : "복사할 수 없습니다 — CSV 다운로드를 이용하세요", ok ? "ok" : "info");
    track("export_evidence", { rows: evidence.length, how: "copy" });
  };
  const EV_TONE: Record<string, string> = { RESULT: "var(--ic-evidence)", ACTION: "var(--ic-overview)", RISK: "var(--ic-risk)", CUSTOMER: "var(--ic-crm)", BASELINE: "var(--ic-system)", BID: "var(--ic-sales)", SCHEDULE: "var(--ic-partner)", ADOPTION: "var(--ic-ai)" };

  const completed = projects.filter((p) => p.stage === "완료");
  /* 제출용 인쇄물에는 시연 프로젝트를 넣지 않는다 — 실제 기관 이름이 붙은 가상 건이 실적으로 나가면 안 된다 (v20) */
  const completedReal = completed.filter((p) => !isSeedProjectId(p.id));
  const docsOf = (p: (typeof completed)[number]) => CLOSEOUT_DOCS.filter((d) => p.closeout?.[d]).length;
  const withPhoto = completed.filter((p) => p.closeout?.["준공 사진"]).length;
  const fullDocs = completed.filter((p) => docsOf(p) === CLOSEOUT_DOCS.length).length;

  const today = new Date().toLocaleDateString("ko-KR");

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <PageHeader
        title="증빙 · 리포트"
        purpose="완료된 프로젝트의 증빙을 모아 봅니다. 실적 요약은 그대로 인쇄하거나 PDF로 저장해 제출자료로 쓸 수 있습니다."
        stat={`완료 ${completed.length}건`}
      >
        {dataMode === "real" && pilotStartedAt && <Link href="/ax/evidence/report" className="tap btn btn-ghost btn-sm no-print">📈 PILOT 보고서</Link>}
        <button onClick={() => window.print()} className="tap hover-lift btn btn-primary btn-sm no-print">
          🖨 실적 요약 인쇄 / PDF
        </button>
      </PageHeader>

      {/* 인쇄 전용 실적 요약 — 화면에서는 숨김 */}
      <div className="hidden print-area">
        <div className="print-block mb-6 border-b-2 border-black pb-4">
          <p className="text-sm">
            {COMPANY.name} · 대표이사 {COMPANY.ceo} · 사업자등록번호 {COMPANY.bizNo}
          </p>
          <p className="text-sm">
            {COMPANY.address} · TEL {COMPANY.tel} · E {COMPANY.email}
          </p>
          <h1 className="mt-2 text-2xl font-black">수행 실적 요약</h1>
          <p className="mt-1 text-sm">발행일 {today} · 본 자료는 내부 관리 시스템에서 생성되었습니다.</p>
        </div>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b-2 border-black text-left">
              <th className="py-2 pr-3">발주처</th>
              <th className="py-2 pr-3">프로젝트</th>
              <th className="py-2 pr-3">분야</th>
              <th className="py-2 pr-3">완료(예정)일</th>
              <th className="py-2">수행 범위</th>
            </tr>
          </thead>
          <tbody>
            {completedReal.map((p) => (
              <tr key={p.id} className="print-block border-b border-gray-400">
                <td className="py-2 pr-3 font-bold">{p.client}</td>
                <td className="py-2 pr-3">{p.name}</td>
                <td className="py-2 pr-3">{p.category}</td>
                <td className="py-2 pr-3">{p.deadline}</td>
                <td className="py-2">디자인 · 제작 · 시공</td>
              </tr>
            ))}
            {portfolio.map((w) => (
              <tr key={w.id} className="print-block border-b border-gray-400">
                <td className="py-2 pr-3 font-bold">{w.client}</td>
                <td className="py-2 pr-3">{w.title}</td>
                <td className="py-2 pr-3">{w.category}</td>
                <td className="py-2 pr-3">{w.year}</td>
                <td className="py-2">{w.scope.join(" · ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="print-block mt-5 text-xs">
          사진 증빙 보유 {completedReal.filter((p) => p.closeout?.["준공 사진"]).length + portfolio.length}건 · 보유 자격:{" "}
          {CREDENTIALS.map((c) => c.label).join(" · ")}
        </p>

        {/* Money KPI 계약 + Evidence Log — 제출자료에도 Baseline 상태를 정직하게 */}
        <div className="print-block mt-8 border-t-2 border-black pt-4">
          <h2 className="text-lg font-black">Money KPI 계약 — 단계 {deliveryStage} · Baseline {baseline ? (baseline.stage === "DEMO" ? "DEMO 스냅샷(실증 아님)" : "MEASURING") : "UNKNOWN"}</h2>
          <table className="mt-2 w-full border-collapse text-xs">
            <thead><tr className="border-b border-black text-left"><th className="py-1 pr-2">종류</th><th className="py-1 pr-2">KPI</th><th className="py-1 pr-2">측정</th><th className="py-1">현재값({deliveryStage})</th></tr></thead>
            <tbody>
              {MONEY_KPIS.map((k) => (
                <tr key={k.id} className="print-block border-b border-gray-300">
                  <td className="py-1 pr-2">{KPI_KIND_LABELS[k.kind]}</td><td className="py-1 pr-2 font-semibold">{k.name}</td><td className="py-1 pr-2">{k.measurement}</td><td className="py-1 tabular-nums">{now[k.id] ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[0.625rem]">개선율은 Baseline 확정(PILOT 4주) 이후에만 산출합니다.</p>
        </div>
        {decidedBids.length > 0 && (
          <div className="print-block mt-6">
            <h2 className="text-lg font-black">입찰 결과 ({decidedBids.length}건)</h2>
            <table className="mt-2 w-full border-collapse text-xs">
              <thead><tr className="border-b border-black text-left"><th className="py-1 pr-2">발주기관</th><th className="py-1 pr-2">사업명</th><th className="py-1 pr-2">마감</th><th className="py-1 pr-2">추정가</th><th className="py-1">결과</th></tr></thead>
              <tbody>
                {decidedBids.map((b) => (
                  <tr key={b.id} className="print-block border-b border-gray-300"><td className="py-1 pr-2 font-semibold">{b.institution}</td><td className="py-1 pr-2">{b.project}</td><td className="py-1 pr-2">{b.deadline}</td><td className="py-1 pr-2 tabular-nums">{b.amount.toLocaleString()}원</td><td className="py-1">{b.record?.result}{b.record?.note ? ` — ${b.record.note}` : ""}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="print-block mt-6">
          <h2 className="text-lg font-black">Evidence Log ({evidence.length}건)</h2>
          <ul className="mt-1.5">
            {evidence.slice(0, 80).map((e, i) => (
              <li key={i} className="print-block border-b border-gray-300 py-1 text-[0.6875rem]">
                [{e.type}] {fmtTime(e.at) ?? e.at} — {e.note}
              </li>
            ))}
          </ul>
        </div>

        {/* 지명원 기업실적 전체 */}
        <div className="print-block mt-8 border-t-2 border-black pt-4">
          <h2 className="text-lg font-black">전체 수행 실적 ({RECORD_TOTAL}건)</h2>
          <p className="mt-1 text-xs">출처: ㈜샤인디자인 지명원 기업실적 · 계약금액 미기재</p>
        </div>
        {BUSINESS_RECORDS.map((g) => (
          <div key={g.period} className="mt-4">
            <p className="print-block border-b border-black pb-1 text-sm font-black">
              {g.period} ({g.items.length}건)
            </p>
            <ul className="mt-1.5 grid grid-cols-2 gap-x-6">
              {g.items.map((it) => (
                <li key={it} className="print-block border-b border-gray-300 py-1 text-[0.6875rem] leading-snug">
                  {it}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="no-print relative hidden overflow-hidden rounded-2xl sm:block">
        <img src={IMG.axEvidence} alt="프로젝트 증빙 리포트" className="h-36 w-full object-cover sm:h-44" style={{ objectPosition: "50% 40%" }} />
        <div className="absolute inset-0 bg-gradient-to-r from-shell/90 to-shell/40" />
        <div className="absolute inset-0 flex flex-col justify-center px-5 sm:px-7">
          <h2 className="text-lg font-black text-white sm:text-xl">증빙 · 리포트</h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-nav-inactive sm:text-[0.8125rem]">
            완료된 프로젝트는 납품 증빙 → 포트폴리오 자산 → 유사실적 → 입찰 신뢰도로 이어집니다.
          </p>
        </div>
      </div>

      {/* Completed → evidence records */}
      <section id="closeout" className="scroll-mt-24 rounded-2xl border border-line bg-surface p-5 shadow-sm">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-ink">완료 프로젝트 증빙 <span className="text-xs font-normal text-muted">({completed.length}건)</span></h3>
          <Link href="/ax/pipeline" className="tap tap-pad text-xs font-semibold text-muted hover:text-ink">파이프라인 →</Link>
        </div>
        {completed.length === 0 ? (
          <p className="mt-4 rounded-xl bg-canvas p-4 text-sm text-muted">
            아직 완료 처리된 프로젝트가 없습니다. 파이프라인에서 프로젝트를 완료하면 이곳에 증빙 레코드가 생성됩니다.
          </p>
        ) : (
          <ul className="mt-4 grid gap-3 lg:grid-cols-2">
            {completed.map((p) => (
              <li key={p.id} className="rounded-xl border border-line p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-bold text-ink">{p.client}</p>
                    <p className="text-sm text-ink-2">{p.name}</p>
                  </div>
                  <span className="rounded-full bg-[var(--ic-evidence)]/12 px-2 py-0.5 text-[0.625rem] font-bold text-[var(--ink-evidence)]">완료</span>
                </div>
                {/* 사람이 확인한 서류만 ✓ — 예전에는 완료하면 4종이 모두 있는 것처럼 표시됐다 (v20) */}
                <div className="mt-3 grid grid-cols-2 gap-2 text-[0.6875rem]" role="group" aria-label={`${p.client} 완료 증빙`}>
                  {CLOSEOUT_DOCS.map((d) => {
                    const at = p.closeout?.[d];
                    return (
                      <button
                        key={d}
                        type="button"
                        role="checkbox"
                        aria-checked={!!at}
                        onClick={() => setCloseout(p.id, d, !at)}
                        className={`tap flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left ${at ? "border-transparent bg-[var(--ic-evidence)]/10 font-semibold text-ink" : "border-line bg-surface text-muted hover:bg-soft"}`}
                      >
                        <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[0.625rem] font-black ${at ? "border-[var(--ic-evidence)] bg-[var(--ic-evidence)] text-white" : "border-line"}`} aria-hidden>{at ? "✓" : ""}</span>
                        <span className="min-w-0">{d}</span>
                      </button>
                    );
                  })}
                </div>
                {photoCount(p) > 0 && <Link href={boardHref(p.id)} className="tap mt-2 flex items-center justify-between rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink-2 hover:bg-soft"><span>사진 {photoCount(p)}장{photoCount(p, "준공") ? ` · 준공 ${photoCount(p, "준공")}` : ""}</span><span className="text-accent">사진대지 →</span></Link>}
                <p className="mt-2 text-[0.6875rem] text-muted">확인한 증빙 {docsOf(p)}/{CLOSEOUT_DOCS.length} — 실제로 받아 둔 것만 체크하세요</p>
                <p className="mt-1 text-[0.6875rem] text-muted">→ 고객 사이트 &lsquo;최근 완료된 프로젝트&rsquo;와 입찰 유사실적에 연결됨</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Money KPI 계약 — Baseline 없이는 개선율을 말하지 않는다 */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-ink">
            Money KPI 계약 <span className="text-xs font-normal text-muted">— Cost · Revenue · Scale</span>
          </h3>
          <span className="rounded-full bg-[var(--ic-system)]/12 px-2.5 py-0.5 text-[0.6875rem] font-bold text-[var(--ink-system)]">
            BASELINE: {baseline ? (baseline.stage === "DEMO" ? "DEMO 스냅샷 (실증 아님)" : `MEASURING · ${fmtTime(baseline.at)}`) : "UNKNOWN"}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted">
          {deliveryStage === "DEMO"
            ? "현재 단계 DEMO — 아래 '현재값'은 시연 데이터 계산이며 개선율이 아닙니다. Baseline 대비 변화는 PILOT 이상에서만 표시합니다."
            : `현재 단계 ${STAGE_LABELS[deliveryStage]} — Baseline 스냅샷 이후의 변화를 함께 표시합니다. 4주 이상 측정한 뒤 확정하세요.`}
        </p>
        {/* Baseline 메커니즘 — 지금 값을 시각과 함께 고정한다. DEMO에서 찍은 스냅샷은 '실증 아님'으로 표기된다 */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              const note = window.prompt("스냅샷 메모 (선택) — 예: PILOT 1주차", "");
              if (note === null) return;
              captureBaseline(now, note.trim() || undefined);
              toast(deliveryStage === "DEMO" ? "DEMO 스냅샷을 저장했습니다 — 실증 Baseline이 아닙니다" : "Baseline 스냅샷을 저장했습니다");
            }}
            className="tap btn btn-ghost btn-sm"
          >
            ⏱ 지금 값을 Baseline 스냅샷으로 저장
          </button>
          <span className="text-[0.6875rem] text-muted">스냅샷 {baselines.length}건 · Evidence Log에 BASELINE으로 남습니다</span>
        </div>
        <ul className="mt-3 grid gap-2 md:grid-cols-2">
          {MONEY_KPIS.map((k) => (
            <li key={k.id} className="rounded-xl border border-line p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-md bg-soft px-1.5 py-0.5 text-[0.625rem] font-bold text-ink-2">{KPI_KIND_LABELS[k.kind]}</span>
                <span className="text-[0.6875rem] tabular-nums text-muted">
                  현재값({deliveryStage === "DEMO" ? "Demo" : deliveryStage}) <b className="text-ink">{now[k.id] ?? "—"}</b>
                  {showDelta && (canSeeMoney || k.id !== "margin-miss") && baseline?.values[k.id] && baseline.values[k.id] !== "—" && (
                    <span className="ml-1.5 text-[var(--ink-overview)]">Baseline {baseline.values[k.id]} → 측정 중</span>
                  )}
                </span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-ink">{k.name}</p>
              <p className="mt-0.5 text-[0.75rem] text-ink-2">{k.definition}</p>
              <p className="mt-1.5 text-[0.6875rem] text-muted">측정: {k.measurement}</p>
              <p className="text-[0.6875rem] text-muted">Constraint: {k.constraint}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Evidence Log */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-ink">
            Evidence Log <span className="text-xs font-normal text-muted">({evidence.length}건)</span>
          </h3>
          <div className="flex flex-wrap gap-1">
            {EVIDENCE_TYPES.map((t) => (
              <span key={t} className="rounded-md px-1.5 py-0.5 text-[0.625rem] font-bold" style={{ color: ink(EV_TONE[t]), background: `color-mix(in srgb, ${EV_TONE[t]} 12%, transparent)` }}>
                {t}
              </span>
            ))}
          </div>
        </div>
        <p className="mt-1 text-xs text-muted">추천 → 사람의 결정 → 결과가 시간순으로 남습니다. 12주 실증 종료 시 Evidence Pack의 재료가 됩니다.</p>
        {pilotCut && (
          <p className="mt-1 text-xs font-semibold text-[var(--ink-system)]" data-testid="pilot-cut">
            PILOT 시작({fmtTime(pilotCut)}) 이후 기록만 셉니다{hiddenBefore ? ` — 그 전 시연 기록 ${hiddenBefore}건은 숨김` : ""}.
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <button onClick={downloadCsv} disabled={evidence.length === 0} className="tap btn btn-ghost btn-sm disabled:opacity-50">⬇ CSV 내보내기</button>
          <button onClick={copyCsv} disabled={evidence.length === 0} className="tap btn btn-ghost btn-sm disabled:opacity-50">⎘ 복사 (KPI 현재값 포함)</button>
        </div>
        {evidence.length === 0 ? (
          <p className="mt-3 rounded-xl bg-canvas p-4 text-sm text-muted">
            아직 기록이 없습니다. 대시보드 &lsquo;오늘 할 일&rsquo;에서 Action을 확인·완료하거나, 고객 문의를 접수하면 여기에 쌓입니다.
          </p>
        ) : (
          <ul className="mt-3 max-h-72 divide-y divide-line overflow-y-auto scrollbar-thin" tabIndex={0} aria-label="Evidence Log 목록">
            {evidence.slice(0, 50).map((e, i) => (
              <li key={i} className="flex items-center gap-3 py-2 text-xs">
                <span className="w-16 shrink-0 rounded-md px-1.5 py-0.5 text-center text-[0.625rem] font-bold" style={{ color: ink(EV_TONE[e.type]), background: `color-mix(in srgb, ${EV_TONE[e.type]} 12%, transparent)` }}>
                  {e.type}
                </span>
                <span className="min-w-0 flex-1 truncate text-ink-2" title={e.note}>{e.note}{e.by && <span className="ml-1.5 text-muted">— {e.by}</span>}</span>
                <span className="shrink-0 tabular-nums text-muted">{fmtTime(e.at) ?? e.at}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Closed loop diagram */}
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-sm">
        <h3 className="font-bold text-ink">Closed Loop — 완료가 곧 다음 수주의 자산</h3>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[0.75rem] font-semibold">
          {["고객 문의", "프로젝트 Pipeline", "디자인·견적", "제작 파트너", "설치", "증빙", "포트폴리오 자산", "다음 입찰·영업"].map((s, i, arr) => (
            <span key={s} className="flex items-center gap-2">
              <span className={`rounded-full px-3 py-1.5 ${i >= 5 ? "bg-accent/15 text-accent" : "bg-soft text-ink-2"}`}>{s}</span>
              {i < arr.length - 1 && <span className="text-muted" aria-hidden>→</span>}
            </span>
          ))}
        </div>
      </section>

      {/* Portfolio asset count */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
          <p className="text-xs text-muted">지명원 누적 실적</p>
          <p className="mt-1 text-xl font-black text-ink">{RECORD_TOTAL}건</p>
          <p className="text-[0.6875rem] text-muted">2013 ~ 2025 · 유사실적 근거</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
          <p className="text-xs text-muted">사진 증빙 보유</p>
          <p className="mt-1 text-xl font-black text-ink">{portfolio.length + withPhoto}건</p>
          <p className="text-[0.6875rem] text-muted">공개 {portfolio.length} + 준공 사진 확인 {withPhoto}</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
          <p className="text-xs text-muted">보유 자격·등록</p>
          <p className="mt-1 text-xl font-black text-ink">{CREDENTIALS.length}종</p>
          <p className="text-[0.6875rem] text-muted">직접생산확인 7개 품목 포함</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4 shadow-sm">
          <p className="text-xs text-muted">증빙 4종 완비</p>
          <p className="mt-1 text-xl font-black text-ink">{fullDocs}건</p>
          <p className="text-[0.6875rem] text-muted">완료 {completed.length}건 중 · 유사실적 제출 가능</p>
        </div>
      </section>
    </div>
  );
}
