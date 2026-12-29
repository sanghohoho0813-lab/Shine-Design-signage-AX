"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Project } from "@/lib/data";
import { useApp } from "@/lib/store";
import { dday } from "@/lib/date";
import { kindForStage } from "@/lib/photo";
import { matchProject } from "@/lib/search";
import { pushRecent, readRecent, recentProjects } from "@/lib/recent";
import { openProject } from "@/lib/todo";
import { track } from "@/lib/events";
import { Overlay } from "@/components/Overlay";
import { usePhotoUpload } from "./photo/usePhotoUpload";
import { NoteComposer } from "./Timeline";
import { STAGE_COLORS } from "./stage";
import { Icons } from "./icons";

/* ---------------------------------------------------------------------------
   빠른 기록 (v29) — 현장에서 한 손으로. 전화를 끊고 → 기록 → 프로젝트 → 한 줄. 화면을 옮기지 않는다.
   프로젝트 관리 → 목록에서 찾기 → 상세 열기 → 아래로 내리기, 네 번 걸리던 일이다. "바빠서 못 적는다"의 절반은 이 거리였다.
   프로젝트를 대신 골라 주지는 않는다 — 엉뚱한 곳에 적힌 기록은 없는 것보다 나쁘다.
--------------------------------------------------------------------------- */
export const openQuick = (projectId?: string) => window.dispatchEvent(new CustomEvent("shine-quick", { detail: projectId }));

export function QuickAdd() {
  const [at, setAt] = useState<{ id: string | null } | null>(null);
  useEffect(() => {
    const f = (e: Event) => { setAt({ id: (e as CustomEvent<string | undefined>).detail ?? null }); track("ax_quick_open", {}); };
    window.addEventListener("shine-quick", f);
    return () => window.removeEventListener("shine-quick", f);
  }, []);
  return at ? <QuickSheet start={at.id} onClose={() => setAt(null)} /> : null;
}

function QuickSheet({ start, onClose }: { start: string | null; onClose: () => void }) {
  const { projects } = useApp();
  const [id, setId] = useState(start);
  const p = projects.find((x) => x.id === id) ?? null;
  return (
    <Overlay onClose={onClose} align="right" labelledBy="quick-title">
      <div className="anim-drawer-r flex h-dvh w-[min(94vw,460px)] flex-col overflow-y-auto bg-surface shadow-2xl" data-testid="quick-add">
        <div className="sheet-head flex items-center justify-between gap-2 border-b border-line px-5 py-3">
          <h3 id="quick-title" className="font-black text-ink">빠른 기록</h3>
          <button type="button" onClick={onClose} className="tap h-10 w-10 rounded-lg text-muted hover:bg-soft" aria-label="닫기">✕</button>
        </div>
        <div className="flex-1 space-y-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {p ? <Write project={p} onBack={() => setId(null)} onDone={onClose} /> : <Pick onPick={(x) => { pushRecent(x); setId(x); }} onClose={onClose} />}
        </div>
      </div>
    </Overlay>
  );
}

function Pick({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const { projects } = useApp();
  const [q, setQ] = useState("");
  const [ids] = useState(readRecent);
  const list = useMemo(() => (q.trim() ? projects.filter((p) => matchProject(p, q)).sort((a, b) => Number(a.stage === "완료") - Number(b.stage === "완료")).slice(0, 12) : recentProjects(projects, ids, 7)), [projects, q, ids]);
  return (
    <>
      <label className="block text-xs font-semibold text-ink-2">어느 프로젝트인가요?
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing && list.length === 1) { e.preventDefault(); onPick(list[0].id); } }} className="input mt-1 font-normal" placeholder="발주처·사업명·담당 (초성도 됩니다)" aria-label="프로젝트 찾기" enterKeyHint="search" autoComplete="off" />
      </label>
      {list.length === 0 ? (
        <p className="rounded-xl bg-canvas p-4 text-center text-sm text-muted">{q.trim() ? `'${q.trim()}'에 맞는 프로젝트가 없습니다.` : "아직 등록한 프로젝트가 없습니다."}</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line" aria-label={q.trim() ? "찾은 프로젝트" : "최근 프로젝트"}>
          {list.map((p) => <li key={p.id}><Row p={p} onClick={() => onPick(p.id)} /></li>)}
        </ul>
      )}
      <Link href="/ax/pipeline?new=1" onClick={onClose} className="tap btn btn-ghost btn-sm w-full">＋ 새 프로젝트 등록</Link>
    </>
  );
}
function Row({ p, onClick }: { p: Project; onClick: () => void }) {
  const d = p.stage === "완료" ? null : dday(p.deadline);
  return (
    <button type="button" onClick={onClick} className="tap flex w-full items-center gap-3 bg-surface px-3.5 py-3 text-left hover:bg-soft">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STAGE_COLORS[p.stage] }} aria-hidden />
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-ink">{p.client}</span><span className="block truncate text-xs text-muted">{p.name}</span></span>
      <span className="shrink-0 text-right text-[0.6875rem] leading-tight text-muted"><span className="block font-semibold text-ink-2">{p.stage}</span>{d && <span className="tabular-nums">{d.label}</span>}</span>
    </button>
  );
}

function Write({ project: p, onBack, onDone }: { project: Project; onBack: () => void; onDone: () => void }) {
  const { busy, upload } = usePhotoUpload();
  const input = useRef<HTMLInputElement>(null);
  const kind = kindForStage(p.stage);
  const tel = p.contact?.phone?.replace(/[^\d+]/g, "");
  return (
    <>
      <div className="flex items-center gap-2 rounded-xl bg-canvas py-2 pl-3.5 pr-2">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: STAGE_COLORS[p.stage] }} aria-hidden />
        <p className="min-w-0 flex-1" data-testid="quick-target"><b className="block truncate text-sm text-ink">{p.client}</b><span className="block truncate text-xs text-muted">{p.name} · {p.stage}</span></p>
        <button type="button" onClick={onBack} className="tap shrink-0 rounded-lg px-2.5 py-2 text-xs font-semibold text-ink-2 hover:bg-soft" disabled={!!busy}>바꾸기</button>
      </div>
      <NoteComposer key={p.id} project={p} autoFocus onSaved={onDone} />
      <input ref={input} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="빠른 기록에 올릴 사진" onChange={(e) => { const f = e.target.files; void upload(p, kind, f).finally(() => { if (input.current) input.current.value = ""; }); }} />
      <div className="grid grid-cols-3 gap-2 [&>*]:min-h-11 [&>*]:gap-1.5 [&>*]:whitespace-nowrap [&>*]:px-1.5">
        <button type="button" disabled={!!busy} onClick={() => input.current?.click()} className="tap btn btn-ghost btn-sm disabled:opacity-60" data-testid="quick-photo"><span className="[&>svg]:h-4 [&>svg]:w-4" aria-hidden>{Icons.camera}</span>{busy ? `${busy.done}/${busy.all}` : `${kind} 사진`}</button>
        {tel ? <a href={`tel:${tel}`} className="tap btn btn-ghost btn-sm"><span className="[&>svg]:h-4 [&>svg]:w-4" aria-hidden>{Icons.phone}</span>전화</a> : <span />}
        <Link href={openProject(p.id)} onClick={onDone} className="tap btn btn-ghost btn-sm">상세 열기</Link>
      </div>
    </>
  );
}
