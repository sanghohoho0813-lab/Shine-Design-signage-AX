"use client";

import Link from "next/link";
import { useState } from "react";
import { STAGES, type Project } from "@/lib/data";
import { dayOf, daysBetween, localDate, shortDate } from "@/lib/date";
import { lastTouched } from "@/lib/merge";
import { REPLY_DAYS, draftOf, lastSent, quoteTotals, sheetHref, validUntil, waitingReply } from "@/lib/quote";
import { openProject } from "@/lib/todo";

/* ---------------------------------------------------------------------------
   견적서 현황 (v23) — '문의 → 견적 제출 소요일'을 줄이는 자리.
   왼쪽에서 오른쪽으로 한 방향이다: 아직 안 쓴 것 → 쓰는 중 → 보내고 답을 기다리는 것.
   오래 기다린 고객이 위에 온다.
--------------------------------------------------------------------------- */
const QUOTE_AT = STAGES.indexOf("견적");
const FOLD = 5;

export function QuoteBoard({ projects, archived }: { projects: Project[]; archived: Project[] }) {
  const today = localDate();
  const active = projects.filter((p) => p.stage !== "완료");
  const age = (p: Project) => { const at = p.stageLog?.[0]?.at; return at ? daysBetween(dayOf(at), today) : null; };
  const todo = active.filter((p) => !p.quotes?.length && STAGES.indexOf(p.stage) <= QUOTE_AT).sort((a, b) => (age(b) ?? -1) - (age(a) ?? -1));
  const drafts = active.filter((p) => draftOf(p)).sort((a, b) => (draftOf(a)!.createdAt < draftOf(b)!.createdAt ? -1 : 1));
  const waiting = active.map((p) => ({ p, w: waitingReply(p, today, lastTouched(p)) })).filter((x): x is { p: Project; w: NonNullable<typeof x.w> } => !!x.w).sort((a, b) => b.w.days - a.w.days);
  const sentAll = [...projects, ...archived].filter((p) => lastSent(p));
  const won = sentAll.filter((p) => !p.archived && STAGES.indexOf(p.stage) > QUOTE_AT).length;

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5" aria-labelledby="qb-title" data-testid="quote-board">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="qb-title" className="font-bold text-ink">견적서</h3>
        {sentAll.length > 0 && <p className="text-xs tabular-nums text-muted" data-testid="quote-record">지금까지 보낸 프로젝트 {sentAll.length}건 · 승인 {won}건</p>}
      </div>
      <div className="mt-3 grid gap-4 lg:grid-cols-3">
        <Col title="아직 안 쓴 것" n={todo.length} empty="견적서가 필요한 프로젝트가 없습니다." items={todo.map((p) => ({ id: p.id, href: sheetHref(p.id), client: p.client, name: p.name, sub: age(p) === null ? p.stage : `등록 ${age(p) === 0 ? "오늘" : `${age(p)}일째`} · ${p.stage}`, hot: (age(p) ?? 0) >= 7, act: "쓰기" }))} />
        <Col title="쓰는 중" n={drafts.length} empty="쓰다 만 견적서가 없습니다." items={drafts.map((p) => { const d = draftOf(p)!; const n = daysBetween(dayOf(d.createdAt), today); return { id: p.id, href: sheetHref(p.id, d.id), client: p.client, name: p.name, sub: `${d.rev}차 · ${n ? `${n}일째 쓰는 중` : "오늘 시작"} · ${quoteTotals(d).total.toLocaleString("ko-KR")}원`, hot: n >= 2, act: "이어 쓰기" }; })} />
        <Col title="답을 기다리는 중" n={waiting.length} empty="보내고 기다리는 견적이 없습니다." items={waiting.map(({ p, w }) => ({ id: p.id, href: openProject(p.id), client: p.client, name: p.name, sub: `${shortDate(w.quote.sent!.on)} 보냄 · ${w.days ? `${w.days}일째` : "오늘"} · ${w.expired ? "유효기간 지남" : `${shortDate(validUntil(w.quote))}까지`}`, hot: w.expired || w.quiet >= REPLY_DAYS, act: "확인" }))} />
      </div>
    </section>
  );
}

function Col({ title, n, items, empty }: { title: string; n: number; items: { id: string; href: string; client: string; name: string; sub: string; hot: boolean; act: string }[]; empty: string }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, FOLD);
  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-xs font-bold text-ink-2">{title} <span className="tabular-nums text-muted">{n}</span></p>
      {n === 0 ? (
        <p className="rounded-xl bg-canvas p-3 text-xs text-muted">{empty}</p>
      ) : (
        <ul className="space-y-1.5">
          {shown.map((x) => (
            <li key={x.id}>
              <Link href={x.href} className="tap flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 hover:bg-soft">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-ink">{x.client}</span>
                  <span className="block truncate text-xs text-muted">{x.name}</span>
                  <span className={`block truncate text-xs tabular-nums ${x.hot ? "font-semibold text-[var(--ink-sales)]" : "text-ink-2"}`}>{x.sub}</span>
                </span>
                <span className="shrink-0 text-xs font-bold text-accent">{x.act} →</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {n > FOLD && <button type="button" onClick={() => setAll(!all)} className="tap mt-1.5 w-full rounded-lg py-2 text-xs font-semibold text-muted hover:bg-soft">{all ? "접기" : `나머지 ${n - FOLD}건`}</button>}
    </div>
  );
}
