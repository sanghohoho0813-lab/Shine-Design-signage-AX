"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/lib/store";
import { fmtKRWshort } from "@/lib/data";
import { BUSINESS_RECORDS } from "@/lib/records";
import { buildClients, isNamed, months, newProjectHref, recordsOf, type Client } from "@/lib/client";
import { localDate, shortDate } from "@/lib/date";
import { photoCount } from "@/lib/photo";
import { matchText } from "@/lib/search";
import { openProject } from "@/lib/todo";
import { PageHeader } from "@/components/ax/PageHeader";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { EmptyState } from "@/components/ax/EmptyState";
import { Icons } from "@/components/ax/icons";
import { STAGE_COLORS, STAGE_INK } from "@/components/ax/stage";

/* ---------------------------------------------------------------------------
   거래처 (v26) — 발주처별로 지금까지의 일과 다시 연락할 때를 본다.
   새 입력은 없다: 프로젝트·견적서·기록과 지명원 실적 337건을 이름으로 묶는다.
--------------------------------------------------------------------------- */
const FOLD = 20;

export default function ClientsPage() {
  const { projects, archivedProjects, hydrated, role } = useApp();
  const today = localDate();
  const clients = useMemo(() => buildClients(projects, archivedProjects, today), [projects, archivedProjects, today]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  if (!hydrated) return <AxSkeleton variant="list" />;
  const money = role !== "staff";
  const recall = clients.filter((c) => c.recall !== null).sort((a, b) => b.recall! - a.recall!);
  const found = clients.filter((c) => matchText([c.name, c.contact?.name ?? "", c.contact?.phone ?? "", ...c.projects.map((p) => p.name)].join(" "), q));
  const shown = all || q.trim() ? found : found.slice(0, FOLD);
  const nameless = projects.filter((p) => !isNamed(p)).length;
  const repeat = clients.filter((c) => c.projects.length > 1).length;

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <PageHeader title="거래처" purpose="발주처별로 지금까지의 프로젝트와 견적, 마지막 연락을 모아 봅니다. 끝난 지 6개월이 지나도록 조용한 곳은 다시 연락할 때로 알려줍니다." stat={`${clients.length}곳${repeat ? ` · 두 번 이상 ${repeat}곳` : ""}`} />

      {clients.length === 0 ? (
        <EmptyState icon="🤝" testId="clients-empty" title="아직 거래처가 없습니다" desc="프로젝트를 등록하면 발주처 이름으로 저절로 모입니다. 따로 입력할 것은 없습니다." actions={[{ label: "＋ 새 프로젝트", href: "/ax/pipeline?new=1", primary: true }]} />
      ) : (
        <>
          {recall.length > 0 && !q.trim() && (
            <section className="rounded-2xl border border-[var(--ic-sales)]/40 bg-[var(--ic-sales)]/6 p-4" aria-labelledby="recall-title" data-testid="recall">
              <h3 id="recall-title" className="text-sm font-bold text-ink">다시 연락할 때 <span className="tabular-nums text-[var(--ink-sales)]">{recall.length}</span></h3>
              <p className="mt-0.5 text-xs text-ink-2">마지막 기록 뒤 6개월이 넘었습니다. 설치한 사인의 상태를 묻는 전화 한 통이면 됩니다. 통화한 뒤 기록을 남기면 목록에서 빠집니다.</p>
              <ul className="mt-2 space-y-1.5">
                {recall.slice(0, 5).map((c) => (
                  <li key={c.key} className="flex items-center gap-2 rounded-xl border border-line bg-surface py-1.5 pl-3 pr-1.5">
                    <Link href={openProject(c.projects[0].id)} className="tap min-w-0 flex-1 py-1">
                      <span className="block truncate text-sm font-bold text-ink">{c.name}</span>
                      <span className="block truncate text-xs text-muted">{months(c.recall!)}째 조용함 · {c.projects[0].name}</span>
                    </Link>
                    <Call c={c} />
                  </li>
                ))}
              </ul>
              {recall.length > 5 && <p className="mt-2 text-xs text-muted">외 {recall.length - 5}곳 — 아래 목록에서 볼 수 있습니다.</p>}
            </section>
          )}

          <label className="relative block">
            <span className="sr-only">거래처 검색</span>
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted [&>svg]:h-4 [&>svg]:w-4" aria-hidden>{Icons.search}</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} className="input pl-9" aria-label="거래처 검색" placeholder="기관 · 담당자 · 전화 (초성도 됩니다)" enterKeyHint="search" autoComplete="off" />
          </label>

          <ul className="space-y-2" data-testid="client-list">
            {shown.map((c) => <Row key={c.key} c={c} open={open === c.key} onToggle={() => setOpen(open === c.key ? null : c.key)} money={money} />)}
          </ul>
          {found.length === 0 && <p className="rounded-xl bg-canvas p-6 text-center text-sm text-muted">&lsquo;{q}&rsquo;와 맞는 거래처가 없습니다.</p>}
          {nameless > 0 && !q.trim() && <p className="text-xs text-muted" data-testid="nameless">발주처 이름이 없는 프로젝트 {nameless}건은 묶지 않았습니다. 프로젝트에서 이름을 넣으면 여기에 나타납니다.</p>}
          {!q.trim() && found.length > FOLD && <button type="button" onClick={() => setAll(!all)} className="tap w-full rounded-xl border border-line py-2.5 text-xs font-semibold text-ink-2 hover:bg-soft">{all ? "접기" : `나머지 ${found.length - FOLD}곳 더 보기`}</button>}
        </>
      )}
    </div>
  );
}

