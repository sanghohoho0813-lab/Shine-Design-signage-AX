"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/lib/store";
import { fmtKRWshort, type Project } from "@/lib/data";
import { localDate } from "@/lib/date";
import { dateLabel } from "@/lib/note";
import { saveCsv } from "@/lib/file";
import { billRows, billsCsv, conflicted, contractTotal, monthFlow, moneySummary, receivedOf, unplanned, type BillRow } from "@/lib/bill";
import { openProject } from "@/lib/todo";
import { Overlay } from "@/components/Overlay";
import { toast } from "@/components/Toast";
import { PageHeader } from "@/components/ax/PageHeader";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { EmptyState } from "@/components/ax/EmptyState";
import { Stat } from "@/components/ax/Stat";
import { BillPanel, StateChip, won } from "@/components/ax/bill/BillPanel";

/* ---------------------------------------------------------------------------
   받을 돈 (v30) — 견적에서 끝나던 돈의 흐름을 입금까지 잇는다. 대표만 본다.
   위에서부터: 얼마가 남았나 → 아직 안 나눈 수주 → 지난 것 · 이번 달 · 그 뒤 · 날짜 없음 → 달마다 → 들어온 돈.
   통장·홈택스와 이어지지 않는다. 사람이 적은 것만 센다는 말을 화면에 그대로 쓴다.
--------------------------------------------------------------------------- */
export default function MoneyPage() {
  return <Suspense fallback={<AxSkeleton variant="list" />}><Money /></Suspense>;
}

