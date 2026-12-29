"use client";

import { useState } from "react";
import Link from "next/link";
import { orderHref, orderTitle } from "@/lib/order";
import { partners, PRODUCTION_STATUSES, ProductionStatus } from "@/lib/data";
import { useOrders, todayIso as todayLocal } from "@/lib/hooks";
import { partnerSummary } from "@/lib/production";
import { EmptyState } from "@/components/ax/EmptyState";
import { IMG } from "@/lib/data";
import { PageHeader } from "@/components/ax/PageHeader";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { useApp, fmtTime } from "@/lib/store";
import { nextOrderStatus, type ResolvedOrder } from "@/lib/production";
import { toast, toastUndo } from "@/components/Toast";
import { amountHint, parseAmount } from "@/lib/amount";
import { ink } from "@/components/ax/stage";

const STATUS_COLORS: Record<ProductionStatus, string> = {
  "발주 전": "var(--ic-system)",
  제작중: "var(--ic-partner)",
  검수대기: "var(--ic-sales)",
  완료: "var(--ic-evidence)",
  설치대기: "var(--ic-overview)",
};

/* 신규 발주 등록 — v15. 프로젝트·파트너를 고르고 품목·납기·제작비를 적는다 */
function NewOrderForm({ onDone }: { onDone: () => void }) {
  const { projects, addOrder, dataMode } = useApp();
  const orders = useOrders();
  const open = projects.filter((p) => p.stage !== "완료");
  /* 파트너는 자유 입력 + 제안 — 실데이터 모드에서는 시연 파트너 이름을 제안하지 않는다 */
  const suggestions = Array.from(new Set([...orders.map((o) => o.partner), ...(dataMode === "demo" ? partners.map((p) => p.name) : [])]));
  const [f, setF] = useState({ projectId: open[0]?.id ?? "", item: "", partner: dataMode === "demo" ? partners[0].name : "", due: "", cost: "", installLink: "" });
  if (!open.length) {
    return (
      <EmptyState
        icon="🏭"
        testId="order-needs-project"
        title="발주를 붙일 진행 프로젝트가 없습니다"
        desc="발주는 프로젝트에 붙습니다. 먼저 프로젝트를 등록하세요."
        actions={[{ label: "＋ 새 프로젝트", href: "/ax/pipeline?new=1", primary: true }, { label: "닫기", onClick: onDone }]}
      />
    );
  }
  return (
    <form
      aria-label="새 발주 등록"
      className="rounded-2xl border border-accent/40 bg-surface p-5 shadow-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.projectId || !f.item.trim() || !f.partner.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(f.due)) { toast("프로젝트·파트너·품목·납기를 입력하세요", "info"); return; }
        const cost = parseAmount(f.cost);
        if (Number.isNaN(cost)) { toast("제작비를 읽지 못했습니다 — 예: 8,200,000 또는 820만", "info"); return; }
        const o = addOrder({ projectId: f.projectId, item: f.item.trim(), partner: f.partner.trim(), due: f.due, cost, installLink: f.installLink.trim() || "미정" });
        toast(`발주를 등록했습니다 — 목록의 '${orderTitle(o)}'에서 바로 보낼 수 있습니다`);
        onDone();
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-bold text-ink">새 발주 등록</h3>
        <button type="button" onClick={onDone} className="tap rounded-lg p-1.5 text-muted hover:bg-soft" aria-label="등록 취소">✕</button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs text-ink-2">프로젝트
          <select value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value })} className="input mt-1" aria-label="프로젝트">
            {open.map((p) => <option key={p.id} value={p.id}>{p.client} · {p.name}</option>)}
          </select>
        </label>
        <label className="text-xs text-ink-2">파트너
          <input value={f.partner} onChange={(e) => setF({ ...f, partner: e.target.value })} className="input mt-1" aria-label="파트너" list="partner-suggestions" placeholder="예: 화성 자체 공장" />
          <datalist id="partner-suggestions">
            {suggestions.map((n) => <option key={n} value={n} />)}
          </datalist>
        </label>
        <label className="text-xs text-ink-2">제작 품목
          <input value={f.item} onChange={(e) => setF({ ...f, item: e.target.value })} className="input mt-1" aria-label="제작 품목" placeholder="예: 층별 유도사인 24EA" />
        </label>
        <label className="text-xs text-ink-2">납기
          <input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} className="input mt-1" aria-label="납기" />
        </label>
        <label className="text-xs text-ink-2">제작비 (원)
          <input inputMode="text" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} className="input mt-1 tabular-nums" aria-label="제작비" placeholder="예: 820만" />
          {amountHint(f.cost) && <span className={`mt-1 block ${amountHint(f.cost)!.bad ? "text-[var(--ink-risk)]" : "text-muted"}`}>{amountHint(f.cost)!.text}</span>}
        </label>
        <label className="text-xs text-ink-2">설치 연결 (선택)
          <input value={f.installLink} onChange={(e) => setF({ ...f, installLink: e.target.value })} className="input mt-1" aria-label="설치 연결" placeholder="예: 설치 2차(10-14)" />
        </label>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onDone} className="tap btn btn-ghost btn-sm">취소</button>
        <button type="submit" className="tap btn btn-primary btn-sm">등록</button>
      </div>
    </form>
  );
}

