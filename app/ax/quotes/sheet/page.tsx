"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp, fmtTime } from "@/lib/store";
import { costTotal, isSeedProjectId, type Project, type Quote } from "@/lib/data";
import { COMPANY } from "@/lib/company";
import { copyText } from "@/lib/file";
import { isDate, localDate } from "@/lib/date";
import { track } from "@/lib/events";
import { deviceLetter } from "@/lib/device";
import { openProject } from "@/lib/todo";
import { SEND_HOW, currentQuote, draftOf, firstSentAt, newQuote, quoteFileTitle, quoteMessage, quoteProblems, quoteTotals, reviseQuote, sentAt, sheetHref, validUntil } from "@/lib/quote";
import { clearSeal, readSeal, saveSeal, shrinkSeal } from "@/lib/seal";
import { toast, toastUndo } from "@/components/Toast";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { EmptyState } from "@/components/ax/EmptyState";
import { WhoAmI } from "@/components/ax/Timeline";
import { QuoteEditor } from "@/components/ax/quote/QuoteEditor";
import { StatusChip } from "@/components/ax/quote/StatusChip";
import { QuotePaper } from "@/components/ax/quote/QuotePaper";

/* ---------------------------------------------------------------------------
   견적서 한 장 (v23) — 쓰기 → 인쇄·PDF → 보냄 기록까지 한 화면에서 끝난다.
   ?p=프로젝트  &q=견적서(없으면 쓰던 것 → 마지막에 보낸 것 → 새로)
   · 새 견적서는 한 글자라도 고쳐야 저장된다 — 열어만 보고 나가면 빈 초안이 남지 않게
   · 보낸 견적서는 읽기만 된다. 고치려면 수정본(다음 차수)
--------------------------------------------------------------------------- */

const uid = () => "qt-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const won = (n: number) => n.toLocaleString("ko-KR");

export default function QuoteSheetPage() {
  return (
    <Suspense fallback={<AxSkeleton variant="list" />}>
      <Route />
    </Suspense>
  );
}

function Route() {
  const { projects, archivedProjects, hydrated, role } = useApp();
  const params = useSearchParams();
  const pid = params.get("p") ?? "", qid = params.get("q") ?? "";
  if (!hydrated) return <AxSkeleton variant="list" />;
  if (role === "staff")
    return <div className="p-4 sm:p-6"><EmptyState icon="🔒" title="견적서는 대표 전용입니다" desc="금액이 들어 있는 문서라 '직원' 역할에서는 열리지 않습니다. 설정에서 역할을 바꾸면 볼 수 있습니다." actions={[{ label: "프로젝트 관리로", href: "/ax/pipeline" }]} /></div>;
  const p = projects.find((x) => x.id === pid);
  if (!p)
    return (
      <div className="p-4 sm:p-6">
        <EmptyState
          icon="📄"
          testId="sheet-missing"
          title={pid ? "이 프로젝트를 찾을 수 없습니다" : "어느 프로젝트의 견적서인가요?"}
          desc={archivedProjects.some((x) => x.id === pid) ? "보관함에 있는 프로젝트입니다. 되돌린 뒤에 견적서를 열 수 있습니다." : "견적·원가 관리에서 프로젝트를 고르면 견적서를 쓸 수 있습니다."}
          actions={[{ label: "견적·원가 관리로", href: "/ax/quotes", primary: true }]}
        />
      </div>
    );
  return <Sheet key={`${pid}|${qid}`} project={p} qid={qid} />;
}