function Call({ c }: { c: Client }) {
  if (!c.contact?.phone) return <Link href={openProject(c.projects[0].id)} className="tap flex h-10 w-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-line text-muted opacity-60 hover:bg-soft [&>svg]:h-5 [&>svg]:w-5" aria-label={`${c.name} 연락처 없음 — 프로젝트에서 추가`} title="연락처 없음 — 눌러서 추가">{Icons.phone}</Link>;
  return (
    <a href={`tel:${c.contact.phone.replace(/[^\d+]/g, "")}`} className="tap flex h-10 w-11 shrink-0 items-center justify-center rounded-lg border border-line text-ink-2 hover:bg-soft [&>svg]:h-5 [&>svg]:w-5" aria-label={`${c.name} ${c.contact.name ?? ""} 전화`} title={`${c.contact.name ?? ""} ${c.contact.phone}`}>{Icons.phone}</a>
  );
}

function Row({ c, open, onToggle, money }: { c: Client; open: boolean; onToggle: () => void; money: boolean }) {
  // 실적 검색은 337건을 훑는다 — 펼친 곳만
  const rec = useMemo(() => (open ? recordsOf(c.name, BUSINESS_RECORDS) : null), [open, c.name]);
  const photos = c.projects.reduce((n, p) => n + photoCount(p), 0);
  return (
    <li className="overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
      <div className="flex items-center gap-2 pr-2">
        <button type="button" onClick={onToggle} aria-expanded={open} className="tap flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left hover:bg-canvas">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold text-ink">{c.name}</span>
            <span className="mt-0.5 block truncate text-xs text-muted">
              {c.active.length > 0 && <b className="text-ink-2">진행 {c.active.length}</b>}{c.active.length > 0 && c.done.length > 0 && " · "}{c.done.length > 0 && `완료 ${c.done.length}`}{!c.active.length && !c.done.length && `${c.projects.length}건`}
              {money && c.won > 0 && <span className="hidden sm:inline"> · 수주 {fmtKRWshort(c.won)}</span>}
              {c.lastAt && ` · 마지막 ${c.lastAt.slice(2, 4)}.${shortDate(c.lastAt)}`}
            </span>
          </span>
          <span className={`text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden>▾</span>
        </button>
        <Call c={c} />
      </div>
      {open && (
        <div className="anim-reveal border-t border-line p-4">
          {money && c.won > 0 && <p className="mb-2 text-xs text-ink-2 sm:hidden">지금까지 수주 <b className="tabular-nums text-ink">{fmtKRWshort(c.won)}</b></p>}
          {c.contact && <p className="mb-3 break-words text-xs text-ink-2">담당 <b className="text-ink">{c.contact.name ?? "이름 없음"}</b>{c.contact.phone && <span className="tabular-nums"> · {c.contact.phone}</span>}{c.contact.email && ` · ${c.contact.email}`}</p>}
          <ul className="space-y-1.5" aria-label={`${c.name} 프로젝트`}>
            {c.projects.map((p) => (
              <li key={p.id}>
                <Link href={openProject(p.id)} className="tap flex items-center gap-2.5 rounded-xl border border-line px-3 py-2 hover:bg-soft">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: STAGE_COLORS[p.stage] }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-sm text-ink">{p.name}</span>
                  {money && p.budget > 0 && <span className="hidden shrink-0 text-xs tabular-nums text-muted sm:inline">{fmtKRWshort(p.budget)}</span>}
                  <span className="shrink-0 text-xs font-bold" style={{ color: STAGE_INK[p.stage] }}>{p.archived ? "보관" : p.stage}</span>
                </Link>
              </li>
            ))}
          </ul>
          {rec && (rec.length > 0 || photos > 0) && (
            <p className="mt-3 text-xs leading-relaxed text-ink-2" data-testid="client-records">
              {rec.length > 0 && <>지명원 실적 <b className="tabular-nums text-ink">{rec.length}건</b> <span className="text-muted">(예: {rec[0]})</span></>}
              {rec.length > 0 && photos > 0 && " · "}{photos > 0 && <>사진 <b className="tabular-nums text-ink">{photos}장</b></>}
            </p>
          )}
          <Link href={newProjectHref(c)} className="tap btn btn-ghost btn-sm mt-3">＋ 이 거래처로 새 프로젝트</Link>
        </div>
      )}
    </li>
  );
}
