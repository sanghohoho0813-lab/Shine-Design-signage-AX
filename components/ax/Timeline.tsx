"use client";

import { useMemo, useState } from "react";
import { NOTE_KINDS, type NoteKind, type Project } from "@/lib/data";
import { useApp, fmtTime } from "@/lib/store";
import { useOrders } from "@/lib/hooks";
import { ACTIVITY_LABELS, inquiryActivity, newestFirst, orderActivity, projectActivity, type Activity, type ActivityKind } from "@/lib/activity";
import { addDays, isDate, localDate, mondayOf } from "@/lib/date";
import { dateLabel, parseWhen } from "@/lib/note";
import { toast, toastUndo } from "@/components/Toast";

/* ---------------------------------------------------------------------------
   진행 기록 (v20) — 통화·현장·회의에서 있었던 일을 프로젝트에 남기고,
   단계·납기·금액·발주·문의 이력과 한 줄기로 본다. "그거 어떻게 됐어요?"를 전화로
   묻지 않게 하는 것이 목적이다. 남긴 사람 이름은 이 기기의 '지금 쓰는 사람'.
--------------------------------------------------------------------------- */

const TONE: Record<ActivityKind, string> = {
  create: "var(--ic-overview)", stage: "var(--ic-ops)", back: "var(--ic-risk)", done: "var(--ic-evidence)", deadline: "var(--ic-partner)", note: "var(--ic-ai)",
  change: "var(--ic-sales)", archive: "var(--ic-system)", closeout: "var(--ic-evidence)", action: "var(--ic-overview)", order: "var(--ic-partner)", bid: "var(--ic-crm)",
  inquiry: "var(--ic-overview)", baseline: "var(--ic-system)", review: "var(--ic-ai)", draft: "var(--ic-system)", quote: "var(--ic-sales)", photo: "var(--ic-partner)", bill: "var(--ic-evidence)", proof: "var(--ic-ops)",
};

/** 이 기기를 지금 누가 쓰는지 — 한 번 고르면 기억한다 */
export function WhoAmI({ label = "누가 쓰고 있나요?" }: { label?: string }) {
  const { team, me, setMe } = useApp();
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="지금 쓰는 사람">
      <span className="mr-1 text-xs text-muted">{label}</span>
      {team.map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={me === n}
          onClick={() => setMe(me === n ? null : n)}
          className={`tap rounded-full border px-3 py-1 text-xs font-semibold ${me === n ? "border-shell bg-shell text-white" : "border-line bg-surface text-ink-2 hover:bg-soft"}`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

const draftKey = (id: string) => "shine-ui-note-" + id;
const readDraft = (id: string) => { try { return sessionStorage.getItem(draftKey(id)) ?? ""; } catch { return ""; } };
const keepDraft = (id: string, v: string) => { try { if (v.trim()) sessionStorage.setItem(draftKey(id), v); else sessionStorage.removeItem(draftKey(id)); } catch {} };

/** 한 줄 기록 — 프로젝트 화면과 '빠른 기록'이 함께 쓴다. 적다 만 글은 이 창에 남는다(폰은 앱을 바꾸면 화면이 다시 열릴 수 있다) */
export function NoteComposer({ project, autoFocus, onSaved }: { project: Project; autoFocus?: boolean; onSaved?: () => void }) {
  const { addNote, removeNote, me } = useApp();
  const [kind, setKind] = useState<NoteKind>("메모");
  const [text, setText] = useState(() => readDraft(project.id));
  const [due, setDue] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const write = (v: string) => { setText(v); keepDraft(project.id, v); };
  const save = () => {
    const v = text.trim();
    if (!v) { toast("내용을 적어 주세요", "info"); return; }
    const id = addNote(project.id, kind, v, due);
    write(""); setDue(null);
    const say = `${kind} 기록을 남겼습니다${due ? ` · ${dateLabel(due)}에 할 일로 뜹니다` : ""}`;
    // 프로젝트 화면에서는 바로 아래 기록 줄에서 지울 수 있다. 되돌리기는 하나뿐이라, 방금 한 단계 이동의 되돌리기를 밀어내지 않는다
    if (onSaved) toastUndo(`${project.client} — ${say}`, () => { removeNote(project.id, id); write(v); }); else toast(say);
    if (!me) setAsking(true); else onSaved?.();
  };
  return (
    <form
      aria-label="기록 남기기"
      className="rounded-xl border border-line bg-surface p-3"
      onSubmit={(e) => { e.preventDefault(); save(); }}
    >
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="기록 종류">
        {NOTE_KINDS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`tap rounded-full border px-3 py-1 text-xs font-semibold ${kind === k ? "border-accent bg-accent/10 text-ink" : "border-line text-ink-2 hover:bg-soft"}`}>
            {k}
          </button>
        ))}
      </div>
      <textarea
        value={text}
        autoFocus={autoFocus}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } }}
        rows={2}
        maxLength={1000}
        className="input mt-2"
        aria-label="기록 내용"
        placeholder={kind === "통화" ? "예: 김주무관 통화 — 시안 2안으로 확정, 금요일까지 수정본 요청" : kind === "현장" ? "예: 3층 복도 벽면 석재 — 앵커 대신 접착 시공 필요" : kind === "회의" ? "예: 착수회의 — 색상은 CI 매뉴얼 기준" : "예: 다음 주 화요일 재연락"}
      />
      <DuePicker text={text} due={due} onChange={setDue} />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        {asking || me ? <span className="min-w-0 text-[0.6875rem] text-muted">{me ? <>기록자 <b className="text-ink-2">{me}</b></> : null}</span> : <span />}
        <button type="submit" className="tap btn btn-primary btn-sm" disabled={!text.trim()}>기록 저장</button>
      </div>
      {asking && !me && (
        <div className="mt-2 rounded-lg bg-canvas p-2.5" data-testid="ask-me">
          <WhoAmI label="앞으로 기록에 남길 이름" />
        </div>
      )}
    </form>
  );
}

