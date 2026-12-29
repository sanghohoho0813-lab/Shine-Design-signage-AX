"use client";

import { useEffect, useRef, useState } from "react";
import type { Project, Proof } from "@/lib/data";
import { STAGES } from "@/lib/data";
import { useApp } from "@/lib/store";
import { COMPANY } from "@/lib/company";
import { isDate, localDate } from "@/lib/date";
import { copyText } from "@/lib/file";
import { dateLabel } from "@/lib/note";
import { PROOF_DAYS, PROOF_HOW, byRev, lastProof, nextRev, proofLine, proofMessage, proofState, proofWait, twinRevs, type ProofState } from "@/lib/proof";
import { Overlay } from "@/components/Overlay";
import { toast, toastUndo } from "@/components/Toast";
import { PhotoImg } from "../photo/PhotoImg";
import { usePhotoUpload } from "../photo/usePhotoUpload";

/* ---------------------------------------------------------------------------
   시안과 승인 (v32) — 프로젝트 상세의 한 줄과, 눌러서 여는 차수별 기록.
   보냄 → (수정 요청 → 다음 차수) → 승인. 지금 누구 차례인지가 맨 위에 온다.
--------------------------------------------------------------------------- */
const COLOR: Record<ProofState, [string, string]> = { 승인: ["var(--ink-evidence)", "var(--ic-evidence)"], "수정 요청": ["var(--ink-sales)", "var(--ic-sales)"], "답 기다림": ["var(--ink-overview)", "var(--ic-overview)"] };
const Chip = ({ s }: { s: ProofState }) => <span className="whitespace-nowrap rounded-md px-1.5 py-0.5 text-[0.625rem] font-bold" style={{ color: COLOR[s][0], background: `color-mix(in srgb, ${COLOR[s][1]} 12%, transparent)` }}>{s}</span>;

export function ProofCard({ project: p, start, onStarted }: { project: Project; start?: boolean; onStarted?: () => void }) {
  // 처음부터 열린 채로 그리면 이 창이 프로젝트 창보다 먼저 붙어 그 밑에 깔린다 — 프로젝트 창이 뜬 다음에 연다
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!start) return; setOpen(true); onStarted?.(); }, [start]); // eslint-disable-line react-hooks/exhaustive-deps
  const x = lastProof(p), today = localDate();
  // 시안 이야기가 나올 때부터. 제작이 시작됐는데 기록이 없으면 이제 와서 묻지 않는다
  if (!x && (STAGES.indexOf(p.stage) < STAGES.indexOf("현장·요구사항") || STAGES.indexOf(p.stage) > STAGES.indexOf("승인"))) return null;
  const w = proofWait(p, today);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="tap flex w-full items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 text-left text-sm hover:bg-soft" data-testid="proof-card">
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2 text-ink-2">시안 {x && <Chip s={proofState(x)} />}</span>
          <span className={`block truncate text-xs tabular-nums ${w && w.days >= PROOF_DAYS ? "font-semibold text-[var(--ink-sales)]" : "text-muted"}`}>{proofLine(p, today)}</span>
        </span>
        <span className="shrink-0 text-xs font-bold text-accent">{x ? "보기 →" : "보냄 기록 →"}</span>
      </button>
      {open && <ProofSheet project={p} onClose={() => setOpen(false)} />}
    </>
  );
}

