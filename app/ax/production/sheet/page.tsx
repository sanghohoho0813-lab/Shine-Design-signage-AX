"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/lib/store";
import { useAllOrders } from "@/lib/hooks";
import type { ResolvedOrder } from "@/lib/production";
import type { ProductionOrder, Project } from "@/lib/data";
import { COMPANY } from "@/lib/company";
import { copyText } from "@/lib/file";
import { isInHouse, linesFromQuote, orderMessage, orderSheet, orderTitle, type OrderSheet } from "@/lib/order";
import { track } from "@/lib/events";
import { toast, toastUndo } from "@/components/Toast";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { EmptyState } from "@/components/ax/EmptyState";
import { PaperPreview } from "@/components/ax/quote/PaperPreview";

/* ---------------------------------------------------------------------------
   발주서 · 제작 지시서 (v25) — 등록한 발주에 사양·납품 장소·전달 사항만 더하면 한 장이 된다.
   카톡 문구와 종이가 같은 내용이다. 보낸 뒤 '제작중'으로 넘기는 것까지 여기서.
--------------------------------------------------------------------------- */
export default function OrderSheetPage() {
  return <Suspense fallback={<AxSkeleton variant="list" />}><Route /></Suspense>;
}
function Route() {
  const { hydrated, projects, archivedProjects } = useApp();
  const orders = useAllOrders();
  const id = useSearchParams().get("o") ?? "";
  if (!hydrated) return <AxSkeleton variant="list" />;
  const o = orders.find((x) => x.id === id);
  if (!o) return <div className="p-4 sm:p-6"><EmptyState icon="🏭" testId="order-missing" title="이 발주를 찾을 수 없습니다" desc="지워졌거나 다른 기기에서 등록한 발주일 수 있습니다." actions={[{ label: "제작·파트너 관리로", href: "/ax/production", primary: true }]} /></div>;
  return <Sheet key={id} order={o} project={[...projects, ...archivedProjects].find((p) => p.id === o.projectId)} />;
}

