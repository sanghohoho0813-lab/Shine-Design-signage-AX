"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ARCHIVE_REASONS, STAGES, fmtKRWshort, costTotal, marginOf, isSeedProjectId, type Project, type Stage } from "@/lib/data";
import { useApp, fmtTime, type Inquiry } from "@/lib/store";
import { dday, isDate, localDate, shortDate } from "@/lib/date";
import { currentQuote, quoteTotals, sheetHref, waitingReply } from "@/lib/quote";
import { pushRecent } from "@/lib/recent";
import { Overlay } from "@/components/Overlay";
import { toast, toastUndo } from "@/components/Toast";
import { ProjectForm } from "./ProjectForm";
import { NoteComposer, ProjectTimeline } from "./Timeline";
import { PhotoPanel } from "./photo/PhotoPanel";
import { STAGE_COLORS, STAGE_INK } from "./stage";
import { Icons } from "./icons";
import { StatusChip } from "./quote/StatusChip";
import { StateChip } from "./bill/BillPanel";
import { ProofCard } from "./proof/ProofCard";
import { billState, contractTotal, receivedOf } from "@/lib/bill";
import { moneyHref } from "@/lib/todo";

/* ---------------------------------------------------------------------------
   프로젝트 상세 (v20에서 파이프라인 화면 밖으로 분리) — 폰에서는 바텀시트.
   위에서부터: 지금 바로 할 일(전화·기록·납기·원가) → 상태 → 진행 기록 → 원본 정보 → 보관
--------------------------------------------------------------------------- */