export default function ProductionPage() {
  const { hydrated, projects, setOrderState, orderStates, undoRecord, removeOrder } = useApp();
  const all = useOrders();
  const [filter, setFilter] = useState<ProductionStatus | "전체">("전체");
  const [adding, setAdding] = useState(false);
  if (!hydrated) return <AxSkeleton variant="list" />;
  /* 끝나지 않은 발주를 납기 순으로 먼저 — 발주가 쌓여도 급한 것이 위에 온다 (v20) */
  const finished = (o: ResolvedOrder) => o.status === "완료" || o.status === "설치대기";
  const orders = all
    .filter((o) => filter === "전체" || o.status === filter)
    .sort((a, b) => Number(finished(a)) - Number(finished(b)) || (finished(a) ? b.due.localeCompare(a.due) : a.due.localeCompare(b.due)));
  const projectName = (id: string) => projects.find((p) => p.id === id)?.client ?? "-";
  const advance = (o: ResolvedOrder) => {
    const next = nextOrderStatus(o.status);
    if (!next) return;
    const prev = orderStates[o.id];
    setOrderState(o.id, { status: next, ...(next === "완료" ? { qc: "완료" as const } : {}) }, { status: o.status, qc: o.qc });
    toastUndo(`${o.item} → ${next}`, () => { if (!undoRecord("order", o.id, prev)) toast("그 사이 다른 기록이 있어 되돌리지 않았습니다", "info"); });
  };
  const toggleQc = (o: ResolvedOrder) => {
    const qc = o.qc === "완료" ? "대기" : "완료";
    setOrderState(o.id, { qc }, { status: o.status, qc: o.qc });
    toast(qc === "완료" ? "검수 완료로 기록했습니다" : "검수 대기로 되돌렸습니다");
  };
  const drop = (o: ResolvedOrder) => {
    const undo = removeOrder(o.id);
    toastUndo(`${o.item} 발주를 지웠습니다`, undo);
  };
  const today = todayLocal();
  const lateOrders = all.filter((o) => o.status !== "완료" && o.status !== "설치대기" && o.due < today);
  const summary = partnerSummary(all, today);
  const qcPending = all.filter((o) => o.status === "검수대기");

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <PageHeader
        title="제작·파트너 관리"
        purpose="자체 공장과 외부 파트너의 발주·납기·검수·설치 연결을 한 화면에서 추적합니다. 상태·검수를 바꾸면 저장되고 설치 일정·오늘 할 일에 반영됩니다."
        stat={`발주 ${all.length}건`}
      >
        {!adding && <button onClick={() => setAdding(true)} className="tap hover-lift btn btn-primary btn-sm">＋ 새 발주 등록</button>}
      </PageHeader>
      {adding && <NewOrderForm onDone={() => setAdding(false)} />}
      {/* Context banner — restrained AX photo use */}
      <div className="relative hidden overflow-hidden rounded-2xl sm:block">
        <img src={IMG.axOperation} alt="제작 파트너 공정 현장" className="h-36 w-full object-cover sm:h-44" style={{ objectPosition: "50% 45%" }} />
        <div className="absolute inset-0 bg-gradient-to-r from-shell/90 to-shell/40" />
        <div className="absolute inset-0 flex flex-col justify-center px-5 sm:px-7">
          <h2 className="text-lg font-black text-white sm:text-xl">제작 파트너 관리</h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-nav-inactive sm:text-[0.8125rem]">
            화성 공장의 자체 가공·조립 라인과 전문 제작·시공 파트너를 함께 운용합니다. 발주–제작–검수–설치
            연결을 한 화면에서 추적합니다.
          </p>
        </div>
      </div>

      {/* Partner summary — 발주 데이터에서 계산 (v19: 지어낸 준수율·부하 제거) */}
      {all.length === 0 ? (
        <EmptyState
          icon="🏭"
          testId="production-empty"
          title="아직 발주가 없습니다"
          desc="자체 공장이나 외부 파트너에 넘긴 제작 건을 등록하면 납기·검수·설치 연결이 한 화면에 모이고, 설치 일정·오늘 할 일에도 올라갑니다."
          actions={[{ label: "＋ 새 발주 등록", onClick: () => setAdding(true), primary: true }]}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="partner-cards">
          {summary.slice(0, 10).map((pt) => (
            <div key={pt.name} className="hover-lift min-w-0 rounded-xl border border-line bg-surface p-4 shadow-sm">
              <p className="truncate font-bold text-ink" title={pt.name}>{pt.name}</p>
              <p className="text-[0.6875rem] text-muted">전체 {pt.total}건</p>
              <div className="mt-3 flex items-end justify-between gap-2">
                <div>
                  <p className="text-[0.625rem] text-muted">진행</p>
                  <p className="text-lg font-black tabular-nums text-ink">{pt.active}건</p>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[0.625rem] font-semibold ${pt.overdue ? "bg-[var(--ic-risk)]/12 text-[var(--ink-risk)]" : "bg-soft text-ink-2"}`}>
                  납기 지남 {pt.overdue}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filter */}
      <div className="chip-row [&>*]:shrink-0" role="tablist" aria-label="제작 상태 필터">
        {(["전체", ...PRODUCTION_STATUSES] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={filter === s}
            onClick={() => setFilter(s)}
            className={`tap shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              filter === s ? "bg-shell text-white" : "border border-line bg-surface text-ink-2 hover:bg-soft"
            }`}
          >
            {s}
            {s !== "전체" && <span className="ml-1 tabular-nums opacity-70">{all.filter((o) => o.status === s).length}</span>}
          </button>
        ))}
      </div>

      {/* 폰: 카드 목록 — 9열 표를 옆으로 미는 대신 한 장씩 (v17) */}
      <ul className="space-y-2 sm:hidden" aria-label="발주 목록">
        {orders.map((o) => (
          <li key={o.id} className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs text-muted">
                  {projectName(o.projectId)}
                  {o.custom && <span className="ml-1.5 rounded bg-accent/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-accent">신규</span>}
                </p>
                <p className="mt-0.5 font-bold text-ink">{o.item}</p>
                <p className="mt-0.5 text-xs text-ink-2">{o.partner} · 납기 <span className="tabular-nums">{o.due}</span></p>
              </div>
              <span className="shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-bold" style={{ color: ink(STATUS_COLORS[o.status]), background: `color-mix(in srgb, ${STATUS_COLORS[o.status]} 12%, transparent)` }}>
                {o.status}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span>제작비 <b className="tabular-nums text-ink-2">{o.cost.toLocaleString()}원</b></span>
              <span>{o.installLink.startsWith("설치") ? o.installLink : `설치 ${o.installLink}`}</span>
              {o.risk && <span className="rounded bg-[var(--ic-risk)]/12 px-1.5 py-0.5 text-[0.625rem] font-bold text-[var(--ink-risk)]">{o.risk}</span>}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={() => toggleQc(o)} className={`tap rounded-lg border px-3 py-1.5 text-xs font-semibold ${o.qc === "완료" ? "border-[var(--ic-evidence)]/40 text-[var(--ink-evidence)]" : "border-line text-ink-2"}`} aria-label={`${o.item} 검수 ${o.qc === "완료" ? "완료 취소" : "완료 처리"}`}>
                {o.qc === "완료" ? "✓ 검수 완료" : o.qc === "대기" ? "검수 통과로" : "검수 기록"}
              </button>
              {nextOrderStatus(o.status) && (
                <button onClick={() => advance(o)} className="tap rounded-lg bg-shell px-3 py-1.5 text-xs font-bold text-white" aria-label={`${o.item} 다음 상태`}>
                  상태를 &lsquo;{nextOrderStatus(o.status)}&rsquo;로
                </button>
              )}
              <Link href={orderHref(o.id)} className="tap flex min-h-9 items-center rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink-2" aria-label={`${o.item} ${orderTitle(o)}`}>{orderTitle(o)}</Link>
              {o.custom && o.status === "발주 전" && (
                <button onClick={() => drop(o)} className="tap rounded-lg px-3 py-1.5 text-xs font-semibold text-muted hover:bg-soft" aria-label={`${o.item} 발주 지우기`}>지우기</button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {/* Orders table — sm 이상 */}
      <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm sm:block">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-[0.6875rem] text-muted">
              <th className="px-3 py-3 font-medium">제작 품목</th>
              <th className="px-3 py-3 font-medium">파트너</th>
              <th className="px-3 py-3 font-medium">납기 · 설치</th>
              <th className="px-3 py-3 text-right font-medium">제작비</th>
              <th className="px-3 py-3 font-medium">상태 · 검수</th>
              <th className="px-3 py-3 font-medium">처리</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id} className="border-b border-line last:border-0 hover:bg-canvas">
                {/* 프로젝트와 품목을 한 칸에 — 아홉 칸이던 표가 노트북에서 옆으로 밀려 '처리' 버튼이 안 보였다 (v33) */}
                <td className="min-w-[10.5rem] px-3 py-3">
                  <span className="block text-xs text-muted">{projectName(o.projectId)}{o.custom && <span className="ml-1.5 rounded bg-accent/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-accent">신규</span>}</span>
                  <span className="font-semibold text-ink">{o.item}</span>
                  {o.risk && <span className="ml-2 rounded bg-[var(--ic-risk)]/12 px-1.5 py-0.5 text-[0.625rem] font-bold text-[var(--ink-risk)]">{o.risk}</span>}
                </td>
                <td className="min-w-[6rem] px-3 py-3 text-ink-2">{o.partner}</td>
                <td className="whitespace-nowrap px-3 py-3 tabular-nums text-ink-2">{o.due}<span className="block text-[0.6875rem] text-muted">{o.installLink.startsWith("설치") ? o.installLink : `설치 ${o.installLink}`}</span></td>
                <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-ink-2">{o.cost.toLocaleString()}원</td>
                <td className="px-3 py-3">
                  <span
                    className="whitespace-nowrap rounded-full px-2 py-0.5 text-[0.6875rem] font-bold"
                    style={{ color: ink(STATUS_COLORS[o.status]), background: `color-mix(in srgb, ${STATUS_COLORS[o.status]} 12%, transparent)` }}
                  >
                    {o.status}
                  </span>
                  <button onClick={() => toggleQc(o)} className={`tap mt-1.5 block whitespace-nowrap rounded-md border px-2 py-0.5 text-[0.6875rem] font-semibold ${o.qc === "완료" ? "border-[var(--ic-evidence)]/40 text-[var(--ink-evidence)]" : "border-line text-ink-2 hover:bg-soft"}`} aria-label={`${o.item} 검수 ${o.qc === "완료" ? "완료 취소" : "완료 처리"}`}>
                    {o.qc === "완료" ? "✓ 완료" : o.qc === "대기" ? "검수 통과로" : "검수 기록"}
                  </button>
                </td>
                <td className="px-3 py-3">
                  <div className="flex min-w-[8.75rem] flex-wrap items-center gap-1">
                  {nextOrderStatus(o.status) ? (
                    <button onClick={() => advance(o)} className="tap whitespace-nowrap rounded-md bg-shell px-2.5 py-1 text-[0.6875rem] font-bold text-white hover:bg-shell-2" aria-label={`${o.item} 다음 상태`}>
                      → {nextOrderStatus(o.status)}
                    </button>
                  ) : (
                    <span className="text-[0.6875rem] text-muted">{o.record ? fmtTime(o.record.at) : "—"}</span>
                  )}
                  <Link href={orderHref(o.id)} className="tap inline-block whitespace-nowrap rounded-md border border-line px-2 py-1 text-[0.6875rem] font-semibold text-ink-2 hover:bg-soft" aria-label={`${o.item} ${orderTitle(o)}`}>{orderTitle(o)}</Link>
                  {o.custom && o.status === "발주 전" && (
                    <button onClick={() => drop(o)} className="tap rounded-md px-2 py-1 text-[0.6875rem] font-semibold text-muted hover:bg-soft" aria-label={`${o.item} 발주 지우기`}>지우기</button>
                  )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-[var(--ic-sales)]/30 bg-[var(--ic-sales)]/6 p-4 text-sm text-ink-2">
        <b className="text-[var(--ink-sales)]">규칙 기반 리스크 체크</b> — 납기 지난 발주 {lateOrders.length}건
        {lateOrders.length > 0 && <span className="text-muted"> ({lateOrders.map((o) => `${o.partner} ${o.due.slice(5)}`).join(", ")})</span>} · 검수 대기 {qcPending.length}건
        {qcPending.length > 0 && <span className="text-muted"> ({qcPending.map((o) => o.partner).join(", ")})</span>}. 날짜 겹침은 설치 일정에서 확인합니다.
      </div>
    </div>
  );
}
