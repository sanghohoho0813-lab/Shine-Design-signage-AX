"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useApp } from "@/lib/store";
import { STAGES } from "@/lib/data";
import { useOrders } from "@/lib/hooks";
import { openProject } from "@/lib/todo";
import { PageHeader } from "@/components/ax/PageHeader";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { ink } from "@/components/ax/stage";

/* ---------------------------------------------------------------------------
   설치 일정 — v14. 향후 확장 NEXT 1순위였던 '설치 일정·배차'의 기본 월 캘린더.
   새 데이터를 만들지 않는다: 프로젝트 납기(파이프라인)와 제작 납기(파트너 발주)를
   날짜 위에 올려 겹침을 미리 보이게 한다. 시공팀·차량·장비 배정은 아직 없다.
--------------------------------------------------------------------------- */

type Kind = "설치·납기" | "제작 납기";
interface Ev {
  date: string; // YYYY-MM-DD
  kind: Kind;
  title: string;
  sub: string;
  href: string;
  overdue?: boolean;
}
const TONE: Record<Kind, string> = { "설치·납기": "var(--ic-ops)", "제작 납기": "var(--ic-partner)" };
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

export default function SchedulePage() {
  const { projects, hydrated } = useApp();
  const seedProduction = useOrders();
  const today = new Date();
  const todayIso = iso(today.getFullYear(), today.getMonth(), today.getDate());
  const [cur, setCur] = useState({ y: today.getFullYear(), m: today.getMonth() });
  /* v18 — 폰은 주간 아젠다가 기본(점만 보이던 달력 대신 그날 무엇이 있는지 바로), PC는 월 달력.
     날짜를 누르면 그날 일정 패널이 열리고, 화살표 키로 날짜를 옮길 수 있다. */
  const [view, setView] = useState<"month" | "week">(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches ? "week" : "month",
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState<string | null>(null);
  /* 화살표로 달을 넘어가면 새 달의 셀이 그려진 뒤에 포커스를 옮긴다 */
  const focusAfterRender = useRef(false);
  useEffect(() => {
    if (!focusAfterRender.current || !selected) return;
    focusAfterRender.current = false;
    (document.querySelector(`[data-date="${selected}"]`) as HTMLElement | null)?.focus();
  }, [selected, cur]);

  const events = useMemo<Ev[]>(() => {
    const out: Ev[] = [];
    projects.forEach((p) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(p.deadline) || p.stage === "완료") return;
      const late = STAGES.indexOf(p.stage) >= 0 && p.deadline < todayIso;
      out.push({ date: p.deadline, kind: "설치·납기", title: p.client, sub: `${p.name} · ${p.stage}`, href: openProject(p.id), overdue: late });
    });
    seedProduction.forEach((o) => {
      if (o.status === "완료" || o.status === "설치대기") return;
      const client = projects.find((p) => p.id === o.projectId)?.client ?? "-";
      out.push({ date: o.due, kind: "제작 납기", title: `${client} · ${o.partner}`, sub: o.item, href: "/ax/production", overdue: o.due < todayIso });
    });
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [projects, seedProduction, todayIso]);

  if (!hydrated) return <AxSkeleton variant="cards" />;

  const byDate = new Map<string, Ev[]>();
  events.forEach((e) => byDate.set(e.date, [...(byDate.get(e.date) ?? []), e]));

  const first = new Date(cur.y, cur.m, 1);
  const startDow = first.getDay();
  const daysIn = new Date(cur.y, cur.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(startDow).fill(null), ...Array.from({ length: daysIn }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);

  const monthPrefix = `${cur.y}-${pad(cur.m + 1)}`;
  const monthEvents = events.filter((e) => e.date.startsWith(monthPrefix));
  const clashDays = [...byDate.entries()].filter(([d, es]) => d.startsWith(monthPrefix) && es.filter((e) => e.kind === "설치·납기").length >= 2);
  const overdue = events.filter((e) => e.overdue);
  const in30 = events.filter((e) => e.date >= todayIso && e.date <= iso(today.getFullYear(), today.getMonth(), today.getDate() + 30));
  const move = (d: number) => setCur(({ y, m }) => ({ y: new Date(y, m + d, 1).getFullYear(), m: new Date(y, m + d, 1).getMonth() }));
  const addDays = (isoDate: string, n: number) => { const d = new Date(isoDate + "T00:00:00"); d.setDate(d.getDate() + n); return iso(d.getFullYear(), d.getMonth(), d.getDate()); };
  const startOfWeek = (isoDate: string) => { const d = new Date(isoDate + "T00:00:00"); return addDays(isoDate, -d.getDay()); };
  const ws = weekStart ?? startOfWeek(selected ?? todayIso);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const selectedEvents = selected ? byDate.get(selected) ?? [] : [];
  const fmtK = (isoDate: string) => { const d = new Date(isoDate + "T00:00:00"); return `${d.getMonth() + 1}.${d.getDate()} (${DAYS[d.getDay()]})`; };
  /* 달력 키보드 — 화살표로 날짜 이동, Enter/Space로 선택(버튼 기본), Home/End로 주 처음/끝 */
  const onGridKey = (e: React.KeyboardEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-date]");
    if (!el) return;
    const from = el.dataset.date!;
    const delta: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let to: string | null = null;
    if (e.key in delta) to = addDays(from, delta[e.key]);
    else if (e.key === "Home") to = startOfWeek(from);
    else if (e.key === "End") to = addDays(startOfWeek(from), 6);
    if (!to) return;
    e.preventDefault();
    focusAfterRender.current = true;
    setSelected(to);
    if (!to.startsWith(monthPrefix)) { const d = new Date(to + "T00:00:00"); setCur({ y: d.getFullYear(), m: d.getMonth() }); }
  };
  const EventRow = ({ e }: { e: Ev }) => (
    <li className="flex items-center gap-3 py-2 text-sm">
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: e.overdue ? "var(--ic-risk)" : TONE[e.kind] }} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-ink">{e.title}</span>
        <span className="block truncate text-xs text-muted">{e.kind} · {e.sub}{e.overdue ? " · 지남" : ""}</span>
      </span>
      <Link href={e.href} className="tap tap-pad shrink-0 text-xs text-muted hover:text-ink">열기 →</Link>
    </li>
  );

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <PageHeader
        title="설치 일정"
        purpose="프로젝트 납기와 제작 납기를 한 달력에 올려 겹치는 날을 미리 봅니다. 새로 입력하는 데이터는 없고, 파이프라인·파트너 발주의 날짜를 그대로 씁니다."
        stat={`이번 달 ${monthEvents.length}건`}
      />

      {/* 요약 */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="schedule-summary">
        <Stat label="30일 내 일정" value={`${in30.length}건`} bar="var(--ic-overview)" />
        <Stat label="겹치는 날 (이번 달)" value={`${clashDays.length}일`} sub="같은 날 설치·납기 2건 이상" bar={clashDays.length ? "var(--ic-sales)" : "var(--ic-evidence)"} accent={!!clashDays.length} />
        <Stat label="지난 납기 (미완료)" value={`${overdue.length}건`} sub="완료 처리 또는 납기 조정 필요" bar={overdue.length ? "var(--ic-risk)" : "var(--ic-evidence)"} accent={!!overdue.length} />
        <Stat label="제작 납기" value={`${events.filter((e) => e.kind === "제작 납기").length}건`} sub="발주 전 · 제작중 · 검수대기" bar="var(--ic-partner)" />
      </div>

      {/* 달력 */}
      <section className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold text-ink" aria-live="polite">
            {view === "month" ? (
              <>{cur.y}년 {cur.m + 1}월 <span className="text-xs font-normal text-muted">· {monthEvents.length}건</span></>
            ) : (
              <>{fmtK(ws)} ~ {fmtK(weekDays[6])} <span className="text-xs font-normal text-muted">· {weekDays.reduce((n, d) => n + (byDate.get(d)?.length ?? 0), 0)}건</span></>
            )}
          </h3>
          <div className="flex flex-wrap items-center gap-1">
            <div className="mr-1 flex rounded-lg border border-line p-0.5" role="group" aria-label="보기 방식">
              {(["week", "month"] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`tap rounded-md px-2.5 py-1 text-xs font-semibold ${view === v ? "bg-shell text-white" : "text-ink-2 hover:bg-soft"}`}>
                  {v === "week" ? "주" : "월"}
                </button>
              ))}
            </div>
            {view === "month" ? (
              <>
                <button onClick={() => move(-1)} className="tap rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft" aria-label="이전 달">‹</button>
                <button onClick={() => { setCur({ y: today.getFullYear(), m: today.getMonth() }); setSelected(todayIso); }} className="tap rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">오늘</button>
                <button onClick={() => move(1)} className="tap rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft" aria-label="다음 달">›</button>
              </>
            ) : (
              <>
                <button onClick={() => setWeekStart(addDays(ws, -7))} className="tap rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft" aria-label="이전 주">‹</button>
                <button onClick={() => { setWeekStart(null); setSelected(todayIso); }} className="tap rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">오늘</button>
                <button onClick={() => setWeekStart(addDays(ws, 7))} className="tap rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft" aria-label="다음 주">›</button>
              </>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[0.6875rem] text-muted">
          {(Object.keys(TONE) as Kind[]).map((k) => (
            <span key={k} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: TONE[k] }} aria-hidden />{k}</span>
          ))}
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--ic-sales)]" aria-hidden />겹침</span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--ic-risk)]" aria-hidden />지난 납기</span>
        </div>
        {view === "week" && (
          <ol className="mt-3 divide-y divide-line" aria-label="주간 일정">
            {weekDays.map((d) => {
              const es = byDate.get(d) ?? [];
              const isToday = d === todayIso;
              const clash = es.filter((e) => e.kind === "설치·납기").length >= 2;
              return (
                <li key={d} className="py-2" data-week-day={d}>
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex min-w-[4.5rem] items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-bold tabular-nums ${isToday ? "bg-accent" : "text-ink-2"}`} style={isToday ? { color: "var(--on-accent)" } : undefined}>
                      {fmtK(d)}
                    </span>
                    {clash && <span className="rounded bg-[var(--ic-sales)]/15 px-1.5 text-[0.625rem] font-black text-[var(--ink-sales)]">겹침</span>}
                    {es.length === 0 && <span className="text-xs text-muted">일정 없음</span>}
                  </div>
                  {es.length > 0 && <ul className="ml-1 mt-1 divide-y divide-line/60">{es.map((e, i) => <EventRow key={i} e={e} />)}</ul>}
                </li>
              );
            })}
          </ol>
        )}

        {view === "month" && (
          <>
            <div className="mt-3 grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-line bg-line" role="grid" aria-label={`${cur.y}년 ${cur.m + 1}월 일정`} onKeyDown={onGridKey}>
              <div role="row" className="contents">
              {DAYS.map((d, i) => (
                <div key={d} role="columnheader" className={`bg-canvas py-1.5 text-center text-[0.625rem] font-bold ${i === 0 ? "text-[var(--ink-risk)]" : i === 6 ? "text-[var(--ink-overview)]" : "text-muted"}`}>{d}</div>
              ))}
              </div>
              {/* 한 주를 한 row로 묶는다(화면에는 영향 없음) — 낭독기가 '몇째 주 무슨 요일'인지 말할 수 있게 */}
              {Array.from({ length: cells.length / 7 }, (_, w) => (
              <div role="row" className="contents" key={w}>
              {cells.slice(w * 7, w * 7 + 7).map((d, j) => {
                const i = w * 7 + j;
                const key = d ? iso(cur.y, cur.m, d) : "";
                const es = d ? byDate.get(key) ?? [] : [];
                const clash = es.filter((e) => e.kind === "설치·납기").length >= 2;
                const isToday = key === todayIso;
                const isSel = key === selected;
                if (!d) return <div key={i} role="gridcell" className="min-h-[3.25rem] bg-canvas/60 sm:min-h-[5.5rem]" aria-hidden />;
                return (
                  <button
                    key={i}
                    type="button"
                    role="gridcell"
                    data-date={key}
                    aria-label={`${cur.m + 1}월 ${d}일 ${es.length}건`}
                    aria-selected={isSel}
                    tabIndex={isSel || (!selected && isToday) || (!selected && !monthEvents.length && d === 1) ? 0 : -1}
                    onClick={() => setSelected(isSel ? null : key)}
                    className={`min-h-[3.25rem] min-w-0 bg-surface p-1 text-left align-top transition-colors hover:bg-canvas focus-visible:relative focus-visible:z-10 sm:min-h-[5.5rem] sm:p-1.5 ${isSel ? "bg-accent/10 shadow-[inset_0_0_0_2px_var(--accent)]" : ""}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[0.6875rem] tabular-nums ${isToday ? "bg-accent font-black" : "text-ink-2"}`} style={isToday ? { color: "var(--on-accent)" } : undefined}>{d}</span>
                      {clash && <span className="rounded bg-[var(--ic-sales)]/15 px-1 text-[0.625rem] font-black text-[var(--ink-sales)]" title="같은 날 설치·납기 2건 이상">겹침</span>}
                    </div>
                    {/* 모바일: 점 · 데스크톱: 칩 */}
                    <div className="mt-1 flex flex-wrap gap-0.5 sm:hidden">
                      {es.slice(0, 4).map((e, j) => (
                        <span key={j} className="h-1.5 w-1.5 rounded-full" style={{ background: e.overdue ? "var(--ic-risk)" : TONE[e.kind] }} aria-hidden />
                      ))}
                    </div>
                    <ul className="mt-1 hidden space-y-0.5 sm:block">
                      {es.slice(0, 3).map((e, j) => (
                        <li key={j} className="truncate rounded px-1 py-0.5 text-[0.625rem] font-semibold leading-tight" style={{ color: ink(e.overdue ? "var(--ic-risk)" : TONE[e.kind]), background: `color-mix(in srgb, ${e.overdue ? "var(--ic-risk)" : TONE[e.kind]} 12%, transparent)` }} title={`${e.title} — ${e.sub}`}>
                          {e.title}
                        </li>
                      ))}
                      {es.length > 3 && <li className="px-1 text-[0.625rem] text-muted">+{es.length - 3}</li>}
                    </ul>
                  </button>
                );
              })}
              </div>
              ))}
            </div>
            {/* 선택한 날 — 폰에서 점만 보이던 한계를 여기서 푼다 */}
            {selected && (
              <div className="mt-3 rounded-xl border border-accent/40 bg-canvas p-3" data-testid="day-panel" aria-live="polite">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-ink">{fmtK(selected)} <span className="text-xs font-normal text-muted">· {selectedEvents.length}건</span></p>
                  <button onClick={() => setSelected(null)} className="tap rounded-lg px-2 py-1 text-xs font-semibold text-muted hover:bg-soft" aria-label="선택 해제">닫기</button>
                </div>
                {selectedEvents.length === 0 ? (
                  <p className="mt-1 text-xs text-muted">이 날에는 납기·제작 납기가 없습니다. ← → 키로 다른 날을 볼 수 있습니다.</p>
                ) : (
                  <ul className="mt-1 divide-y divide-line">{selectedEvents.map((e, i) => <EventRow key={i} e={e} />)}</ul>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* 목록 — 겹침 · 지난 납기 · 다가오는 30일 */}
      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-sm">
          <h3 className="font-bold text-ink">
            겹치는 날 <span className="text-xs font-normal text-muted">— {cur.m + 1}월, 규칙: 같은 날 설치·납기 2건 이상</span>
          </h3>
          {clashDays.length === 0 ? (
            <p className="mt-2 text-sm text-muted">이번 달에는 같은 날 겹치는 설치·납기가 없습니다.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {clashDays.map(([d, es]) => (
                <li key={d} className="rounded-xl border border-[var(--ic-sales)]/30 bg-[var(--ic-sales)]/6 p-3 text-sm">
                  <p className="font-bold text-ink">{d.slice(5).replace("-", ".")} · {es.length}건</p>
                  <ul className="mt-1 space-y-0.5 text-xs text-ink-2">
                    {es.map((e, i) => <li key={i}>{e.title} <span className="text-muted">— {e.sub}</span></li>)}
                  </ul>
                  <p className="mt-1.5 text-[0.6875rem] text-muted">시공팀·차량 배정은 아직 없습니다 — 파이프라인에서 납기를 조정하거나 야간·주말 시공으로 나누세요.</p>
                </li>
              ))}
            </ul>
          )}
          {overdue.length > 0 && (
            <>
              <h4 className="mt-5 text-sm font-bold text-[var(--ink-risk)]">지난 납기 · 미완료 {overdue.length}건</h4>
              <ul className="mt-2 space-y-1.5 text-xs">
                {overdue.map((e, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2">
                    <span className="min-w-0 truncate text-ink-2"><b className="text-ink">{e.title}</b> — {e.sub}</span>
                    <Link href={e.href} className="tap tap-pad shrink-0 tabular-nums text-muted hover:text-ink">{e.date.slice(5)} →</Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface p-5 shadow-sm">
          <h3 className="font-bold text-ink">다가오는 30일 <span className="text-xs font-normal text-muted">({in30.length}건)</span></h3>
          {in30.length === 0 ? (
            <p className="mt-2 text-sm text-muted">30일 안에 잡힌 납기가 없습니다.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {in30.map((e, i) => (
                <li key={i} className="flex items-center gap-3 py-2 text-sm">
                  <span className="w-12 shrink-0 tabular-nums text-xs font-bold text-ink">{e.date.slice(5).replace("-", ".")}</span>
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: TONE[e.kind] }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-ink-2"><b className="text-ink">{e.title}</b> — {e.sub}</span>
                  <Link href={e.href} className="tap tap-pad shrink-0 text-xs text-muted hover:text-ink">열기 →</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p className="text-[0.6875rem] text-muted">※ 날짜는 파이프라인 납기와 파트너 발주 납기에서 가져옵니다(시드 값은 DEMO). 시공팀·차량·장비 배정은 향후 확장(설치 일정·배차)에 남아 있습니다.</p>
    </div>
  );
}

function Stat({ label, value, sub, bar, accent }: { label: string; value: string; sub?: string; bar: string; accent?: boolean }) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-line bg-surface p-4 pl-5 shadow-sm">
      <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: bar }} aria-hidden />
      <p className="text-xs text-muted">{label}</p>
      <p className={`mt-1 text-xl font-black tabular-nums ${accent ? "" : "text-ink"}`} style={accent ? { color: ink(bar) } : undefined}>{value}</p>
      {sub && <p className="mt-0.5 text-[0.6875rem] text-muted">{sub}</p>}
    </div>
  );
}