function Sheet({ project: p, qid }: { project: Project; qid: string }) {
  const app = useApp();
  const { saveQuote, sendQuote, unsendQuote, deleteQuote, restoreProject, me } = app;
  const router = useRouter();
  const all = useMemo(() => [...app.projects, ...app.archivedProjects], [app.projects, app.archivedProjects]);
  const today = localDate();
  const [q, setQ] = useState<Quote>(() => p.quotes?.find((x) => x.id === qid) ?? currentQuote(p) ?? newQuote(p, all, today, uid(), me ?? undefined, deviceLetter()));
  const stored = p.quotes?.find((x) => x.id === q.id);
  const view = stored?.sent ? stored : q;
  const sent = view.sent;

  /* ------------------------------ 자동 저장 ------------------------------ */
  const [pending, setPending] = useState(false);
  const dirty = useRef(false);
  const latest = useRef(q);
  latest.current = q;
  const save = useRef(saveQuote);
  save.current = saveQuote;
  const flush = useCallback(() => {
    if (!dirty.current) return;
    dirty.current = false;
    setPending(false);
    save.current(p.id, latest.current);
  }, [p.id]);
  const edit = useCallback((patch: Partial<Quote> | ((x: Quote) => Partial<Quote>)) => { dirty.current = true; setPending(true); setQ((x) => ({ ...x, ...(typeof patch === "function" ? patch(x) : patch) })); }, []);
  useEffect(() => { if (!pending) return; const t = setTimeout(flush, 500); return () => clearTimeout(t); }, [q, pending, flush]);
  useEffect(() => {
    // 창을 닫거나 다른 앱으로 넘어가는 순간 — 0.5초를 기다리지 않고 그 자리에서 저장까지 끝낸다
    const now = () => flushSync(flush);
    const hidden = () => { if (document.visibilityState === "hidden") now(); };
    window.addEventListener("pagehide", now);
    document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", now); document.removeEventListener("visibilitychange", hidden); flush(); };
  }, [flush]);
  // 다른 탭이나 '되돌리기'가 바꾼 내용 — 내가 고치는 중이 아니면 따라간다
  useEffect(() => { if (stored && !dirty.current) setQ(stored); }, [stored]);

  /* ------------------------------- 화면 ------------------------------- */
  const [tab, setTab] = useState<"write" | "see">("write");
  const [zoom, setZoom] = useState(false);
  const [sending, setSending] = useState(false);
  const [printed, setPrinted] = useState(false);
  const [seal, setSeal] = useState<string | null>(null);
  useEffect(() => setSeal(readSeal()), []);
  const demo = isSeedProjectId(p.id);
  const t = quoteTotals(view);
  const draft = draftOf(p);
  // 이 회사가 줄이려는 숫자 — 문의에서 첫 견적까지. 첫 견적서에만 보인다
  const asked = p.stageLog?.find((l) => l.stage === "문의")?.at;
  const lead = sent && asked && firstSentAt(p) === sentAt(view) ? Math.max(0, (Date.parse(sentAt(view)!) - Date.parse(asked)) / 86400000) : null;
  const problems = quoteProblems(view);
  const versions = [...(p.quotes ?? []), ...(stored ? [] : [q])].sort((a, b) => a.rev - b.rev);

  const print = () => {
    if (/KAKAOTALK/i.test(navigator.userAgent)) { toast("카카오톡 안에서는 인쇄가 열리지 않습니다 — 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요", "info"); return; }
    flush();
    // PDF로 저장할 때 파일 이름이 되는 제목
    const old = document.title;
    document.title = quoteFileTitle(view);
    const back = () => { document.title = old; window.removeEventListener("afterprint", back); if (!sent) setPrinted(true); };
    window.addEventListener("afterprint", back);
    track("ax_quote_print", { id: p.id, rev: view.rev });
    window.print();
  };
  const copyMsg = async () => toast((await copyText(quoteMessage(view, COMPANY, p.owner))) ? "보낼 문구를 복사했습니다 — 메일이나 카톡에 붙여넣으세요" : "복사할 수 없습니다", "ok");
  const send = (on: string, how: string) => {
    // 패널을 연 뒤에 단가를 지웠을 수도 있다 — 잠그기 직전에 한 번 더 본다
    const now = quoteProblems(latest.current);
    if (now.length) { toast(now[0], "info"); setSending(false); setTab("write"); return; }
    flushSync(flush); // 막 친 글자까지 초안에 넣고 나서 — '되돌리기'를 눌러도 그 글자가 남는다
    setSending(false); setPrinted(false);
    const prev = sendQuote(p.id, q, { on, how });
    if (prev) toastUndo(`${q.rev}차 견적서를 보냄으로 기록했습니다`, () => restoreProject(prev));
    window.scrollTo({ top: 0 });
  };
  const revise = () => {
    const next = reviseQuote(view, p, all, today, uid(), me ?? undefined, deviceLetter());
    saveQuote(p.id, next);
    router.replace(sheetHref(p.id, next.id));
    toast(`${next.rev}차 견적서를 만들었습니다 — 보낸 ${view.rev}차는 그대로 남습니다`);
  };
  const remove = () => {
    dirty.current = false; setPending(false);
    const prev = stored ? deleteQuote(p.id, q.id) : null;
    const left = (p.quotes ?? []).filter((x) => x.id !== q.id);
    router.replace(left.length ? sheetHref(p.id, left[left.length - 1].id) : "/ax/quotes");
    if (prev) toastUndo("초안을 지웠습니다", () => restoreProject(prev));
  };
  const open = (how: () => void) => { if (problems.length) { toast(problems[0], "info"); setTab("write"); return; } how(); };

  return (
    <>
      <div className="no-print space-y-4 p-4 sm:p-6">
        {/* 머리 */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-56">
            <p className="flex items-center justify-between gap-3">
              <Link href="/ax/quotes" className="tap tap-pad text-xs font-semibold text-muted hover:text-ink">← 견적·원가 관리</Link>
              <Link href={openProject(p.id)} className="tap tap-pad text-xs font-semibold text-muted underline underline-offset-2 hover:text-ink">프로젝트 보기</Link>
            </p>
            <h2 className="mt-1 break-words text-lg font-black text-ink">{p.client} <span className="font-semibold text-ink-2">견적서</span></h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <StatusChip q={view} today={today} />
              <span className="tabular-nums">{view.no}</span>
              {!sent && <span role="status" data-testid="autosave">{pending ? "저장 중…" : stored ? `자동 저장됨 ${fmtTime(stored.updatedAt)?.slice(6)}` : "고치면 자동 저장"}</span>}
            </p>
          </div>
          <div className={`flex flex-wrap gap-2 ${sent ? "" : "hidden xl:flex"}`}>
            <button type="button" onClick={print} className="tap btn btn-ghost btn-sm">🖨 인쇄 · PDF</button>
            {sent && (draft
              ? <Link href={sheetHref(p.id, draft.id)} replace className="tap btn btn-primary btn-sm">✎ 쓰던 {draft.rev}차 이어 쓰기</Link>
              : <button type="button" onClick={revise} className="tap btn btn-primary btn-sm">✎ 수정본 쓰기 ({Math.max(...versions.map((v) => v.rev)) + 1}차)</button>)}
          </div>
        </div>

        {versions.length > 1 && (
          <nav aria-label="견적 차수" className="flex flex-wrap gap-1.5" data-testid="versions">
            {versions.map((v) => (
              <Link key={v.id} href={sheetHref(p.id, v.id)} replace aria-current={v.id === q.id ? "page" : undefined} className={`tap rounded-full border px-3 py-1.5 text-xs font-semibold tabular-nums ${v.id === q.id ? "border-shell bg-shell text-white" : "border-line bg-surface text-ink-2 hover:bg-soft"}`}>
                {v.rev}차 · {v.sent ? `${v.sent.on.slice(5).replace("-", ".")} 보냄` : "쓰는 중"}
              </Link>
            ))}
          </nav>
        )}
        {demo && <p className="rounded-xl bg-[var(--ic-sales)]/10 px-4 py-3 text-xs text-ink-2" data-testid="demo-note">시연용 프로젝트입니다. 종이에 &lsquo;시연용&rsquo; 표시가 찍히고 직인은 들어가지 않습니다. 실제 견적은 직접 등록한 프로젝트에서 쓰세요.</p>}

        {sent ? (
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="order-2 min-w-0 xl:order-1"><Preview zoom={zoom} setZoom={setZoom}><QuotePaper quote={view} seal={seal} demo={demo} /></Preview></div>
            <aside className="order-1 space-y-4 xl:order-2" data-testid="sent-card" aria-label="보낸 기록">
              <div className="rounded-2xl border border-line bg-surface p-4 shadow-sm">
                <h3 className="font-bold text-ink">{view.rev}차 견적서 · 보냄</h3>
                <dl className="mt-3 space-y-1.5 text-sm">
                  <Row k="보낸 날" v={sent.on.replace(/-/g, ".")} />
                  <Row k="방법" v={sent.how} />
                  {lead !== null && <Row k="문의부터" v={`${lead.toFixed(1)}일`} />}
                  {sent.by && <Row k="기록" v={sent.by} />}
                  <Row k="유효기간" v={<span className={validUntil(view) < today ? "font-bold text-[var(--ink-risk)]" : ""}>{validUntil(view).replace(/-/g, ".")}{validUntil(view) < today ? " 지남" : "까지"}</span>} />
                  <Row k="공급가액" v={`${won(t.supply)}원`} />
                  <Row k="합계" v={<b className="text-ink">{won(t.total)}원</b>} />
                </dl>
                <button type="button" onClick={copyMsg} className="tap btn btn-ghost btn-sm mt-4 w-full">💬 보낼 문구 복사</button>
                <p className="mt-3 text-xs leading-relaxed text-muted">보낸 견적서는 고칠 수 없습니다. 무엇을 보냈는지가 남아야 하기 때문입니다. 내용이 바뀌면 수정본을 쓰세요.</p>
                <button type="button" onClick={() => { const prev = unsendQuote(p.id, view.id); if (prev) toastUndo("보낸 기록을 취소했습니다 — 단계와 견적금액은 그대로입니다", () => restoreProject(prev)); }} className="tap tap-pad mt-2 text-xs font-semibold text-muted underline underline-offset-2 hover:text-ink">잘못 기록했어요 (보낸 기록 취소)</button>
              </div>
              <SealCard seal={seal} setSeal={setSeal} demo={demo} />
            </aside>
          </div>
        ) : (
          <>
            {/* 폰: 쓰기 / 미리보기. 넓은 화면: 나란히 */}
            <div className="flex items-stretch gap-2 xl:hidden">
            <div className="flex min-w-0 flex-1 gap-1 rounded-xl bg-soft p-1" role="tablist" aria-label="견적서 화면">
              {([["write", "쓰기"], ["see", "미리보기"]] as const).map(([v, label]) => <button key={v} type="button" role="tab" aria-selected={tab === v} onClick={() => setTab(v)} className={`tap flex-1 rounded-lg py-2.5 text-sm font-bold ${tab === v ? "bg-surface text-ink shadow-sm" : "text-ink-2"}`}>{label}</button>)}
            </div>
            <button type="button" onClick={print} className="tap btn btn-ghost btn-sm shrink-0">🖨 PDF</button>
            </div>
            <div className="grid items-start gap-5 xl:grid-cols-2">
              <div className={`min-w-0 space-y-4 ${tab === "write" ? "" : "hidden xl:block"}`}>
                <QuoteEditor project={p} all={all} quote={q} onEdit={edit} />
                <button type="button" onClick={remove} className="tap w-full rounded-xl border border-dashed border-line py-2.5 text-xs font-semibold text-muted hover:bg-soft hover:text-ink">{stored ? "🗑 이 초안 지우기" : "그만두기"}</button>
              </div>
              <div className={`min-w-0 space-y-4 xl:sticky xl:top-[calc(var(--ax-topbar-h,3.5rem)+1rem)] xl:block xl:max-h-[calc(100dvh-var(--ax-topbar-h,3.5rem)-7rem)] xl:overflow-y-auto ${tab === "see" ? "" : "hidden"}`}>
                <Preview zoom={zoom} setZoom={setZoom}><QuotePaper quote={q} seal={seal} demo={demo} /></Preview>
                <SealCard seal={seal} setSeal={setSeal} demo={demo} />
              </div>
            </div>

            {/* 합계와 다음 할 일은 늘 보이게 */}
            <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] z-20 max-h-[calc(100dvh-var(--ax-topbar-h,3.5rem)-5rem-env(safe-area-inset-bottom,0px))] overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface/95 p-3 shadow-lg backdrop-blur lg:bottom-4" data-testid="q-bar">
              {sending ? (
                <SendPanel quote={q} project={p} supply={t.supply} onCancel={() => setSending(false)} onSend={send} onCopy={copyMsg} />
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 leading-tight">
                    <span className="block text-xs text-muted">{printed ? "보내셨다면 기록해 두세요" : "합계 (부가세 포함)"}</span>
                    <b className="block truncate text-base font-black tabular-nums text-ink" data-testid="q-grand">{won(t.total)}원</b>
                  </p>
                  <button type="button" onClick={() => open(() => setSending(true))} className={`tap btn btn-sm shrink-0 !py-3 ${printed ? "btn-accent" : "btn-primary"}`}>보냈어요 →</button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* 인쇄 전용 — 화면에서는 숨어 있고, 인쇄하면 이것만 남는다 */}
      <div className="hidden print-area"><QuotePaper quote={view} seal={seal} demo={demo} /></div>
    </>
  );
}

function Preview({ zoom, setZoom, children }: { zoom: boolean; setZoom: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between xl:hidden">
        <p className="text-xs text-muted">A4 한 장이 이렇게 나갑니다</p>
        <button type="button" onClick={() => setZoom(!zoom)} aria-pressed={zoom} className="tap btn btn-ghost btn-sm">{zoom ? "⤡ 한눈에" : "⤢ 크게"}</button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-line shadow-sm scrollbar-thin" tabIndex={0} role="region" aria-label="견적서 미리보기">
        <div className={`paper-fit ${zoom ? "w-[56rem] xl:w-full" : "w-full"}`}>{children}</div>
      </div>
    </div>
  );
}

function SendPanel({ quote: q, project: p, supply, onCancel, onSend, onCopy }: { quote: Quote; project: Project; supply: number; onCancel: () => void; onSend: (on: string, how: string) => void; onCopy: () => void }) {
  const { me } = useApp();
  const today = localDate();
  const [how, setHow] = useState<string>(SEND_HOW[0]);
  const [on, setOn] = useState(today);
  const cost = costTotal(p.costs);
  const m = cost > 0 && supply > 0 ? ((supply - cost) / supply) * 100 : null;
  const early = ["문의", "현장·요구사항", "디자인"].includes(p.stage);
  const bad = !isDate(on) || on > today;
  return (
    <form aria-label="보냄 기록" onSubmit={(e) => { e.preventDefault(); if (bad) { toast("보낸 날을 오늘이나 그 전으로 골라 주세요", "info"); return; } onSend(on, how); }}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-ink">어떻게 보내셨나요?</p>
        <button type="button" onClick={onCopy} className="tap tap-pad text-xs font-semibold text-accent underline underline-offset-2">보낼 문구 복사</button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="보낸 방법">
        {SEND_HOW.map((h) => <button key={h} type="button" role="radio" aria-checked={how === h} onClick={() => setHow(h)} className={`tap rounded-lg border px-2 py-2.5 text-xs font-bold ${how === h ? "border-accent bg-accent/10 text-ink" : "border-line text-ink-2 hover:bg-soft"}`}>{h}</button>)}
      </div>
      <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-ink-2"><span className="shrink-0">보낸 날</span><input type="date" value={on} max={today} onChange={(e) => setOn(e.target.value)} className="input min-w-0 flex-1 !py-2" aria-label="보낸 날" aria-invalid={bad} /></label>
      {!me && <div className="mt-2"><WhoAmI label="기록에 남길 이름" /></div>}
      <ul className="mt-2 space-y-0.5 text-xs text-muted" data-testid="send-effects">
        <li>· 이 견적서({q.rev}차)는 잠기고, 문의부터 걸린 날이 KPI에 잡힙니다</li>
        <li>· 프로젝트 견적금액이 <b className="tabular-nums text-ink-2">{won(supply)}원</b>(공급가액)이 됩니다{early ? " · 단계는 '견적'으로 올라갑니다" : ""}</li>
        {m !== null && m < 30 && <li className="font-semibold text-[var(--ink-sales)]">· Margin {m.toFixed(1)}% — 목표 30%보다 낮습니다</li>}
      </ul>
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={onCancel} className="tap btn btn-ghost btn-sm flex-1">아직이요</button>
        <button type="submit" className="tap btn btn-primary btn-sm flex-[2]">보냄으로 기록</button>
      </div>
    </form>
  );
}

function SealCard({ seal, setSeal, demo }: { seal: string | null; setSeal: (v: string | null) => void; demo: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    const url = await shrinkSeal(f);
    if (!url) { toast("이미지를 읽지 못했습니다 — PNG나 JPG로 올려 주세요", "info"); return; }
    if (!saveSeal(url)) { toast("저장 공간이 모자라 직인을 저장하지 못했습니다", "info"); return; }
    setSeal(url);
    toast("직인을 넣었습니다 — 모든 견적서의 (인) 자리에 찍힙니다");
  };
  return (
    <div className="rounded-2xl border border-line bg-surface p-4" data-testid="seal">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-bold text-ink">직인</p>
          <p className="mt-0.5 text-xs text-muted">{seal ? (demo ? "시연용 프로젝트에는 찍히지 않습니다." : "대표자 이름 옆에 찍힙니다.") : "도장 이미지를 한 번 올려 두면 인쇄할 때마다 찍힙니다."} 이 기기에만 저장되고 백업 파일에는 들어가지 않습니다.</p>
        </div>
        {seal && <img src={seal} alt="등록한 직인" className="h-12 w-12 shrink-0 rounded-lg border border-line bg-white object-contain p-1" /> /* eslint-disable-line @next/next/no-img-element */}
      </div>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="직인 이미지" tabIndex={-1} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="mt-2 flex gap-2">
        <button type="button" onClick={() => ref.current?.click()} className="tap btn btn-ghost btn-sm">{seal ? "바꾸기" : "이미지 올리기"}</button>
        {seal && <button type="button" onClick={() => { clearSeal(); setSeal(null); toast("이 기기에서 직인을 지웠습니다"); }} className="tap btn btn-ghost btn-sm">지우기</button>}
      </div>
    </div>
  );
}
function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3"><dt className="shrink-0 text-muted">{k}</dt><dd className="min-w-0 break-words text-right tabular-nums text-ink-2">{v}</dd></div>;
}