export function ProjectDrawer({ project, view, onViewed, onClose }: { project: Project; /** 'proof'면 시안 기록을 펴고 연다 */ view?: string | null; /** view를 한 번 쓰고 나면 부른다 — 수정하고 돌아올 때마다 다시 열리지 않게 */ onViewed?: () => void; onClose: () => void }) {
  const { inquiries, markInquiry, team, role, updateProject, moveStage, advanceProject, restoreProject, archiveProject, changeDeadline } = useApp();
  const [editing, setEditing] = useState(false);
  const [panel, setPanel] = useState<null | "deadline" | "stage" | "archive">(null);
  const noteRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setEditing(false); setPanel(null); pushRecent(project.id); }, [project.id]);

  const p = project;
  const canSeeMoney = role !== "staff";
  const inquiry: Inquiry | undefined = p.fromInquiry ? inquiries.find((q) => "pi-" + q.id === p.id) : undefined;
  const contact = { name: p.contact?.name ?? inquiry?.name, phone: p.contact?.phone ?? inquiry?.phone, email: p.contact?.email };
  const idx = STAGES.indexOf(p.stage);
  const done = p.stage === "완료";
  const d = dday(p.deadline);
  const m = marginOf(p);

  const say = (to: Stage) => (to === "완료" ? `${p.client} 완료 — 증빙·포트폴리오 자산으로 전환됨` : `${p.client} → '${to}' 단계로 이동`);
  const next = () => {
    const prev = advanceProject(p.id);
    if (prev) toastUndo(say(STAGES[idx + 1]), () => restoreProject(prev));
  };
  const jump = (to: Stage, reason?: string) => {
    const prev = moveStage(p.id, to, reason);
    setPanel(null);
    if (prev) toastUndo(say(to), () => restoreProject(prev));
  };

  return (
    <Overlay onClose={onClose} align="right" labelledBy="proj-title">
      <div className="anim-drawer-r flex h-dvh w-[min(94vw,460px)] flex-col overflow-y-auto bg-surface shadow-2xl">
        <div className="sheet-head flex items-start justify-between border-b border-line p-5">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[0.6875rem] font-bold" style={{ color: STAGE_INK[p.stage] }}>
              <span className="h-2 w-2 rounded-full" style={{ background: STAGE_COLORS[p.stage] }} aria-hidden />
              {p.stage}
            </p>
            <h3 id="proj-title" className="mt-1 break-words text-lg font-black text-ink">{p.client}</h3>
            <p className="break-words text-sm text-ink-2">{p.name}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {!editing && (
              <button onClick={() => setEditing(true)} className="tap rounded-lg px-2.5 py-2 text-xs font-semibold text-ink-2 hover:bg-soft" aria-label="프로젝트 정보 수정">✎ 수정</button>
            )}
            <button onClick={onClose} className="tap rounded-lg p-2 text-muted hover:bg-soft" aria-label="닫기">✕</button>
          </div>
        </div>

        {editing ? (
          <div className="flex-1 p-5">
            <ProjectForm project={p} onDone={() => setEditing(false)} />
          </div>
        ) : (
          <>
            <div className="flex-1 space-y-4 p-5">
              {/* 바로 할 일 — 현장에서 엄지로 */}
              <div className="quick-row grid grid-cols-5 gap-1.5 sm:gap-2" role="group" aria-label="바로 하기">
                <Quick icon={Icons.phone} label="전화" href={contact.phone ? `tel:${contact.phone.replace(/[^\d+]/g, "")}` : undefined} onClick={contact.phone ? undefined : () => { setEditing(true); toast("발주처 연락처를 먼저 넣어 주세요", "info"); }} dim={!contact.phone} title={contact.phone ? `${contact.name ?? ""} ${contact.phone}` : "연락처 없음 — 눌러서 추가"} />
                <Quick icon={Icons.note} label="기록" onClick={() => { noteRef.current?.scrollIntoView({ block: "center" }); noteRef.current?.querySelector("textarea")?.focus(); }} />
                <Quick icon={Icons.camera} label="사진" onClick={() => { photoRef.current?.scrollIntoView({ block: "center" }); photoRef.current?.querySelector<HTMLElement>('[data-testid="photo-add"]')?.click(); }} />
                <Quick icon={Icons.calendar} label="납기" onClick={() => setPanel(panel === "deadline" ? null : "deadline")} active={panel === "deadline"} dim={done} />
                <Quick icon={Icons.move} label="단계" onClick={() => setPanel(panel === "stage" ? null : "stage")} active={panel === "stage"} />
              </div>
              {(contact.name || contact.phone || contact.email) && (
                <p className="-mt-1 text-xs text-muted" data-testid="contact-line">
                  발주처 담당 <b className="text-ink-2">{contact.name ?? "이름 없음"}</b>
                  {contact.phone && <span className="tabular-nums"> · {contact.phone}</span>}
                  {contact.email && <> · <a href={`mailto:${contact.email}`} className="tap-pad underline underline-offset-2">{contact.email}</a></>}
                </p>
              )}

              {panel === "stage" && <StagePanel project={p} onMove={jump} onCancel={() => setPanel(null)} />}

              {/* 담당자 빠른 배정 — 문의·CSV로 들어온 '미배정' 건을 한 번에 */}
              {(p.owner === "미배정" || !team.includes(p.owner)) && !done && (
                <div className="rounded-xl border border-[var(--ic-sales)]/35 bg-[var(--ic-sales)]/8 p-3.5" data-testid="assign-owner">
                  <p className="text-xs font-bold text-[var(--ink-sales)]">{p.owner === "미배정" ? "담당자가 없습니다" : `'${p.owner}' — 팀 목록에 없는 이름입니다`} · 배정하세요</p>
                  <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="담당자 빠른 배정">
                    {team.map((n) => (
                      <button key={n} onClick={() => { updateProject(p.id, { owner: n }); toastUndo(`담당자: ${n}`, () => restoreProject(p)); }} className="tap rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-soft">
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-1" role="img" aria-label={`진행 단계 ${idx + 1}/${STAGES.length}: ${p.stage}`}>
                {STAGES.map((s, i) => (
                  <div key={s} className={`h-1.5 flex-1 rounded-full ${i <= idx ? "bg-accent" : "bg-soft"}`} />
                ))}
              </div>

              <dl className="grid grid-cols-2 gap-3 text-sm">
                <Info k="분야" v={p.category} />
                <Info k="담당" v={p.owner} />
                <Info k="납기" v={<><span className="whitespace-nowrap">{p.deadline}</span>{d && !done && <span className={`ml-1.5 whitespace-nowrap text-xs font-bold ${d.urgent ? "text-[var(--ink-risk)]" : "text-muted"}`}>{d.label}</span>}</>} />
                <Info k="리스크" v={p.risk} color={p.risk === "높음" ? "var(--ink-risk)" : p.risk === "보통" ? "var(--ink-sales)" : "var(--ink-evidence)"} />
                {canSeeMoney && <Info k="견적금액" v={p.budget ? p.budget.toLocaleString() + "원" : "견적 전"} />}
                {canSeeMoney && <Info k="예상 원가" v={p.costs ? costTotal(p.costs).toLocaleString() + "원" : "-"} />}
              </dl>
              <ProofCard key={p.id} project={p} start={view === "proof"} onStarted={onViewed} />
              {canSeeMoney && <QuoteCard project={p} />}
              {canSeeMoney && <BillCard project={p} />}
              {canSeeMoney && (m !== null || !p.costs) && (
                <Link href="/ax/quotes" className="tap flex items-center justify-between gap-3 rounded-xl bg-canvas px-4 py-3 text-sm hover:bg-soft">
                  <span className="text-ink-2">예상 Margin <b className="ml-1 tabular-nums text-ink">{m !== null ? `${m.toFixed(1)}%` : "원가 입력 전"}</b></span>
                  <span className="shrink-0 text-xs font-semibold text-muted">견적·원가 →</span>
                </Link>
              )}

              {p.riskNote && !done && (
                <div className="rounded-xl border border-[var(--ic-risk)]/25 bg-[var(--ic-risk)]/6 p-4">
                  <p className="text-xs font-bold text-[var(--ink-risk)]">리스크 메모</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-2">{p.riskNote}</p>
                </div>
              )}

              {(panel === "deadline" || !!p.deadlineLog?.length || !done) && (
                <DeadlineCard project={p} open={panel === "deadline"} onOpen={() => setPanel("deadline")} onClose={() => setPanel(null)} onSave={(to, reason) => { changeDeadline(p.id, to, reason); setPanel(null); toastUndo(`납기 ${to}로 변경 — 사유가 이력에 남습니다`, () => restoreProject(p)); }} />
              )}

              <div ref={photoRef}><PhotoPanel project={p} /></div>
              <div ref={noteRef}><NoteComposer key={p.id} project={p} /></div>
              <ProjectTimeline project={p} />

              {/* Customer Bridge — 문의 원본 정보 + 응대 상태 */}
              {inquiry && (
                <div className="rounded-xl border border-[var(--ic-overview)]/25 bg-[var(--ic-overview)]/6 p-4">
                  <p className="text-xs font-bold text-[var(--ink-overview)]">Customer Bridge — 고객 문의 원본</p>
                  <dl className="mt-2 space-y-1.5 text-[0.8125rem] text-ink-2">
                    <Line k="담당자" v={<b className="text-ink">{inquiry.name} {inquiry.org && `(${inquiry.org})`}</b>} />
                    <Line k="연락처" v={<a href={`tel:${inquiry.phone.replace(/[^\d+]/g, "")}`} className="tap-pad tabular-nums underline underline-offset-2">{inquiry.phone}</a>} />
                    <Line k="진행 단계" v={inquiry.status} />
                    {inquiry.budget && <Line k="예산 범위" v={inquiry.budget} />}
                    {inquiry.location && <Line k="위치" v={inquiry.location} />}
                    {inquiry.schedule && <Line k="희망 일정" v={inquiry.schedule} />}
                  </dl>
                  <div className="mt-3 flex gap-1.5">
                    {(["접수", "검토중", "상담예약"] as const).map((st) => (
                      <button
                        key={st}
                        onClick={() => { markInquiry(inquiry.id, st); toast(`문의 상태 → '${st}'`); }}
                        aria-pressed={inquiry.axStatus === st}
                        className={`tap flex-1 rounded-lg py-1.5 text-xs font-semibold ${inquiry.axStatus === st ? "bg-shell text-white" : "border border-line bg-surface text-ink-2 hover:bg-soft"}`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {p.fromInquiry && !inquiry && (
                <div className="rounded-xl border border-[var(--ic-overview)]/25 bg-[var(--ic-overview)]/6 p-4 text-sm text-ink-2">
                  <p className="text-xs font-bold text-[var(--ink-overview)]">Customer Bridge</p>
                  <p className="mt-1">고객 사이트 프로젝트 문의에서 자동 생성된 건입니다.</p>
                </div>
              )}

              {/* 보관 — 삭제 대신. 목록·KPI에서 빠지고 보관함에서 되돌릴 수 있다 */}
              {panel === "archive" ? (
                <ArchivePanel onCancel={() => setPanel(null)} onArchive={(reason) => {
                  archiveProject(p.id, reason);
                  onClose();
                  toastUndo(`${p.client} 보관함으로 옮김 (${reason})`, () => restoreProject(p));
                }} />
              ) : (
                <button type="button" onClick={() => setPanel("archive")} className="tap w-full rounded-xl border border-dashed border-line py-2.5 text-xs font-semibold text-muted hover:bg-soft hover:text-ink">
                  🗄 이 프로젝트를 목록에서 치우기 (보관){isSeedProjectId(p.id) ? " · 시연 데이터" : ""}
                </button>
              )}
            </div>

            <div className="sticky bottom-0 border-t border-line bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
              {!done ? (
                <button onClick={next} className="tap hover-lift w-full rounded-lg bg-shell py-3 text-sm font-bold text-white hover:bg-shell-2">
                  다음 단계로 이동 → {STAGES[idx + 1]}
                </button>
              ) : (
                <Link href="/ax/evidence#closeout" className="tap block rounded-lg bg-[var(--ic-evidence)]/10 py-3 text-center text-sm font-semibold text-[var(--ink-evidence)]">
                  ✓ 완료 — 증빙 챙기러 가기 →
                </Link>
              )}
            </div>
          </>
        )}
      </div>
    </Overlay>
  );
}

/** 견적서 — 지금 어디까지 왔는지 한 줄과 다음 한 걸음 */
function QuoteCard({ project: p }: { project: Project }) {
  const today = localDate();
  const q = currentQuote(p);
  if (!q && ["제작", "설치", "완료"].includes(p.stage)) return null;
  const w = waitingReply(p, today);
  return (
    <Link href={sheetHref(p.id, q?.id)} className="tap flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 text-sm hover:bg-soft" data-testid="quote-card">
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 text-ink-2">견적서 {q && <StatusChip q={q} today={today} />}</span>
        <span className="block truncate text-xs tabular-nums text-muted">
          {!q ? "아직 쓰지 않았습니다" : q.sent ? `${shortDate(q.sent.on)} ${q.sent.how}${w ? ` · ${w.days}일째` : ""} · ${quoteTotals(q).total.toLocaleString("ko-KR")}원` : `${quoteTotals(q).total.toLocaleString("ko-KR")}원 · 아직 보내지 않음`}
        </span>
      </span>
      <span className="shrink-0 text-xs font-bold text-accent">{!q ? "쓰기 →" : q.sent ? "보기 →" : "이어 쓰기 →"}</span>
    </Link>
  );
}

/** 받을 돈 — 승인부터 보인다. 다 받았으면 한 줄로 끝 (v30) */
function BillCard({ project: p }: { project: Project }) {
  const today = localDate();
  const bills = p.bills ?? [], total = contractTotal(p);
  if (!bills.length && (STAGES.indexOf(p.stage) < STAGES.indexOf("승인") || !total)) return null;
  const left = bills.filter((b) => !b.paid).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const next = left[0], late = left.filter((b) => billState(b, today) === "지남").length;
  return (
    <Link href={moneyHref(p.id)} className="tap flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3 text-sm hover:bg-soft" data-testid="bill-card">
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 text-ink-2">받을 돈 {late > 0 && <StateChip s="지남" />}</span>
        <span className="block truncate text-xs tabular-nums text-muted">
          {!bills.length ? `${total!.amount.toLocaleString("ko-KR")}원 · 아직 나누지 않음` : !left.length ? `모두 받았습니다 · ${bills.reduce((n, b) => n + receivedOf(b), 0).toLocaleString("ko-KR")}원` : `${next.name} ${next.amount.toLocaleString("ko-KR")}원 · ${next.due ? `${shortDate(next.due)}까지` : "받을 날 미정"}${left.length > 1 ? ` · 외 ${left.length - 1}건` : ""}`}
        </span>
      </span>
      <span className="shrink-0 text-xs font-bold text-accent">{!bills.length ? "나누기 →" : "보기 →"}</span>
    </Link>
  );
}

function Quick({ icon, label, href, onClick, active, dim, title }: { icon: React.ReactNode; label: string; href?: string; onClick?: () => void; active?: boolean; dim?: boolean; title?: string }) {
  const cls = `tap flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl border text-[0.6875rem] font-semibold ${active ? "border-accent bg-accent/10 text-ink" : "border-line bg-surface text-ink-2 hover:bg-soft"} ${dim ? "opacity-60" : ""}`;
  const inner = <><span className="[&>svg]:h-5 [&>svg]:w-5" aria-hidden>{icon}</span>{label}</>;
  return href ? (
    <a href={href} className={cls} title={title} aria-label={`${label} ${title ?? ""}`.trim()}>{inner}</a>
  ) : (
    <button type="button" onClick={onClick} aria-pressed={active} className={cls} title={title}>{inner}</button>
  );
}

function StagePanel({ project, onMove, onCancel }: { project: Project; onMove: (to: Stage, reason?: string) => void; onCancel: () => void }) {
  const [back, setBack] = useState<Stage | null>(null);
  const [reason, setReason] = useState("");
  const idx = STAGES.indexOf(project.stage);
  return (
    <div className="rounded-xl border border-accent/40 bg-canvas p-3.5" data-testid="stage-panel">
      <p className="text-xs font-bold text-ink">어느 단계로 옮길까요?</p>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="단계 선택">
        {STAGES.map((s, i) => (
          <button
            key={s}
            type="button"
            disabled={i === idx}
            aria-current={i === idx ? "step" : undefined}
            onClick={() => (i < idx ? setBack(s) : onMove(s))}
            className={`tap rounded-full border px-3 py-1.5 text-xs font-semibold ${i === idx ? "border-shell bg-shell text-white" : back === s ? "border-[var(--ic-risk)] bg-[var(--ic-risk)]/8 text-ink" : "border-line bg-surface text-ink-2 hover:bg-soft"}`}
          >
            {i < idx ? "↩ " : ""}{s}
          </button>
        ))}
      </div>
      {back && (
        <form className="mt-3 space-y-2" aria-label="단계 되돌리기" onSubmit={(e) => { e.preventDefault(); if (!reason.trim()) { toast("되돌리는 사유를 적어 주세요", "info"); return; } onMove(back, reason.trim()); }}>
          <label className="block text-xs text-ink-2">
            &lsquo;{back}&rsquo; 단계로 되돌리는 이유 <span className="text-muted">— 이력에 남습니다</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} className="input mt-1" aria-label="되돌리는 사유" placeholder="예: 발주처 시안 재요청" autoFocus />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onCancel} className="tap btn btn-ghost btn-sm">취소</button>
            <button type="submit" className="tap btn btn-primary btn-sm">되돌리기</button>
          </div>
        </form>
      )}
    </div>
  );
}

function DeadlineCard({ project, open, onOpen, onClose, onSave }: { project: Project; open: boolean; onOpen: () => void; onClose: () => void; onSave: (to: string, reason: string) => void }) {
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  useEffect(() => { if (open) { setTo(isDate(project.deadline) ? project.deadline : ""); setReason(""); } }, [open, project.deadline]);
  const first = !isDate(project.deadline);
  return (
    <div className="rounded-xl bg-canvas p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-muted">납기 <span className="font-normal">— 변경 시 사유 기록</span></p>
        {!open && project.stage !== "완료" && (
          <button onClick={onOpen} className="tap btn btn-ghost btn-sm" aria-label="납기 변경">✎ {first ? "납기 정하기" : "납기 변경"}</button>
        )}
      </div>
      {open && (
        <form
          aria-label="납기 변경 폼"
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            // 처음 정하는 납기에는 사유를 묻지 않는다 — 밀린 게 아니라 정해진 것이다
            const why = reason.trim() || (first ? "최초 납기 확정" : "");
            if (!isDate(to) || !why) { toast("새 납기와 사유를 입력하세요", "info"); return; }
            if (to === project.deadline) { toast("지금 납기와 같은 날짜입니다", "info"); return; }
            onSave(to, why);
          }}
        >
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="input" aria-label="새 납기" />
          <input value={reason} onChange={(e) => setReason(e.target.value)} className="input" aria-label="변경 사유" placeholder={first ? "사유 (처음 정할 때는 비워도 됩니다)" : "사유 — 예: 발주처 CI 승인 지연"} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="tap btn btn-ghost btn-sm">취소</button>
            <button type="submit" className="tap btn btn-primary btn-sm">저장</button>
          </div>
        </form>
      )}
      {project.deadlineLog && project.deadlineLog.length > 0 && (
        <ol className="mt-2 space-y-1" aria-label="납기 변경 이력">
          {project.deadlineLog.map((l, i) => (
            <li key={i} className="text-xs text-ink-2">
              <span className="tabular-nums text-muted">{l.from}</span> → <b className="tabular-nums text-ink">{l.to}</b> · {l.reason} <span className="text-muted">({fmtTime(l.at)}{l.by ? ` · ${l.by}` : ""})</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function ArchivePanel({ onArchive, onCancel }: { onArchive: (reason: string) => void; onCancel: () => void }) {
  const [other, setOther] = useState("");
  return (
    <div className="rounded-xl border border-line bg-canvas p-3.5" data-testid="archive-panel">
      <p className="text-xs font-bold text-ink">왜 치우나요?</p>
      <p className="mt-0.5 text-[0.6875rem] text-muted">지우지 않습니다. 목록·KPI에서 빠지고 프로젝트 관리의 보관함에서 되돌릴 수 있습니다.</p>
      <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="보관 사유">
        {ARCHIVE_REASONS.map((r) => (
          <button key={r} type="button" onClick={() => onArchive(r)} className="tap rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">{r}</button>
        ))}
      </div>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (other.trim()) onArchive(other.trim()); }}>
        <input value={other} onChange={(e) => setOther(e.target.value)} className="input min-w-0 flex-1" aria-label="보관 사유 직접 입력" placeholder="다른 이유" />
        <button type="submit" disabled={!other.trim()} className="tap btn btn-ghost btn-sm disabled:opacity-40">보관</button>
        <button type="button" onClick={onCancel} className="tap btn btn-ghost btn-sm">취소</button>
      </form>
    </div>
  );
}

function Info({ k, v, color }: { k: string; v: React.ReactNode; color?: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-line p-2.5">
      <dt className="text-[0.625rem] text-muted">{k}</dt>
      <dd className="mt-0.5 break-words font-semibold text-ink" style={color ? { color } : undefined}>{v}</dd>
    </div>
  );
}
function Line({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between gap-3"><dt className="shrink-0 text-muted">{k}</dt><dd className="min-w-0 text-right">{v}</dd></div>;
}

/** 금액을 짧게 — 보관함 목록 등에서 함께 쓴다 */
export const moneyShort = (n: number) => (n ? fmtKRWshort(n) : "견적 전");