/** 다시 볼 날 (v29) — 글에 적힌 날을 먼저 권하고, 눌러야 정해진다. 그날 '오늘 할 일'에 뜬다 */
function DuePicker({ text, due, onChange }: { text: string; due: string | null; onChange: (d: string | null) => void }) {
  const today = localDate();
  const found = useMemo(() => parseWhen(text, today), [text, today]);
  const [open, setOpen] = useState(false);
  const chip = (d: string, label: string, hint = false) => (
    <button key={label} type="button" aria-pressed={due === d} onClick={() => { onChange(due === d ? null : d); setOpen(false); }} className={`tap rounded-full border px-3 py-1 text-xs font-semibold ${due === d ? "border-shell bg-shell text-white" : hint ? "border-accent bg-accent/10 text-ink" : "border-line text-ink-2 hover:bg-soft"}`}>{label}</button>
  );
  if (due) return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="due-picker">
      <span className="rounded-full bg-shell px-3 py-1 text-xs font-semibold text-white">⏰ {dateLabel(due)}에 다시 보기</span>
      <button type="button" onClick={() => onChange(null)} className="tap tap-pad text-xs font-semibold text-muted underline underline-offset-2">날짜 빼기</button>
    </div>
  );
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="due-picker">
      {found && chip(found, `⏰ ${dateLabel(found)}에 다시 보기`, true)}
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} aria-expanded={false} className="tap rounded-full border border-dashed border-line px-3 py-1 text-xs font-semibold text-muted hover:bg-soft">{found ? "다른 날" : "⏰ 다시 볼 날"}</button>
      ) : (
        <>
          {chip(addDays(today, 1), "내일")}
          {chip(addDays(today, 3), "3일 뒤")}
          {chip(addDays(mondayOf(today), 7), "다음 주 월")}
          {chip(addDays(today, 30), "한 달 뒤")}
          <input type="date" min={today} aria-label="다시 볼 날 고르기" onChange={(e) => { if (isDate(e.target.value) && e.target.value >= today) onChange(e.target.value); }} className="input !w-auto !py-1 text-xs" />
        </>
      )}
    </div>
  );
}

const PAGE = 8;

