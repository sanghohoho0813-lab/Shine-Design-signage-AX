"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useApp, fmtTime } from "@/lib/store";
import { marginOf } from "@/lib/data";
import { useActivity, useInquiries, useOrders, useTodo, useVisibleBidStates, todayIso } from "@/lib/hooks";
import { addDays, dayOf, isDate, mondayOf, shortDate } from "@/lib/date";
import { MONEY_KPIS, kpiNow } from "@/lib/kpi";
import { agenda, handledRate, ownerLoad, replyHours, upcoming, weekLabel, weeklyText, weekStats } from "@/lib/weekly";
import { effectiveState, openProject } from "@/lib/todo";
import { copyText } from "@/lib/file";
import { outsideTouches } from "@/lib/activity";
import { toast } from "@/components/Toast";
import { PageHeader } from "@/components/ax/PageHeader";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { WhoAmI } from "@/components/ax/Timeline";

/* ---------------------------------------------------------------------------
   주간 점검 (v21) — 월요일 5분 회의를 이 화면 하나로.
   ① 먼저 볼 것 → ② 앞으로 7일 → ③ 담당자별 → ④ 결정한 것 저장 → 카톡으로 공유
   이번 주만 '지금 상태'를 보여준다. 지난 주는 그때 저장한 숫자와 그 주의 기록 수만 보인다
   (지난주에 무엇이 멈춰 있었는지는 지금 다시 계산할 수 없다).
--------------------------------------------------------------------------- */

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const KPI_SHORT: Record<string, string> = { "quote-lead": "문의→견적", "margin-miss": "Margin 미달", "inquiry-conv": "수주 전환", "bid-win": "낙찰률", "per-head": "1인당 건수" };

export default function WeeklyPage() {
  return (
    <Suspense fallback={<AxSkeleton variant="cards" />}>
      <Weekly />
    </Suspense>
  );
}

