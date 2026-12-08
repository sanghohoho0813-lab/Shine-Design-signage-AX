"use client";

import Link from "next/link";
import { useApp } from "@/lib/store";
import { STAGES, fmtKRWshort, costTotal, IMG } from "@/lib/data";
import { partnerSummary } from "@/lib/production";
import { useBids, useOrders, todayIso as todayLocal } from "@/lib/hooks";
import { PilotReadiness, usePilotGates } from "@/components/ax/Pilot";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { ActionStateControl } from "@/components/ax/ActionState";
import { AiReadyBadge } from "@/components/ax/AiReady";
import { Provenance } from "@/components/ax/Provenance";

export default function AxDashboard() {
  const { projects, inquiries, role, hydrated, actionStates, axOwner, team, dataMode } = useApp();
  const seedBids = useBids();
  const seedProduction = useOrders();
  const pilot = usePilotGates();
  const todayIso = todayLocal();
  if (!hydrated) return <AxSkeleton variant="dashboard" />;
  /* 실데이터 모드에서는 지난 추이가 없다 — 시연용 8주 스파크라인을 그리지 않는다(지어낸 추이 금지) */
  const demoTrend = dataMode === "demo";

  const active = projects.filter((p) => p.stage !== "완료");
  const making = projects.filter((p) => p.stage === "제작");
  const installing = projects.filter((p) => p.stage === "설치");
  const quoting = projects.filter((p) => p.stage === "견적" || p.stage === "디자인");
  const revenue = active.reduce((s, p) => s + p.budget, 0);
  /* Margin은 원가가 입력된 진행 프로젝트로만 계산한다 — 원가 0으로 치면 100%가 되어 지어낸 숫자가 된다 (v19) */
  const costed = active.filter((p) => p.budget > 0 && costTotal(p.costs) > 0);
  const costedRevenue = costed.reduce((s, p) => s + p.budget, 0);
  const cost = costed.reduce((s, p) => s + costTotal(p.costs), 0);
  const margin: number | null = costedRevenue ? ((costedRevenue - cost) / costedRevenue) * 100 : null;
  const costBasis = `원가 입력 ${costed.length}/${active.length}건 기준`;
  const risky = projects.filter((p) => p.risk === "높음");
  const canSeeMoney = role === "ceo";

  // 최근 8주 추이 (DEMO) — 스파크라인용
  const kpis = [
    { label: "진행 프로젝트", value: `${active.length}건`, delta: "▲ 신규 문의 " + inquiries.length + "건", href: "/ax/pipeline", spark: [5, 6, 6, 7, 7, 8, 8, active.length] },
    { label: "견적·디자인 단계", value: `${quoting.length}건`, delta: "이번달 견적 예정", href: "/ax/quotes", spark: [1, 2, 1, 3, 2, 2, 3, quoting.length] },
    { label: "제작 진행", value: `${making.length}건`, delta: `발주 ${seedProduction.filter((m) => m.status === "제작중").length}건 제작중`, href: "/ax/production", spark: [1, 1, 2, 1, 2, 3, 2, making.length] },
    { label: "설치 예정", value: `${installing.length}건`, delta: "이번주 일정 확인", href: "/ax/pipeline", spark: [0, 1, 1, 2, 1, 1, 2, installing.length] },
    canSeeMoney
      ? { label: "예상 매출", value: fmtKRWshort(revenue), delta: "진행 프로젝트 합계", href: "/ax/quotes", spark: [1.2, 1.4, 1.3, 1.6, 1.8, 1.7, 2.0, revenue / 100000000] }
      : { label: "예상 매출", value: "권한 제한", delta: "대표 전용 지표", href: "/ax/settings" },
    canSeeMoney
      ? margin === null
        ? { label: "예상 Margin", value: "—", delta: active.length ? "원가 입력된 프로젝트 없음" : "진행 프로젝트 없음", href: "/ax/quotes" }
        : { label: "예상 Margin", value: margin.toFixed(1) + "%", delta: `${margin >= 30 ? "▲ 목표(30%) 이상" : "▼ 목표(30%) 미만"}${costed.length < active.length ? ` · ${costBasis}` : ""}`, href: "/ax/quotes", spark: [28, 27, 29, 26, 28, 27, 26, margin], warn: margin < 30 }
      : { label: "예상 Margin", value: "권한 제한", delta: "대표 전용 지표", href: "/ax/settings" },
    { label: "입찰 준비 건", value: `${seedBids.length}건`, delta: seedBids.length ? `준비도 최고 ${Math.max(...seedBids.map((b) => b.readiness))}%` : "등록된 입찰 없음", href: "/ax/bids", spark: [1, 1, 2, 2, 3, 3, 4, seedBids.length] },
    { label: "리스크 프로젝트", value: `${risky.length}건`, delta: risky.length ? "즉시 확인 필요" : "안정", href: "/ax/briefing", spark: [0, 1, 1, 0, 1, 2, 1, risky.length], warn: risky.length > 0 },
  ] as { label: string; value: string; delta: string; href: string; spark?: number[]; warn?: boolean }[];
  if (!demoTrend) kpis.forEach((k) => delete k.spark);

  /* 오늘 할 일 — 데이터에서 자동으로 뽑아낸 실행 목록 */
  const todo: { id: string; label: string; why: string; href: string; tone: string }[] = [];
  risky.forEach((p) =>
    todo.push({
      id: "risk-" + p.id,
      label: `${p.client} 일정 확인`,
      why: p.riskNote ?? "리스크 높음",
      href: "/ax/pipeline",
      tone: "var(--ic-risk)",
    }),
  );
  seedProduction
    .filter((m) => m.status === "검수대기")
    .forEach((m) =>
      todo.push({
        id: "qc-" + m.id,
        label: `${m.partner} 검수 처리`,
        why: `${m.item} · 납기 ${m.due}`,
        href: "/ax/production",
        tone: "var(--ic-sales)",
      }),
    );
  inquiries
    .filter((q) => q.axStatus === "접수")
    .forEach((q) =>
      todo.push({
        id: "inq-" + q.id,
        label: "신규 문의 응대",
        why: `${q.clientType} · ${q.projectType} · ${q.name}`,
        href: "/ax/pipeline",
        tone: "var(--ic-overview)",
      }),
    );
  projects
    .filter((p) => p.costs && p.stage !== "완료" && (p.budget - costTotal(p.costs)) / p.budget < 0.25)
    .forEach((p) =>
      todo.push({
        id: "mg-" + p.id,
        label: `${p.client} 견적 재검토`,
        why: `예상 Margin ${(((p.budget - costTotal(p.costs)) / p.budget) * 100).toFixed(1)}% — 목표 미달`,
        href: "/ax/quotes",
        tone: "var(--ic-sales)",
      }),
    );
  // 입찰: 결과가 없는 건 중 마감이 가장 가까운 것 + 마감 D-7 이내 전부
  const openBids = [...seedBids].filter((b) => !b.record?.result).sort((a, b) => a.deadline.localeCompare(b.deadline));
  openBids.forEach((b, i) => {
    const days = Math.ceil((new Date(b.deadline + "T00:00:00").getTime() - Date.now()) / 86400000);
    if (i === 0 || days <= 7) {
      todo.push({
        id: "bid-" + b.id,
        label: `${b.institution} 입찰 서류 점검`,
        why: `마감 ${b.deadline}${days >= 0 ? ` (D-${days})` : " (마감 지남)"} · 준비도 ${b.readiness}%`,
        href: "/ax/bids",
        tone: "var(--ic-crm)",
      });
    }
  });
  // v15 — 지난 납기 · 원가 미입력 (Schedule Guard · Margin Guard 규칙)
  projects
    .filter((p) => p.stage !== "완료" && /^\d{4}-\d{2}-\d{2}$/.test(p.deadline) && p.deadline < todayIso)
    .forEach((p) =>
      todo.push({
        id: "late-" + p.id,
        label: `${p.client} 납기 조정 또는 완료 처리`,
        why: `납기 ${p.deadline} 지남 · 현재 ${p.stage}`,
        href: "/ax/schedule",
        tone: "var(--ic-risk)",
      }),
    );
  projects
    .filter((p) => !p.costs && p.stage !== "완료" && p.stage !== "문의")
    .forEach((p) =>
      todo.push({
        id: "cost-" + p.id,
        label: `${p.client} 원가 입력`,
        why: `${p.stage} 단계인데 원가 7항목이 비어 있음 — Margin 계산 불가`,
        href: "/ax/quotes",
        tone: "var(--ic-sales)",
      }),
    );
  // v19 — 담당자 없는 진행 프로젝트 (문의·CSV로 들어온 건)
  active
    .filter((p) => p.owner === "미배정" || !team.includes(p.owner))
    .forEach((p) =>
      todo.push({
        id: "own-" + p.id,
        label: `${p.client} 담당자 배정`,
        why: p.owner === "미배정" ? `${p.stage} 단계 · 아직 맡은 사람이 없음` : `'${p.owner}'은(는) 팀 목록에 없음`,
        href: "/ax/pipeline",
        tone: "var(--ic-sales)",
      }),
    );
  const stateOf = (id: string) => actionStates[id]?.state ?? "todo";
  const doneCount = todo.filter((t) => stateOf(t.id) === "done").length;
  const handledCount = todo.filter((t) => ["done", "hold", "skip"].includes(stateOf(t.id))).length;

  return (
    /* 폰에서는 숫자보다 '오늘 할 일'을 먼저 본다 — order로 순서만 바꾼다 (v16) */
    <div className="flex flex-col gap-5 p-4 sm:p-6">
      <div className="order-first flex flex-wrap items-center justify-between gap-2 sm:order-none">
        {role === "ceo" ? (
          <p className="text-sm text-muted">
            <b className="text-ink">{axOwner} 대표님</b>, 오늘의 샤인디자인입니다 — 확인이 필요한 항목{" "}
            <b className="text-[var(--ic-risk)]">{risky.length + inquiries.length}건</b>
          </p>
        ) : (
          <p className="text-sm text-muted">오늘의 샤인디자인 — 확인이 필요한 항목 <b className="text-[var(--ic-risk)]">{risky.length + inquiries.length}건</b></p>
        )}
        <Provenance />
      </div>
      {dataMode === "real" && pilot.done < pilot.total && (
        <div className="order-first sm:order-none">
          <PilotReadiness compact />
        </div>
      )}
      {/* KPI row — .kpi-grid 가 열 수를 정한다 (폰 2열) */}
      <section data-tutorial="kpi-row" className="kpi-grid">
        {kpis.map((k) => (
          <Link key={k.label} href={k.href} className="tap hover-lift group relative overflow-hidden rounded-xl border border-line bg-surface p-3.5 shadow-sm">
            <p className="text-[0.6875rem] font-medium text-muted">{k.label}</p>
            <p className="mt-1 text-lg font-black tabular-nums text-ink">{k.value}</p>
            <p className={`mt-0.5 truncate text-[0.625rem] ${k.delta.startsWith("▼") || k.delta.includes("즉시") ? "text-[var(--ic-risk)]" : "text-secondary"}`}>{k.delta}</p>
            {k.spark && <Sparkline data={k.spark} warn={k.warn} />}
          </Link>
        ))}
      </section>

      {/* 오늘 할 일 */}
      <section data-tutorial="todo" className="order-first rounded-2xl border border-line bg-surface p-4 shadow-sm sm:order-none sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-ink">
            오늘 할 일
            <span className="ml-2 text-xs font-semibold text-muted">
              {doneCount}/{todo.length} 완료{handledCount > doneCount && ` · 보류/무시 ${handledCount - doneCount}`}
            </span>
          </h2>
          <div className="h-1.5 w-32 overflow-hidden rounded-full bg-soft" aria-hidden>
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-300"
              style={{ width: `${todo.length ? (doneCount / todo.length) * 100 : 0}%` }}
            />
          </div>
        </div>
        <ul className="mt-3 divide-y divide-line">
          {todo.map((t) => {
            const st = stateOf(t.id);
            const closed = st === "done" || st === "skip";
            return (
              /* 폰에서는 제목이 잘리지 않게 처리 버튼을 아랫줄로 내린다 (v16) */
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: closed ? "var(--line)" : t.tone }} aria-hidden />
                <Link href={t.href} className="tap min-w-0 flex-1 basis-[calc(100%-1.75rem)] sm:basis-auto">
                  <p className={`text-sm font-semibold ${closed ? "text-muted line-through" : "text-ink"}`}>{t.label}</p>
                  <p className="truncate text-[0.6875rem] text-muted">{t.why}</p>
                </Link>
                {/* 추천됨 → 확인 → 실행중 → 완료 / 보류 / 무시 — 무엇을 했는지가 남는다 */}
                <span className="ml-auto flex items-center">
                  <ActionStateControl id={t.id} compact />
                </span>
              </li>
            );
          })}
        </ul>
        {todo.length === 0 && (
          <p className="mt-3 rounded-lg bg-canvas py-4 text-center text-sm text-muted" data-testid="todo-empty">
            오늘 처리할 항목이 없습니다. 리스크·지난 납기·검수 대기·신규 문의가 생기면 여기에 모입니다.
          </p>
        )}
        {doneCount === todo.length && todo.length > 0 && (
          <p className="mt-3 rounded-lg bg-[var(--ic-evidence)]/10 py-2.5 text-center text-sm font-semibold text-[var(--ic-evidence)]">
            ✓ 오늘 확인할 항목을 모두 처리했습니다
          </p>
        )}
      </section>

      <div className="grid gap-5 xl:grid-cols-3">
        {/* Pipeline snapshot */}
        <section className="min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-sm xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-bold text-ink">프로젝트 진행 현황</h2>
            <Link href="/ax/pipeline" className="tap tap-pad text-xs font-semibold text-muted hover:text-ink">전체 보기 →</Link>
          </div>
          <div className="flex flex-wrap items-center gap-y-1.5">
            {STAGES.map((s, i) => {
              const n = projects.filter((p) => p.stage === s).length;
              return (
                <div key={s} className="flex items-center">
                  <div className={`min-w-[76px] rounded-lg px-2.5 py-2 text-center ${n ? "bg-soft" : "bg-canvas"}`}>
                    <p className="text-[0.625rem] text-muted">{s}</p>
                    <p className={`text-base font-black tabular-nums ${n ? "text-ink" : "text-muted/50"}`}>{n}</p>
                  </div>
                  {i < STAGES.length - 1 && <span className="px-0.5 text-line" aria-hidden>›</span>}
                </div>
              );
            })}
          </div>
          {active.length === 0 && (
            <p className="mt-4 rounded-xl bg-canvas p-4 text-sm text-muted">
              진행 중인 프로젝트가 없습니다. <Link href="/ax/pipeline?new=1" className="tap tap-pad font-semibold text-ink underline-offset-2 hover:underline">새 프로젝트 등록 →</Link>
            </p>
          )}
          <ul className="mt-4 divide-y divide-line">
            {active.slice(0, 5).map((p) => (
              <li key={p.id}>
                <Link href="/ax/pipeline" className="tap flex items-center gap-3 py-2.5 hover:bg-canvas">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: p.risk === "높음" ? "var(--ic-risk)" : p.risk === "보통" ? "var(--ic-sales)" : "var(--ic-evidence)" }}
                    aria-label={`리스크 ${p.risk}`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">
                      {p.client} <span className="font-normal text-muted">· {p.name}</span>
                    </p>
                    <p className="text-[0.6875rem] text-muted">{p.stage} · 납기 {p.deadline}{p.fromInquiry && " · 고객 문의 유입"}</p>
                  </div>
                  <span className="text-[0.6875rem] font-medium tabular-nums text-ink-2">{p.budget ? fmtKRWshort(p.budget) : "견적 전"}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* AI briefing */}
        <section
          data-tutorial="ai-card"
          className="relative overflow-hidden rounded-2xl bg-shell p-5 shadow-lg"
        >
          <img src={IMG.axManager} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover opacity-[0.14]" />
          <div className="relative">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <h2 className="flex items-center gap-2 whitespace-nowrap font-bold text-nav-active">
                <span className="rounded-md bg-[var(--ic-ai)]/30 px-1.5 py-0.5 text-[0.625rem] font-black text-white">AI</span>
                오늘의 AX 브리핑
              </h2>
              <AiReadyBadge engineId="risk" dark compact />
            </div>
            <p className="mt-3 text-sm font-semibold text-nav-primary">이번 주 가장 주의할 프로젝트 {Math.min(risky.length, 2) || "0"}건</p>
            <div className="mt-3 space-y-2.5">
              {risky.slice(0, 2).map((p, i) => (
                <div key={p.id} className="rounded-xl bg-white/8 p-3.5 backdrop-blur">
                  <p className="flex items-start gap-2 text-[0.8125rem] font-bold text-nav-active">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-[0.625rem] font-black text-on-accent">{i + 1}</span>
                    {p.client} {p.name}
                  </p>
                  <p className="ml-7 mt-1 text-[0.75rem] leading-relaxed text-nav-inactive">{p.riskNote}</p>
                  <div className="ml-7 mt-2">
                    <Link href="/ax/briefing" className="tap inline-flex min-h-9 items-center rounded-md bg-accent px-3 py-1 text-[0.6875rem] font-bold text-on-accent hover:brightness-110">
                      Action 보기
                    </Link>
                  </div>
                </div>
              ))}
              {risky.length === 0 && <p className="rounded-xl bg-white/8 p-3.5 text-sm text-nav-inactive">현재 높은 리스크 프로젝트가 없습니다.</p>}
            </div>
            <Link href="/ax/briefing" className="tap mt-3 block rounded-lg border border-white/20 py-2 text-center text-xs font-semibold text-nav-primary hover:bg-white/10">
              전체 추천 Action 보기
            </Link>
          </div>
        </section>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        {/* Margin summary */}
        <section className="min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-sm">
          <h2 className="font-bold text-ink">견적 / 매출 / Margin <span className="text-xs font-normal text-muted">(진행 기준)</span></h2>
          {canSeeMoney ? (
            <div className="mt-4 flex flex-wrap items-center gap-5">
              <Donut pct={margin} />
              <dl className="flex-1 space-y-2 text-sm" data-testid="margin-summary">
                <div className="flex justify-between gap-2"><dt className="shrink-0 text-muted">예상 매출</dt><dd className="font-bold tabular-nums text-ink">{revenue.toLocaleString()}원</dd></div>
                <div className="flex justify-between gap-2"><dt className="shrink-0 text-muted">원가 입력</dt><dd className="tabular-nums text-ink-2">{costed.length} / {active.length}건</dd></div>
                <div className="flex justify-between gap-2"><dt className="shrink-0 text-muted">예상 원가</dt><dd className="font-medium tabular-nums text-ink-2">{costed.length ? `${cost.toLocaleString()}원` : "—"}</dd></div>
                <div className="flex justify-between gap-2"><dt className="shrink-0 text-muted">예상 Margin</dt><dd className="font-bold tabular-nums text-accent">{costed.length ? `${(costedRevenue - cost).toLocaleString()}원` : "—"}</dd></div>
              </dl>
            </div>
          ) : (
            <p className="mt-4 rounded-xl bg-canvas p-4 text-sm text-muted">금액 지표는 대표 역할에서만 표시됩니다.</p>
          )}
          <Link href="/ax/quotes" className="tap mt-4 block rounded-lg border border-line py-2 text-center text-xs font-semibold text-ink-2 hover:bg-soft">
            견적·원가 관리 →
          </Link>
        </section>

        {/* Partner status */}
        <section className="min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-sm">
          <h2 className="font-bold text-ink">제작 파트너 진행 현황</h2>
          {(() => {
            const ps = partnerSummary(seedProduction, todayIso);
            if (!ps.length) return <p className="mt-3 rounded-xl bg-canvas p-4 text-sm text-muted">발주가 없습니다. 제작·파트너 관리에서 발주를 등록하면 파트너별로 모입니다.</p>;
            return (
              <table className="mt-3 w-full table-fixed text-sm" data-testid="partner-summary">
                <thead>
                  <tr className="text-left text-[0.6875rem] text-muted">
                    <th className="pb-2 font-medium">파트너</th>
                    <th className="w-[20%] pb-2 font-medium">진행</th>
                    <th className="w-[24%] pb-2 font-medium">납기 지남</th>
                    <th className="w-[18%] pb-2 text-right font-medium">전체</th>
                  </tr>
                </thead>
                <tbody>
                  {ps.slice(0, 6).map((pt) => (
                    <tr key={pt.name} className="border-t border-line hover:bg-canvas">
                      <td className="truncate py-2 pr-2 font-semibold text-ink" title={pt.name}>{pt.name}</td>
                      <td className="py-2 tabular-nums text-ink-2">{pt.active}건</td>
                      <td className={`py-2 tabular-nums font-semibold ${pt.overdue ? "text-[var(--ic-risk)]" : "text-[var(--ic-evidence)]"}`}>{pt.overdue}건</td>
                      <td className="py-2 text-right text-xs tabular-nums text-muted">{pt.total}건</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            );
          })()}
          <p className="mt-2 text-[0.6875rem] text-muted">발주 기록에서 계산합니다. 납기 준수율은 완료 시각이 쌓이면 계산합니다.</p>
          <Link href="/ax/production" className="tap mt-3 block rounded-lg border border-line py-2 text-center text-xs font-semibold text-ink-2 hover:bg-soft">
            제작·파트너 관리 →
          </Link>
        </section>

        {/* Bid readiness */}
        <section className="min-w-0 rounded-2xl border border-line bg-surface p-5 shadow-sm">
          <h2 className="font-bold text-ink">입찰 준비도 상위</h2>
          <ul className="mt-3 space-y-3">
            {seedBids.length === 0 && <li className="rounded-xl bg-canvas p-4 text-sm text-muted">등록된 입찰이 없습니다.</li>}
            {[...seedBids].sort((a, b) => b.readiness - a.readiness).slice(0, 3).map((b) => (
              <li key={b.id}>
                <Link href="/ax/bids" className="tap block rounded-xl border border-line p-3 hover:bg-canvas">
                  <div className="flex items-center justify-between text-sm">
                    <p className="font-semibold text-ink">{b.institution}</p>
                    <span className="font-black tabular-nums text-accent">{b.readiness}%</span>
                  </div>
                  <p className="mt-0.5 text-[0.6875rem] text-muted">{b.project} · 마감 {b.deadline}</p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-soft">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${b.readiness}%` }} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/ax/bids" className="tap mt-3 block rounded-lg border border-line py-2 text-center text-xs font-semibold text-ink-2 hover:bg-soft">
            입찰·제안 관리 →
          </Link>
        </section>
      </div>
    </div>
  );
}

/* KPI 미니 추이선 — 단일 시리즈, 얇은 선 + 은은한 영역, 축·격자 없음 */
function Sparkline({ data, warn }: { data: number[]; warn?: boolean }) {
  const w = 96;
  const h = 22;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pts = data.map((v, i) => [
    (i / (data.length - 1)) * w,
    h - 2 - ((v - min) / span) * (h - 5),
  ]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const color = warn ? "var(--ic-risk)" : "var(--secondary)";
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="pointer-events-none absolute bottom-0 right-0 h-[22px] w-24 opacity-50 transition-opacity group-hover:opacity-90"
      aria-hidden
      preserveAspectRatio="none"
    >
      <path d={`${line}L${w},${h}L0,${h}Z`} fill={color} opacity="0.12" />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="2.4" fill={color} />
    </svg>
  );
}

function Donut({ pct: raw }: { pct: number | null }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const pct = raw ?? 0;
  const label = raw === null ? "—" : `${raw.toFixed(1)}%`;
  return (
    <svg width="96" height="96" viewBox="0 0 96 96" role="img" aria-label={raw === null ? "예상 Margin — 원가 입력 전" : `예상 Margin ${label}`}>
      <circle cx="48" cy="48" r={r} fill="none" stroke="var(--soft)" strokeWidth="11" />
      <circle
        cx="48" cy="48" r={r} fill="none" stroke="var(--accent)" strokeWidth="11" strokeLinecap="round"
        strokeDasharray={`${(Math.max(0, Math.min(100, pct)) / 100) * c} ${c}`} transform="rotate(-90 48 48)"
      />
      <text x="48" y="45" textAnchor="middle" className="fill-[var(--ink)]" fontSize="17" fontWeight="900">
        {label}
      </text>
      <text x="48" y="60" textAnchor="middle" className="fill-[var(--muted)]" fontSize="9">
        예상 Margin
      </text>
    </svg>
  );
}