function ProofSheet({ project: p, onClose }: { project: Project; onClose: () => void }) {
  const { answerProof, removeProof, restoreProject, moveStage } = useApp();
  const today = localDate();
  const list = byRev(p), last = list[0], w = proofWait(p, today);
  const [form, setForm] = useState<null | "send" | "ok" | "fix">(last ? null : "send");
  /* 두 기기에서 따로 적어 같은 차수가 둘일 때 — 위에 보이지 않는 줄의 답도 적을 수 있어야 한다 */
  const [target, setTarget] = useState<string | null>(null);
  const about = target ? list.find((x) => x.id === target) : last;
  const shut = () => { setForm(null); setTarget(null); };
  const undo = (msg: string, prev: Project | null) => { if (prev) toastUndo(msg, () => restoreProject(prev)); };
  const say = async (again: boolean) => { const ok = await copyText(proofMessage(p, last, COMPANY, again)); toast(ok ? "문구를 복사했습니다 — 카톡이나 메일에 붙여넣으세요" : "복사할 수 없습니다", ok ? "ok" : "info"); };
  const tel = p.contact?.phone?.replace(/[^\d+]/g, "");
  const early = last?.answer?.ok && STAGES.indexOf(p.stage) < STAGES.indexOf("승인");
  return (
    <Overlay onClose={onClose} align="right" labelledBy="proof-title">
      <div className="anim-drawer-r flex h-dvh w-[min(94vw,460px)] flex-col overflow-y-auto bg-surface shadow-2xl" data-testid="proof-sheet">
        <div className="sheet-head flex items-start justify-between gap-2 border-b border-line px-5 py-3">
          <div className="min-w-0"><h3 id="proof-title" className="font-black text-ink">시안 · 승인</h3><p className="break-words text-xs text-ink-2">{p.client} · {p.name}</p></div>
          <button type="button" onClick={onClose} className="tap h-10 w-10 shrink-0 rounded-lg text-muted hover:bg-soft" aria-label="닫기">✕</button>
        </div>
        <div className="flex-1 space-y-3 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          {last && !form && (
            <div className="rounded-xl bg-canvas p-3.5" data-testid="proof-now">
              <p className="text-sm font-bold text-ink">{last.answer?.ok ? `${last.rev}차 시안으로 승인됐습니다` : last.answer ? `${last.rev}차에 수정 요청을 받았습니다` : `${last.rev}차 시안의 답을 기다리는 중입니다`}</p>
              <p className="mt-0.5 text-xs text-muted">{last.answer ? `${dateLabel(last.answer.on)}${last.answer.who ? ` · ${last.answer.who}` : ""}` : `${dateLabel(last.on)} ${last.how}`}{w ? ` · ${w.days ? `${w.days}일째` : "오늘"}` : ""}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {!last.answer && <><button type="button" onClick={() => setForm("ok")} className="tap btn btn-primary btn-sm">승인 받음</button><button type="button" onClick={() => setForm("fix")} className="tap btn btn-ghost btn-sm">수정 요청 받음</button></>}
                {last.answer && !last.answer.ok && <button type="button" onClick={() => setForm("send")} className="tap btn btn-primary btn-sm">{nextRev(p)}차 보냄 기록</button>}
                {!last.answer && <button type="button" onClick={() => say((w?.days ?? 0) > 0)} className="tap btn btn-ghost btn-sm">문구 복사</button>}
                {!last.answer && tel && <a href={`tel:${tel}`} className="tap btn btn-ghost btn-sm">전화</a>}
                {early && <button type="button" onClick={() => undo(`${p.client} → '승인' 단계로 이동`, moveStage(p.id, "승인"))} className="tap btn btn-primary btn-sm">단계를 &lsquo;승인&rsquo;으로</button>}
                {last.answer?.ok && <button type="button" onClick={() => setForm("send")} className="tap btn btn-ghost btn-sm">{nextRev(p)}차를 다시 보냈다면</button>}
              </div>
            </div>
          )}
          {(form === "send" || !last) && <SendForm project={p} onDone={() => setForm(null)} first={!last} onCancel={last ? () => setForm(null) : onClose} />}
          {about && (form === "ok" || form === "fix") && (
            <AnswerForm key={form + about.id} ok={form === "ok"} proof={about} who={p.contact?.name ?? ""} onCancel={() => { setForm(null); setTarget(null); }} onSave={(a) => { undo(a.ok ? `${about.rev}차 시안 승인을 적었습니다` : `${about.rev}차 수정 요청을 적었습니다`, answerProof(p.id, about.id, a)); setForm(null); setTarget(null); }} />
          )}
          {twinRevs(p).length > 0 && <p className="rounded-xl bg-[var(--ic-sales)]/8 px-3.5 py-2.5 text-xs leading-relaxed text-ink-2" data-testid="proof-twin">{twinRevs(p).join("·")}차가 두 줄입니다. 두 기기에서 따로 적은 것입니다. 같은 시안이면 ⋯에서 한 줄을 지우세요.</p>}
          {list.length > 0 && (
            <ol className="space-y-2" aria-label="차수별 시안">
              {list.map((x) => <Item key={x.id} p={p} x={x} onAnswer={!x.answer && x.id !== last.id ? (ok) => { setTarget(x.id); setForm(ok ? "ok" : "fix"); } : undefined} onReset={() => undo(`${x.rev}차의 답을 지웠습니다`, answerProof(p.id, x.id, null))} onRemove={() => { shut(); undo(`${x.rev}차 시안 기록을 지웠습니다`, removeProof(p.id, x.id)); }} />)}
            </ol>
          )}
          <p className="text-[0.6875rem] leading-relaxed text-muted">여기 적는 것은 받은 답의 기록입니다. 고객이 이 앱에서 직접 승인하는 것이 아니므로, 카톡이나 메일의 답장은 지우지 말고 두세요. 승인한 차수는 발주서에 함께 적힙니다.</p>
        </div>
      </div>
    </Overlay>
  );
}