function Money() {
  const { projects, archivedProjects, hydrated, role } = useApp();
  const asked = useSearchParams().get("p");
  const [sel, setSel] = useState<{ id: string; bill?: string } | null>(null);
  const [more, setMore] = useState(false);
  const today = localDate();
  useEffect(() => { if (!hydrated || !asked) return; setSel({ id: asked }); window.history.replaceState(null, "", "/ax/money"); }, [asked, hydrated]);
  const rows = useMemo(() => billRows(projects, archivedProjects, today), [projects, archivedProjects, today]);
  if (!hydrated) return <AxSkeleton variant="list" />;
  if (role === "staff") return <div className="p-4 sm:p-6"><EmptyState icon="🔒" testId="money-locked" title="대표만 보는 화면입니다" desc="받을 돈과 입금 기록은 직원 역할에 보이지 않습니다. 역할은 설정에서 바꿉니다." actions={[{ label: "설정", href: "/ax/settings#people" }]} /></div>;

  const s = moneySummary(rows, today), month = today.slice(0, 7);
  const todo = unplanned(projects);
  const open = rows.filter((r) => r.state !== "입금");
  const groups: [string, BillRow[], string][] = [
    ["지난 것", open.filter((r) => r.state === "지남"), "받기로 한 날이 지났습니다"],
    ["이번 달", open.filter((r) => r.state !== "지남" && r.b.due?.startsWith(month)), ""],
    ["다음 달부터", open.filter((r) => r.b.due && r.b.due.slice(0, 7) > month), ""],
    ["받을 날 미정", open.filter((r) => !r.b.due), "날을 정해 두면 지났을 때 알려 드립니다"],
  ];
  const paid = rows.filter((r) => r.state === "입금").sort((a, b) => (a.b.paid! < b.b.paid! ? 1 : -1));
  const flow = monthFlow(rows, today), twice = conflicted(projects, archivedProjects);
  const p = sel ? [...projects, ...archivedProjects].find((x) => x.id === sel.id) : undefined;
  const csv = () => { saveCsv(`shine-receivables-${today}.csv`, billsCsv(rows)); toast("받을 돈 목록을 엑셀용 CSV로 내려받았습니다"); };

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <PageHeader title="받을 돈" purpose="계약금·중도금·잔금을 언제 받기로 했고, 세금계산서를 냈고, 들어왔는지 봅니다. 통장·홈택스와 이어져 있지 않아 직접 적은 것만 셉니다. 금액은 모두 부가세를 더한 값입니다." stat={open.length ? `남은 ${open.length}건` : "남은 것 없음"}>
        {rows.length > 0 && <button type="button" onClick={csv} className="tap btn btn-ghost btn-sm">⬇ 엑셀용 CSV</button>}
      </PageHeader>

      {rows.length > 0 && (
        <div className="stat-row grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="money-summary">
          <Stat label="받을 돈" value={fmtKRWshort(s.open)} sub={s.undated ? `날짜 미정 ${fmtKRWshort(s.undated)}` : `${open.length}건`} bar="var(--ic-overview)" />
          <Stat label="지난 것" value={s.lateN ? fmtKRWshort(s.late) : "없음"} sub={s.lateN ? `${s.lateN}건` : "약속한 날을 넘긴 건"} bar={s.lateN ? "var(--ic-risk)" : "var(--ic-evidence)"} accent={!!s.lateN} />
          <Stat label="이번 달 예정" value={s.month ? fmtKRWshort(s.month) : "—"} sub="아직 안 들어온 것" bar="var(--ic-sales)" />
          <Stat label="이번 달 입금" value={s.got ? fmtKRWshort(s.got) : "—"} sub={s.gotN ? `${s.gotN}건` : "적은 입금 없음"} bar="var(--ic-evidence)" />
        </div>
      )}

      {rows.length === 0 && todo.length === 0 && (
        <EmptyState icon="🧾" testId="money-empty" title="아직 받을 돈이 없습니다" desc="프로젝트가 '승인' 단계에 가면 여기에 모입니다. 견적서 금액에서 계약금과 잔금을 나누고, 세금계산서와 입금을 한 번씩 눌러 적습니다." actions={[{ label: "프로젝트 보기", href: "/ax/pipeline", primary: true }]} />
      )}

      {twice.length > 0 && (
        <section className="rounded-2xl border border-[var(--ic-risk)]/40 bg-[var(--ic-risk)]/6 p-4" aria-label="겹친 기록" data-testid="money-doubled">
          <p className="text-sm font-bold text-ink">기록이 겹친 프로젝트 <span className="tabular-nums text-[var(--ink-risk)]">{twice.length}</span></p>
          <p className="mt-0.5 text-xs text-ink-2">두 기기에서 따로 적은 것을 합치면서 겹쳤습니다. 위의 합계가 실제보다 큽니다. 입금 기록은 저절로 지우지 않으니, 열어서 남길 쪽을 골라 주세요.</p>
          <div className="mt-2 flex flex-wrap gap-1.5">{twice.map((x) => <button key={x.id} type="button" onClick={() => setSel({ id: x.id })} className="tap btn btn-ghost btn-sm">{x.client} 열기</button>)}</div>
        </section>
      )}

      {groups[0][1].length > 0 && <Group g={groups[0]} onOpen={setSel} />}

      {todo.length > 0 && (
        <section className="rounded-2xl border border-[var(--ic-sales)]/40 bg-[var(--ic-sales)]/6 p-4" aria-labelledby="mn-todo" data-testid="money-unplanned">
          <h3 id="mn-todo" className="text-sm font-bold text-ink">받을 돈을 아직 안 나눈 수주 <span className="tabular-nums text-[var(--ink-sales)]">{todo.length}</span></h3>
          <p className="mt-0.5 text-xs text-ink-2">승인까지 간 프로젝트입니다. 견적서 금액에서 저절로 나눠 드립니다.</p>
          <ul className="mt-2 space-y-1.5">
            {todo.slice(0, more ? undefined : 4).map((x) => (
              <li key={x.id}><button type="button" onClick={() => setSel({ id: x.id })} className="row-stack tap flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-left hover:bg-soft">
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-ink">{x.client}</span><span className="block truncate text-xs text-muted">{x.name} · {x.stage}</span></span>
                <span className="shrink-0 text-right"><b className="block text-sm tabular-nums text-ink">{fmtKRWshort(contractTotal(x)!.amount)}</b><span className="text-xs font-semibold text-ink-2">나누기 →</span></span>
              </button></li>
            ))}
          </ul>
          {todo.length > 4 && <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="tap mt-2 w-full rounded-lg py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">{more ? "접기" : `나머지 ${todo.length - 4}건 더 보기`}</button>}
        </section>
      )}

      {groups.slice(1).filter(([, xs]) => xs.length).map((g) => <Group key={g[0]} g={g} onOpen={setSel} />)}

      {rows.some((r) => r.b.due || r.b.paid) && (
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5" aria-labelledby="mn-flow">
          <h3 id="mn-flow" className="font-bold text-ink">달마다</h3>
          {s.lateN > 0 && <p className="mt-0.5 text-xs text-muted">약속한 날이 지난 {won(s.late)}은 언제 들어올지 몰라 넣지 않았습니다.</p>}
          <table className="mt-2 w-full text-sm" data-testid="money-flow">
            <thead><tr className="text-xs text-muted"><th className="py-1.5 text-left font-medium">달</th><th className="py-1.5 text-right font-medium">들어올 돈</th><th className="py-1.5 text-right font-medium">들어온 돈</th></tr></thead>
            <tbody>{flow.map((f) => <tr key={f.month} className="border-t border-line"><td className="py-2 text-ink-2">{Number(f.month.slice(5))}월{f.month === month && <span className="ml-1 text-xs text-muted">이번 달</span>}</td><td className="py-2 text-right tabular-nums text-ink">{f.due ? won(f.due) : "—"}</td><td className="py-2 text-right tabular-nums text-ink-2">{f.got ? won(f.got) : "—"}</td></tr>)}</tbody>
          </table>
        </section>
      )}

      {paid.length > 0 && (
        <section aria-labelledby="mn-paid">
          <h3 id="mn-paid" className="text-sm font-bold text-ink">들어온 돈 <span className="tabular-nums text-muted">{paid.length}</span></h3>
          <ul className="mt-1.5 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">{paid.slice(0, 10).map((r) => <Item key={r.b.id} r={r} onOpen={() => setSel({ id: r.p.id })} />)}</ul>
          {paid.length > 10 && <p className="mt-1.5 text-xs text-muted">최근 10건입니다. 전체 {paid.length}건은 CSV로 볼 수 있습니다.</p>}
        </section>
      )}

      {sel && p && <Sheet project={p} focus={sel.bill} onClose={() => setSel(null)} />}
    </div>
  );
}