function Weekly() {
  const app = useApp();
  const { projects, team, role, weeklyReviews, baselines, pilotStartedAt, dataMode, hydrated, saveReview, actionStates, me } = app;
  const orders = useOrders();
  const inquiries = useInquiries();
  const activity = useActivity();
  const todo = useTodo();
  const bidStates = useVisibleBidStates();
  const today = todayIso();
  const thisWeek = mondayOf(today);
  const asked = useSearchParams().get("week");
  const [week, setWeek] = useState(() => (asked && isDate(asked) && mondayOf(asked) <= thisWeek ? mondayOf(asked) : thisWeek));
  const current = week === thisWeek;
  const review = weeklyReviews.find((r) => r.week === week);
  const [decision, setDecision] = useState("");
  const [editing, setEditing] = useState(false);
  // 주를 옮기거나 다른 탭이 저장하면 그 주의 내용으로
  useEffect(() => { setDecision(review?.decision ?? ""); setEditing(false); }, [week, review?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const stats = useMemo(() => weekStats(activity, week), [activity, week]);
  const before = useMemo(() => weekStats(activity, addDays(week, -7)), [activity, week]);
  const outside = useMemo(() => outsideTouches(orders, inquiries), [orders, inquiries]);
  const items = useMemo(() => agenda(projects, team, today, outside), [projects, team, today, outside]);
  const next7 = useMemo(() => upcoming(projects, orders, today), [projects, orders, today]);
  const load = useMemo(() => ownerLoad(projects, team, today, outside), [projects, team, today, outside]);
  const reply = useMemo(() => replyHours(inquiries, week), [inquiries, week]);

  if (!hydrated) return <AxSkeleton variant="cards" />;

  const handledIds = new Set(activity.filter((a) => a.taskId && dayOf(a.at) >= week && dayOf(a.at) <= addDays(week, 6)).map((a) => a.taskId!));
  const openIds = todo.filter((t) => !t.id.startsWith("week-") && effectiveState(actionStates[t.id], today).state === "todo").map((t) => t.id);
  // 지난 주의 '안 본 할 일'은 알 수 없다 — 저장해 둔 값만 쓴다
  const rate = current ? handledRate(handledIds, openIds) : review?.use.rate ?? null;
  const values = kpiNow(projects, inquiries, marginOf as never, bidStates, team.length);
  const canSeeMoney = role !== "staff";
  const kpis = MONEY_KPIS.filter((k) => canSeeMoney || k.id !== "margin-miss");
  const pilotReviews = weeklyReviews.filter((r) => r.stage !== "DEMO");
  const baseline = [...baselines].reverse().find((b) => b.stage !== "DEMO") ?? null;
  const showForm = !review || editing;
  /* 새 점검은 이번 주와 지난주만 — 더 오래된 주에 오늘의 KPI를 적으면 그 주의 기록이 아니다 */
  const canClose = current || week === addDays(thisWeek, -7);

  const save = () => {
    const v = decision.trim();
    if (!v) { toast("결정한 것을 한 줄이라도 적어 주세요 — '특이사항 없음'도 괜찮습니다", "info"); return; }
    // 지난 주의 글을 고칠 때는 그때 고정한 숫자를 건드리지 않는다 — Baseline과 견주는 근거다 (v22)
    if (review && !current) saveReview({ week, decision: v, use: review.use, values: review.values, stage: review.stage });
    else saveReview({ week, decision: v, use: { days: stats.days, handled: stats.handled, rate, notes: stats.notes }, values });
    setEditing(false);
    toast(`${weekLabel(week)} 점검을 저장했습니다`);
  };
  const share = async () => {
    const text = weeklyText({ monday: week, stats, agenda: current ? items : [], upcoming: current ? next7 : [], decision: showForm ? decision : review?.decision ?? "" });
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try { await navigator.share({ text }); return; } catch (e) { if ((e as DOMException)?.name === "AbortError") return; }
    }
    toast((await copyText(text)) ? "복사했습니다 — 카톡 대화방에 붙여넣으세요" : "복사할 수 없습니다", "ok");
  };

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <PageHeader title="주간 점검" purpose="일주일에 한 번, 5분. 멈춘 프로젝트와 다음 납기를 함께 보고 결정한 것을 한 줄 남깁니다. 숫자는 이미 남은 기록에서 셉니다." stat={review ? `점검 완료 · ${fmtTime(review.at)}${review.by ? ` ${review.by}` : ""}` : "아직 점검 전"}>
        <button type="button" onClick={share} className="tap btn btn-ghost btn-sm no-print">↗ 카톡으로 공유</button>
      </PageHeader>

      {/* 주 이동 */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface p-2 shadow-sm" role="group" aria-label="주 이동">
        <button type="button" onClick={() => setWeek(addDays(week, -7))} className="tap flex h-11 w-11 items-center justify-center rounded-xl text-lg text-ink-2 hover:bg-soft" aria-label="지난주">‹</button>
        <div className="min-w-0 text-center">
          <p className="font-bold tabular-nums text-ink" data-testid="week-label">{weekLabel(week)}</p>
          <p className="text-xs text-muted">{current ? "이번 주" : week === addDays(thisWeek, -7) ? "지난주" : `${Math.round((Date.parse(thisWeek) - Date.parse(week)) / 604800000)}주 전`}</p>
        </div>
        <button type="button" onClick={() => setWeek(addDays(week, 7))} disabled={current} className="tap flex h-11 w-11 items-center justify-center rounded-xl text-lg text-ink-2 hover:bg-soft disabled:opacity-30" aria-label="다음 주">›</button>
      </div>

      {/* 이 주의 움직임 */}
      <section aria-label="이 주의 움직임" className="grid grid-cols-3 gap-2 sm:grid-cols-6" data-testid="week-stats">
        {([["새 프로젝트", stats.created, before.created], ["단계 이동", stats.moved, before.moved], ["완료", stats.done, before.done], ["납기 변경", stats.deadlines, before.deadlines], ["남긴 기록", stats.notes, before.notes], ["처리한 할 일", stats.handled, before.handled]] as const).map(([k, v, b]) => (
          <div key={k} className="rounded-xl border border-line bg-surface p-3 text-center shadow-sm">
            <p className="text-[0.6875rem] text-muted">{k}</p>
            <p className={`mt-0.5 text-xl font-black tabular-nums ${v ? "text-ink" : "font-semibold text-muted"}`}>{v}</p>
            <p className="text-[0.625rem] tabular-nums text-muted">전주 {b}</p>
          </div>
        ))}
      </section>

      {!current && (
        <p className="rounded-xl bg-canvas p-3.5 text-xs text-muted">지난 주에 무엇이 멈춰 있었는지는 다시 계산할 수 없어 보여주지 않습니다. 위 숫자는 그 주에 남은 기록을 센 것이고, 아래는 그때 저장한 내용입니다.</p>
      )}

      {current && (
        <>
          <Step n={1} title="먼저 볼 것" count={items.length} testId="agenda">
            {items.length === 0 ? (
              <Empty>지난 납기·높은 리스크·멈춘 프로젝트가 없습니다. 바로 결정으로 넘어가도 됩니다.</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {items.map((a) => (
                  <li key={a.id}>
                    <Link href={openProject(a.id)} className="tap flex items-start gap-3 py-3 hover:bg-canvas">
                      <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: a.weight >= 80 ? "var(--ic-risk)" : a.weight >= 40 ? "var(--ic-sales)" : "var(--ic-system)" }} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-bold text-ink">{a.client} <span className="font-normal text-muted">· {a.name}</span></span>
                        <span className="mt-1 flex flex-wrap gap-1.5">
                          {a.reasons.map((r) => <span key={r} className="rounded-md bg-soft px-1.5 py-0.5 text-[0.6875rem] font-semibold text-ink-2">{r}</span>)}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-xs text-muted">{a.stage}<br />{a.owner}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Step>

          <Step n={2} title="앞으로 7일" count={next7.length} testId="next7">
            {next7.length === 0 ? (
              <Empty>7일 안에 닥치는 납기가 없습니다. 날짜가 &lsquo;미정&rsquo;인 프로젝트 {projects.filter((p) => p.stage !== "완료" && !isDate(p.deadline)).length}건은 여기에 나오지 않습니다.</Empty>
            ) : (
              <ul className="divide-y divide-line">
                {next7.map((u, i) => (
                  <li key={i}>
                    <Link href={u.kind === "제작" ? "/ax/production" : openProject(u.projectId)} className="tap flex items-center gap-3 py-2.5 hover:bg-canvas">
                      <span className="w-16 shrink-0 text-sm font-bold tabular-nums text-ink">{shortDate(u.date)} <span className="text-xs font-normal text-muted">{DOW[new Date(u.date + "T00:00:00").getDay()]}</span></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">{u.title}</span>
                        <span className="block truncate text-xs text-muted">{u.sub}</span>
                      </span>
                      <span className="shrink-0 rounded-md px-1.5 py-0.5 text-[0.6875rem] font-bold" style={{ color: u.kind === "제작" ? "var(--ink-partner)" : "var(--ink-ops)", background: `color-mix(in srgb, ${u.kind === "제작" ? "var(--ic-partner)" : "var(--ic-ops)"} 12%, transparent)` }}>{u.kind}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Step>

          <Step n={3} title="담당자별" testId="owner-load">
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {load.map((o) => (
                <li key={o.name} className="rounded-xl border border-line p-3.5">
                  <p className="flex items-baseline justify-between gap-2"><b className="truncate text-ink">{o.name}</b><span className="shrink-0 text-sm tabular-nums text-ink-2">진행 <b className="text-ink">{o.active}</b></span></p>
                  <p className="mt-1 flex flex-wrap gap-x-3 text-xs tabular-nums">
                    <span className={o.late ? "font-semibold text-[var(--ink-risk)]" : "text-muted"}>지난 납기 {o.late}</span>
                    <span className={o.soon ? "font-semibold text-[var(--ink-sales)]" : "text-muted"}>7일 안 {o.soon}</span>
                    <span className={o.quiet ? "font-semibold text-ink-2" : "text-muted"}>멈춤 {o.quiet}</span>
                  </p>
                </li>
              ))}
            </ul>
          </Step>
        </>
      )}

      <Step n={current ? 4 : undefined} title="결정한 것" testId="decision">
        {showForm ? (
          canClose || editing ? (
            <form onSubmit={(e) => { e.preventDefault(); save(); }} aria-label="주간 점검 저장" className="no-print">
              <textarea value={decision} onChange={(e) => setDecision(e.target.value)} rows={4} maxLength={2000} className="input" aria-label="결정한 것" placeholder={"예:\n○○보건소 도장은 금요일까지 재작업, 이팀장 확인\n○○도서관 견적서는 목요일 오전 발송"} />
              {!me && <div className="mt-2"><WhoAmI label="기록에 남길 이름" /></div>}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted">{!current && !review ? "그 주의 '할 일 확인률'은 지금 알 수 없어 비워 둡니다." : review && !current ? "글만 바뀝니다. 그 주에 고정한 숫자는 그대로 둡니다." : "저장하면 이 주의 숫자도 함께 고정됩니다."}</span>
                <span className="flex gap-2">
                  {editing && <button type="button" onClick={() => { setEditing(false); setDecision(review?.decision ?? ""); }} className="tap btn btn-ghost btn-sm">취소</button>}
                  <button type="submit" className="tap btn btn-primary btn-sm">{review ? "고쳐 저장" : "점검 완료로 저장"}</button>
                </span>
              </div>
            </form>
          ) : (
            <Empty>이 주에는 저장한 점검이 없습니다. 새 점검은 이번 주와 지난주만 쓸 수 있습니다. 오래된 주에 오늘의 숫자를 적으면 그 주의 기록이 되지 않기 때문입니다.</Empty>
          )
        ) : (
          <div data-testid="review-saved">
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{review!.decision}</p>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <span className="text-xs text-muted">{fmtTime(review!.at)}{review!.by ? ` · ${review!.by}` : ""} 저장</span>
              <button type="button" onClick={() => setEditing(true)} className="tap btn btn-ghost btn-sm no-print">✎ 고치기</button>
            </div>
          </div>
        )}
      </Step>

      {/* 쓰고 있는가 — PILOT의 재설계 기준을 숫자로 */}
      <Step title="잘 쓰고 있나" testId="adoption">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Mini label="쓴 날" value={`${stats.days}일`} sub="이 주 7일 중" />
          <Mini label="할 일 확인률" value={rate === null ? "—" : `${rate}%`} sub={rate === null ? (current ? "추천된 할 일 없음" : "저장된 값 없음") : rate < 30 ? "30% 미만 — 이유를 물어보세요" : "손댄 것 ÷ 추천된 것"} warn={rate !== null && rate < 30} />
          <Mini label="문의 첫 응대" value={reply.avg === null ? "—" : reply.avg < 48 ? `${reply.avg.toFixed(1)}시간` : `${(reply.avg / 24).toFixed(1)}일`} sub={reply.waiting ? `기다리는 문의 ${reply.waiting}건` : reply.avg === null ? "이 주 문의 없음" : "평균"} warn={reply.waiting > 0} />
          <Mini label="기록한 사람" value={`${stats.people.length}명`} sub={stats.people.length ? stats.people.map((p) => `${p.name} ${p.count}`).join(" · ") : "이름이 남은 기록 없음"} />
        </div>
        <p className="mt-2 text-[0.6875rem] text-muted">4주 동안 할 일 확인률이 30%에 못 미치거나 적는 시간이 전보다 늘면, 사람 탓이 아니라 화면을 다시 설계할 때입니다.</p>
      </Step>

      {/* 주별 흐름 — 저장한 점검만. PILOT 이전 값과 섞지 않는다 */}
      <Step title="주별 흐름" testId="trend">
        {pilotReviews.length === 0 ? (
          <Empty>{dataMode === "real" && pilotStartedAt ? "점검을 저장하면 주마다 한 줄씩 쌓입니다. 4주가 모이면 Baseline과 비교할 수 있습니다." : "PILOT을 시작한 뒤 저장한 점검만 여기에 쌓입니다. 시연 값은 섞지 않습니다."}</Empty>
        ) : (
          <div className="max-w-full overflow-x-auto scrollbar-thin" tabIndex={0} role="region" aria-label="주별 흐름 표">
            <table className="w-full min-w-[34rem] text-sm tabular-nums">
              <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="py-2 pr-3 font-medium">주</th>{kpis.map((k) => <th key={k.id} className="py-2 pr-3 font-medium">{KPI_SHORT[k.id] ?? k.name}</th>)}<th className="py-2 pr-3 font-medium">쓴 날</th><th className="py-2 font-medium">확인률</th></tr></thead>
              <tbody>
                {baseline && (
                  <tr className="border-b border-line bg-canvas text-ink-2"><th scope="row" className="py-2 pr-3 text-left font-semibold">Baseline {shortDate(dayOf(baseline.at))}</th>{kpis.map((k) => <td key={k.id} className="py-2 pr-3">{baseline.values[k.id] ?? "—"}</td>)}<td className="py-2 pr-3 text-muted">·</td><td className="py-2 text-muted">·</td></tr>
                )}
                {pilotReviews.map((r) => (
                  <tr key={r.week} className={`border-b border-line last:border-0 ${r.week === week ? "bg-accent/8 font-semibold" : ""}`}>
                    <th scope="row" className="py-1 pr-3 text-left font-semibold"><button type="button" onClick={() => { setWeek(r.week); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="tap rounded-md px-1 text-ink underline-offset-2 hover:underline">{shortDate(r.week)} 주</button></th>
                    {kpis.map((k) => <td key={k.id} className="py-1 pr-3 text-ink">{r.values[k.id] ?? "—"}</td>)}
                    <td className="py-1 pr-3 text-ink-2">{r.use.days}일</td>
                    <td className="py-1 text-ink-2">{r.use.rate === null ? "—" : `${r.use.rate}%`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-2 text-[0.6875rem] text-muted">값을 나란히 놓을 뿐 개선율을 계산하지 않습니다. 4주 미만의 차이는 우연일 수 있습니다.</p>
      </Step>
    </div>
  );
}

function Step({ n, title, count, testId, children }: { n?: number; title: string; count?: number; testId?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5" data-testid={testId}>
      <h3 className="mb-2 flex items-center gap-2 font-bold text-ink">
        {n !== undefined && <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-shell text-xs font-black text-white" aria-hidden>{n}</span>}
        {title}
        {count !== undefined && count > 0 && <span className="text-sm font-semibold tabular-nums text-muted">{count}</span>}
      </h3>
      {children}
    </section>
  );
}
const Empty = ({ children }: { children: React.ReactNode }) => <p className="rounded-xl bg-canvas p-4 text-sm text-muted">{children}</p>;
function Mini({ label, value, sub, warn }: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className={`min-w-0 rounded-xl border p-3 ${warn ? "border-[var(--ic-sales)]/50 bg-[var(--ic-sales)]/6" : "border-line"}`}>
      <p className="text-[0.6875rem] text-muted">{label}</p>
      <p className="mt-0.5 text-lg font-black tabular-nums text-ink">{value}</p>
      <p className={`break-words text-[0.6875rem] ${warn ? "font-semibold text-[var(--ink-sales)]" : "text-muted"}`}>{sub}</p>
    </div>
  );
}