function Item({ p, x, onAnswer, onReset, onRemove }: { p: Project; x: Proof; onAnswer?: (ok: boolean) => void; onReset: () => void; onRemove: () => void }) {
  const [more, setMore] = useState(false);
  const pics = (x.photos ?? []).map((id) => p.photos?.find((ph) => ph.id === id)).filter((ph): ph is NonNullable<typeof ph> => !!ph);
  return (
    <li className="rounded-xl border border-line p-3.5" data-rev={x.rev}>
      <div className="flex items-start justify-between gap-2">
        <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm font-bold text-ink">{x.rev}차 <Chip s={proofState(x)} /></p>
        <button type="button" onClick={() => setMore(!more)} aria-expanded={more} aria-label={`${x.rev}차 더 보기`} className="tap -mr-1.5 -mt-1.5 h-9 w-9 shrink-0 rounded-lg text-sm font-black text-muted hover:bg-soft">⋯</button>
      </div>
      <p className="text-xs text-muted">{dateLabel(x.on)} {x.how}{x.by ? ` · ${x.by}` : ""}</p>
      {x.note && <p className="mt-1.5 whitespace-pre-wrap break-words text-[0.8125rem] leading-relaxed text-ink-2">{x.note}</p>}
      {pics.length > 0 && <ul className="mt-2 grid grid-cols-4 gap-1.5">{pics.map((ph) => <li key={ph.id} className="aspect-square overflow-hidden rounded-lg border border-line"><PhotoImg photo={ph} size="thumb" className="h-full w-full object-cover" alt={`${x.rev}차 시안`} /></li>)}</ul>}
      {x.answer && <p className="mt-2 rounded-lg bg-canvas px-3 py-2 text-xs leading-relaxed text-ink-2"><b className="text-ink">{x.answer.ok ? "승인" : "수정 요청"}</b> · {dateLabel(x.answer.on)}{x.answer.who ? ` · ${x.answer.who}` : ""}{x.answer.note && <span className="mt-0.5 block whitespace-pre-wrap break-words">{x.answer.note}</span>}</p>}
      {more && <div className="mt-2 flex flex-wrap gap-1.5">{onAnswer && <><button type="button" onClick={() => { setMore(false); onAnswer(true); }} className="tap btn btn-ghost btn-sm">승인 받음</button><button type="button" onClick={() => { setMore(false); onAnswer(false); }} className="tap btn btn-ghost btn-sm">수정 요청 받음</button></>}{x.answer && <button type="button" onClick={() => { setMore(false); onReset(); }} className="tap btn btn-ghost btn-sm">답 지우기</button>}<button type="button" onClick={onRemove} className="tap btn btn-ghost btn-sm text-[var(--ink-risk)]">이 차수 지우기</button></div>}
    </li>
  );
}