function Sheet({ order: o, project: p }: { order: ResolvedOrder; project?: Project }) {
  const { updateOrder, setOrderState, undoRecord, orderStates } = useApp();
  const [f, setF] = useState({ detail: o.detail ?? "", place: o.place ?? "", memo: o.memo ?? "" });
  const [cost, setCost] = useState(!isInHouse(o.partner));
  const live: ProductionOrder = { ...o, ...f };
  const s = orderSheet(live, p, cost);
  const quote = linesFromQuote(p);
  const demo = !o.custom;

  /* 자동 저장 — 견적서와 같은 방식 */
  const dirty = useRef<Partial<typeof f>>({}), save = useRef(updateOrder);
  save.current = updateOrder;
  const [pending, setPending] = useState(false);
  // 바꾼 칸만 저장한다 — 다른 탭에서 적은 칸을 옛 값으로 덮지 않게
  const flush = () => { const patch = dirty.current; if (!Object.keys(patch).length) return; dirty.current = {}; setPending(false); save.current(o.id, patch); };
  const fl = useRef(flush); fl.current = flush;
  const edit = (patch: Partial<typeof f>) => { dirty.current = { ...dirty.current, ...patch }; setPending(true); setF((x) => ({ ...x, ...patch })); };
  useEffect(() => { if (!pending) return; const t = setTimeout(() => fl.current(), 500); return () => clearTimeout(t); }, [f, pending]);
  useEffect(() => {
    const now = () => flushSync(() => fl.current());
    const hidden = () => { if (document.visibilityState === "hidden") now(); };
    window.addEventListener("pagehide", now); document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", now); document.removeEventListener("visibilitychange", hidden); fl.current(); };
  }, []);

  // 다른 탭이 바꾼 칸은 따라간다. 내가 지금 고치는 칸은 그대로
  useEffect(() => { setF((x) => ({ detail: o.detail ?? "", place: o.place ?? "", memo: o.memo ?? "", ...Object.fromEntries(Object.keys(dirty.current).map((k) => [k, x[k as keyof typeof x]])) })); }, [o.detail, o.place, o.memo]);

  const print = () => {
    if (/KAKAOTALK/i.test(navigator.userAgent)) { toast("카카오톡 안에서는 인쇄가 열리지 않습니다 — 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요", "info"); return; }
    fl.current();
    const old = document.title;
    document.title = `${s.title}_${o.partner}_${o.item}`.replace(/[\\/:*?"<>|]/g, " ").slice(0, 120);
    const back = () => { document.title = old; window.removeEventListener("afterprint", back); };
    window.addEventListener("afterprint", back);
    track("ax_order_print", { id: o.id });
    window.print();
  };
  const share = async () => {
    const text = orderMessage(s, live, COMPANY);
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try { await navigator.share({ text }); return; } catch (e) { if ((e as DOMException)?.name === "AbortError") return; }
    }
    toast((await copyText(text)) ? "복사했습니다 — 파트너와의 카톡 대화방에 붙여넣으세요" : "복사할 수 없습니다", "ok");
  };
  const start = () => {
    const prev = orderStates[o.id];
    setOrderState(o.id, { status: "제작중" }, { status: o.status, qc: o.qc });
    toastUndo(`${o.item} → 제작중`, () => { undoRecord("order", o.id, prev); });
  };

  return (
    <>
      <div className="no-print space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-56">
            <Link href="/ax/production" className="tap tap-pad text-xs font-semibold text-muted hover:text-ink">← 제작·파트너 관리</Link>
            <h2 className="mt-1 break-words text-lg font-black text-ink">{o.partner} <span className="font-semibold text-ink-2">{orderTitle(o)}</span></h2>
            <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted"><span className="tabular-nums">{s.no}</span><span>{o.status}</span>{!demo && <span role="status">{pending ? "저장 중…" : "자동 저장"}</span>}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={share} className="tap btn btn-primary btn-sm">💬 카톡으로 보내기</button>
            <button type="button" onClick={print} className="tap btn btn-ghost btn-sm">🖨 인쇄 · PDF</button>
          </div>
        </div>
        {demo && <p className="rounded-xl bg-[var(--ic-sales)]/10 px-4 py-3 text-xs text-ink-2">시연용 발주입니다. 내용을 고칠 수 없고 종이에 &lsquo;시연용&rsquo;이 찍힙니다.</p>}
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <div className="min-w-0 space-y-4 rounded-2xl border border-line bg-surface p-4 shadow-sm">
            <div>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <label htmlFor="od-detail" className="text-xs font-semibold text-ink-2">사양 <span className="font-normal text-muted">(한 줄에 하나)</span></label>
                {!demo && quote && !f.detail.includes(quote.text) && <button type="button" onClick={() => { const was = f.detail; edit({ detail: was.trim() ? `${was.trimEnd()}\n${quote.text}` : quote.text }); toastUndo(`${quote.rev}차 견적${quote.draft ? " 초안" : ""}에서 단가 없이 가져왔습니다${quote.skipped.length ? ` (뺀 것: ${quote.skipped.join(", ")})` : ""}`, () => edit({ detail: was })); }} className="tap btn btn-ghost btn-sm">⧉ 견적 품목 가져오기 ({quote.rev}차{quote.draft ? " 초안" : ""})</button>}
              </div>
              <textarea id="od-detail" disabled={demo} value={f.detail} onChange={(e) => edit({ detail: e.target.value })} rows={6} className="input mt-1" placeholder={"예:\n층별안내사인 · 갈바 2T 분체도장 · 600×900 · 5EA\n문자 실크 인쇄, 색상 PANTONE 7540C"} />
            </div>
            <label className="block text-xs font-semibold text-ink-2">납품 장소 <span className="font-normal text-muted">(선택)</span><input disabled={demo} value={f.place} onChange={(e) => edit({ place: e.target.value })} className="input mt-1" aria-label="납품 장소" placeholder="예: 현장 직납 / 별내 사무실" autoComplete="off" /></label>
            <label className="block text-xs font-semibold text-ink-2">전달 사항 <span className="font-normal text-muted">(선택)</span><textarea disabled={demo} value={f.memo} onChange={(e) => edit({ memo: e.target.value })} rows={3} className="input mt-1" aria-label="전달 사항" placeholder="예: 도장 전에 색상 샘플 사진 먼저 보내 주세요" /></label>
            <button type="button" role="switch" aria-checked={cost && o.cost > 0} aria-label="제작비 넣기" disabled={!o.cost} onClick={() => setCost(!cost)} className="tap flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-line px-3.5 text-left text-sm text-ink-2 hover:bg-soft disabled:opacity-60">
              <span>제작비 넣기 <b className="tabular-nums text-ink">{o.cost ? `${o.cost.toLocaleString("ko-KR")}원` : "입력 안 됨"}</b></span>
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border text-xs font-black ${cost && o.cost > 0 ? "border-shell bg-shell text-white" : "border-line"}`} aria-hidden>{cost && o.cost > 0 ? "✓" : ""}</span>
            </button>
            {o.status === "발주 전" && <button type="button" onClick={start} className="tap btn btn-primary w-full">보냈어요 → 제작중으로</button>}
          </div>
          <div className="min-w-0"><PaperPreview label="발주서 미리보기"><Paper s={s} o={live} demo={demo} /></PaperPreview></div>
        </div>
      </div>
      <div className="hidden print-area"><Paper s={s} o={live} demo={demo} /></div>
    </>
  );
}

function Paper({ s, o, demo }: { s: OrderSheet; o: ProductionOrder; demo: boolean }) {
  return (
    <div className="paper" data-testid="order-paper">
      {demo && <p className="paper-demo">시연용 — 실제 발주가 아닙니다</p>}
      <p className="paper-title">{s.title.split("").join(" ")}</p>
      <div className="paper-top">
        <div>
          <p className="paper-to"><b>{o.partner}</b> 귀중</p>
          <dl className="paper-dl"><dt>번호</dt><dd>{s.no}</dd><dt>발주일</dt><dd>{o.orderDate === "-" ? "미정" : o.orderDate.replace(/-/g, ". ") + "."}</dd><dt>현장</dt><dd><b>{s.site}</b></dd></dl>
          <p className="paper-lead">{s.title === "발주서" ? "아래와 같이 발주합니다." : "아래와 같이 제작을 요청합니다."}</p>
        </div>
        <table className="paper-co"><tbody>
          <tr><th scope="row">발주자</th><td>{COMPANY.name}</td></tr>
          <tr><th scope="row">등록번호</th><td>{COMPANY.bizNo}</td></tr>
          <tr><th scope="row">주소</th><td>{COMPANY.address}</td></tr>
          <tr><th scope="row">전화 · 팩스</th><td>{COMPANY.tel} · {COMPANY.fax}</td></tr>
        </tbody></table>
      </div>
      <table className="paper-items paper-kv"><tbody>{s.rows.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody></table>
      <p className="paper-h">사양</p>
      {s.detail.length ? <ol className="paper-ol">{s.detail.map((d, i) => <li key={i}>{d}</li>)}</ol> : <p className="paper-none">별도 도면 · 시안 참조</p>}
      {o.memo?.trim() && <><p className="paper-h">전달 사항</p><p className="paper-memo">{o.memo.trim()}</p></>}
    </div>
  );
}