export function ProjectTimeline({ project }: { project: Project }) {
  const { inquiries, role, restoreProject, removeNote, setActionState } = useApp();
  const orders = useOrders();
  const [onlyNotes, setOnlyNotes] = useState(false);
  const [all, setAll] = useState(false);
  const items = useMemo(() => {
    const inq = project.fromInquiry ? inquiries.filter((q) => "pi-" + q.id === project.id) : [];
    const xs: Activity[] = [
      ...projectActivity(project),
      ...orderActivity(orders.filter((o) => o.projectId === project.id)),
      // 첫 '접수'는 '고객 문의로 등록'과 같은 순간이라 한 번만 보인다
      ...inquiryActivity(inq).filter((a) => !a.title.endsWith("· 접수")).map((a) => ({ ...a, title: `문의 응대 — ${a.title.split(" · ").pop()}` })),
    ];
    // 직원 역할에는 금액 변경을 보이지 않는다 (권한 매트릭스와 같은 규칙)
    const allowed = role === "staff" ? xs.filter((a) => !a.money) : xs;
    return newestFirst(allowed);
  }, [project, inquiries, orders, role]);
  const shown = onlyNotes ? items.filter((a) => a.kind === "note") : items;
  const noteCount = project.notes?.length ?? 0;

  return (
    <section aria-label="진행 기록" className="rounded-xl bg-canvas p-4" data-testid="timeline">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-muted">진행 기록 <span className="font-normal tabular-nums">{items.length}건</span></h4>
        {noteCount > 0 && noteCount < items.length && (
          <button type="button" aria-pressed={onlyNotes} onClick={() => setOnlyNotes((v) => !v)} className={`tap rounded-full border px-2.5 py-0.5 text-[0.6875rem] font-semibold ${onlyNotes ? "border-shell bg-shell text-white" : "border-line bg-surface text-ink-2 hover:bg-soft"}`}>
            남긴 기록만 {noteCount}
          </button>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="mt-2 text-xs text-muted">아직 기록이 없습니다. 통화나 현장에서 정해진 것을 위에 한 줄 남겨 두세요.</p>
      ) : (
        <ol className="mt-3 space-y-0">
          {shown.slice(0, all ? undefined : PAGE).map((a, i, arr) => (
            <li key={`${a.at}-${a.kind}-${a.title}-${i}`} className="relative flex gap-3 pb-3 last:pb-0" data-kind={a.kind}>
              <span className="relative flex w-2.5 shrink-0 justify-center" aria-hidden>
                <span className="mt-1.5 h-2.5 w-2.5 rounded-full" style={{ background: TONE[a.kind] }} />
                {i < arr.length - 1 && <span className="absolute left-1/2 top-4 h-[calc(100%-0.25rem)] w-px -translate-x-1/2 bg-line" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
                  <b className="text-ink">{a.kind === "note" ? a.title : a.title}</b>
                  <span className="sr-only">{ACTIVITY_LABELS[a.kind]}</span>
                  <span className="tabular-nums text-muted">{fmtTime(a.at) ?? a.at}{a.by ? ` · ${a.by}` : ""}</span>
                </p>
                {/* 다시 볼 날 — 여기서도 끝낼 수 있다. 오늘 할 일의 '완료'와 같은 기록이다 */}
                {a.kind === "note" && (() => { const n = project.notes?.find((x) => x.at === a.at && x.text === a.detail); if (!n?.due) return null; const late = !n.done && n.due < localDate(); return (
                  <button type="button" aria-pressed={!!n.done} onClick={() => setActionState("do-" + n.id, n.done ? "todo" : "done", undefined, `${project.client} 다시 보기`)} className={`tap mt-1 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.6875rem] font-semibold ${n.done ? "border-line text-muted" : late ? "border-[var(--ic-risk)]/40 text-[var(--ink-risk)]" : "border-accent/50 text-ink"}`} data-testid="note-due">
                    {n.done ? <>✓ {dateLabel(n.due)} 다시 봄</> : <>⏰ {dateLabel(n.due)}에 다시 보기{late ? " · 지남" : ""} <span className="text-muted">— 했으면 누르기</span></>}
                  </button>
                ); })()}
                {a.detail && <p className={`mt-0.5 whitespace-pre-wrap break-words ${a.kind === "note" ? "text-[0.8125rem] leading-relaxed text-ink" : "text-xs text-ink-2"}`}>{a.detail}</p>}
              </div>
              {a.kind === "note" && (
                <button
                  type="button"
                  onClick={() => {
                    const n = project.notes?.find((x) => x.at === a.at && x.text === a.detail);
                    if (!n) return;
                    removeNote(project.id, n.id);
                    toastUndo("기록을 지웠습니다", () => restoreProject(project));
                  }}
                  className="tap -mt-1 h-9 w-9 shrink-0 rounded-lg text-xs text-muted hover:bg-soft hover:text-ink"
                  aria-label={`${a.title} 기록 지우기`}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      {shown.length > PAGE && (
        <button type="button" onClick={() => setAll((v) => !v)} aria-expanded={all} className="tap mt-2 w-full rounded-lg border border-line bg-surface py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">
          {all ? "접기" : `이전 기록 ${shown.length - PAGE}건 더 보기`}
        </button>
      )}
    </section>
  );
}