function SendForm({ project: p, first, onDone, onCancel }: { project: Project; first: boolean; onDone: () => void; onCancel: () => void }) {
  const { addProof, restoreProject } = useApp();
  const { busy, upload } = usePhotoUpload();
  const today = localDate(), rev = nextRev(p);
  const [on, setOn] = useState(today);
  const [how, setHow] = useState<string>(PROOF_HOW[0]);
  const [note, setNote] = useState("");
  const [pics, setPics] = useState<string[]>([]);
  const file = useRef<HTMLInputElement>(null);
  const live = pics.filter((id) => p.photos?.some((x) => x.id === id));
  const save = () => {
    if (!isDate(on) || on > today) { toast("보낸 날을 확인해 주세요", "info"); return; }
    const prev = addProof(p.id, { on, how, note, photos: live });
    if (prev) toastUndo(`${rev}차 시안을 보냈다고 적었습니다`, () => restoreProject(prev));
    onDone();
  };
  return (
    <form className="space-y-2.5 rounded-xl border border-accent/40 bg-canvas p-3.5" aria-label="시안 보냄 기록" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <p className="text-sm font-bold text-ink">{rev}차 시안을 보냈습니다</p>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="보낸 방법">{PROOF_HOW.map((h) => <button key={h} type="button" role="radio" aria-checked={how === h} onClick={() => setHow(h)} className={`tap rounded-full border px-3 py-1.5 text-xs font-semibold ${how === h ? "border-shell bg-shell text-white" : "border-line bg-surface text-ink-2 hover:bg-soft"}`}>{h}</button>)}</div>
      <label className="block text-xs font-semibold text-ink-2">보낸 날<input type="date" max={today} value={on} onChange={(e) => setOn(e.target.value)} className="input mt-1 font-normal" aria-label="시안 보낸 날" /></label>
      <label className="block text-xs font-semibold text-ink-2">{first ? "내용" : "이번에 바뀐 점"} <span className="font-normal text-muted">(선택)</span><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} className="input mt-1 font-normal" aria-label="시안 내용" placeholder={first ? "예: 층별안내 3안 · 재질 갈바" : "예: 바탕색을 네이비로, 화살표를 키움"} /></label>
      <input ref={file} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="시안 그림 고르기" onChange={(e) => { void upload(p, "시안", e.target.files).then((ids) => setPics((x) => [...x, ...ids])).finally(() => { if (file.current) file.current.value = ""; }); }} />
      {live.length > 0 && <ul className="grid grid-cols-4 gap-1.5">{live.map((id) => <li key={id} className="aspect-square overflow-hidden rounded-lg border border-line"><PhotoImg photo={p.photos!.find((x) => x.id === id)!} size="thumb" className="h-full w-full object-cover" alt="올린 시안" /></li>)}</ul>}
      <button type="button" disabled={!!busy} onClick={() => file.current?.click()} className="tap btn btn-ghost btn-sm w-full disabled:opacity-60">{busy ? `올리는 중 ${busy.done}/${busy.all}` : live.length ? "그림 더 올리기" : "🖼 시안 그림 올리기 (캡처·사진)"}</button>
      <div className="flex justify-end gap-2"><button type="button" onClick={onCancel} className="tap btn btn-ghost btn-sm">취소</button><button type="submit" disabled={!!busy} className="tap btn btn-primary btn-sm disabled:opacity-60">보냄 기록</button></div>
    </form>
  );
}

function AnswerForm({ ok, proof, who: name, onSave, onCancel }: { ok: boolean; proof: Proof; who: string; onSave: (a: { ok: boolean; on: string; who?: string; note?: string }) => void; onCancel: () => void }) {
  const today = localDate();
  const [on, setOn] = useState(today);
  const [who, setWho] = useState(name);
  const [note, setNote] = useState("");
  return (
    <form className="space-y-2.5 rounded-xl border border-accent/40 bg-canvas p-3.5" aria-label={ok ? "승인 기록" : "수정 요청 기록"} onSubmit={(e) => { e.preventDefault(); if (!isDate(on) || on < proof.on || on > today) { toast(on < proof.on ? "보낸 날보다 앞선 날짜입니다" : "날짜를 확인해 주세요", "info"); return; } onSave({ ok, on, who, note }); }}>
      <p className="text-sm font-bold text-ink">{proof.rev}차 시안 — {ok ? "승인을 받았습니다" : "고쳐 달라고 합니다"}</p>
      <div className="grid grid-cols-[1.15fr_1fr] gap-2">
        <label className="text-xs font-semibold text-ink-2">답 받은 날<input type="date" min={proof.on} max={today} value={on} onChange={(e) => setOn(e.target.value)} className="input mt-1 !px-2.5 font-normal" aria-label="답 받은 날" /></label>
        <label className="text-xs font-semibold text-ink-2">누가<input value={who} onChange={(e) => setWho(e.target.value)} className="input mt-1 font-normal" aria-label="답한 사람" placeholder="예: 김주무관" maxLength={30} autoComplete="off" /></label>
      </div>
      <label className="block text-xs font-semibold text-ink-2">{ok ? "조건이나 덧붙인 말" : "무엇을 고치나요"} <span className="font-normal text-muted">{ok ? "(선택)" : ""}</span><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={ok ? 2 : 3} maxLength={500} autoFocus={!ok} className="input mt-1 font-normal" aria-label="답 내용" placeholder={ok ? "예: 2층 문구만 '민원실'로 바꾸는 조건" : "예: 글자를 더 크게, 한글·영문 같이"} /></label>
      <div className="flex justify-end gap-2"><button type="button" onClick={onCancel} className="tap btn btn-ghost btn-sm">취소</button><button type="submit" className="tap btn btn-primary btn-sm">{ok ? "승인 기록" : "수정 요청 기록"}</button></div>
    </form>
  );
}