function Group({ g: [name, xs, hint], onOpen }: { g: [string, BillRow[], string]; onOpen: (x: { id: string; bill: string }) => void }) {
  return (
    <section data-group={name} aria-label={name}>
      <h3 className="flex items-baseline justify-between gap-3 text-sm font-bold text-ink"><span className="min-w-0">{name} <span className="tabular-nums text-muted">{xs.length}</span></span><span className="shrink-0 tabular-nums">{won(xs.reduce((n, r) => n + r.b.amount, 0))}</span></h3>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      <ul className="mt-1.5 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">{xs.map((r) => <Item key={r.b.id} r={r} onOpen={() => onOpen({ id: r.p.id, bill: r.b.id })} />)}</ul>
    </section>
  );
}

function Item({ r, onOpen }: { r: BillRow; onOpen: () => void }) {
  const { p, b, state, late } = r;
  return (
    <li><button type="button" onClick={onOpen} className="row-stack tap flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-soft">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-bold text-ink">{p.client} <span className="font-semibold text-ink-2">{b.name}</span></span>
        <span className="block truncate text-xs text-muted">{b.paid ? `${dateLabel(b.paid)} 입금` : b.due ? `${dateLabel(b.due)}까지${late ? ` · ${late}일 지남` : ""}` : "받을 날 미정"}{(state === "지남" || state === "입금") && !b.issued && " · 계산서 전"}{state === "지남" && b.issued && " · 계산서 냄"} · {p.name}</span>
      </span>
      <span className="shrink-0 text-right"><b className="block text-sm tabular-nums text-ink">{won(b.paid ? receivedOf(b) : b.amount)}</b><StateChip s={state} /></span>
    </button></li>
  );
}

function Sheet({ project: p, focus, onClose }: { project: Project; focus?: string; onClose: () => void }) {
  return (
    <Overlay onClose={onClose} align="right" labelledBy="money-title">
      <div className="anim-drawer-r flex h-dvh w-[min(94vw,460px)] flex-col overflow-y-auto bg-surface shadow-2xl" data-testid="money-sheet">
        <div className="sheet-head flex items-start justify-between gap-2 border-b border-line px-5 py-3">
          <div className="min-w-0"><h3 id="money-title" className="break-words font-black text-ink">{p.client}</h3><p className="break-words text-xs text-ink-2">{p.name} · {p.archived ? "보관함" : p.stage}</p></div>
          <button type="button" onClick={onClose} className="tap h-10 w-10 shrink-0 rounded-lg text-muted hover:bg-soft" aria-label="닫기">✕</button>
        </div>
        <div className="flex-1 space-y-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <BillPanel key={p.id} project={p} focus={focus} />
          {!p.archived && <Link href={openProject(p.id)} onClick={onClose} className="tap block py-1 text-center text-xs font-semibold text-muted underline underline-offset-2">프로젝트 상세 열기</Link>}
        </div>
      </div>
    </Overlay>
  );
}
