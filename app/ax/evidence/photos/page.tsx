"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/lib/store";
import { PHOTO_KINDS, isSeedProjectId, type PhotoKind, type Project, type ProjectPhoto } from "@/lib/data";
import { COMPANY } from "@/lib/company";
import { dayOf } from "@/lib/date";
import { chunk, cutHeight, inOrder } from "@/lib/photo";
import { openProject } from "@/lib/todo";
import { track } from "@/lib/events";
import { toast } from "@/components/Toast";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { EmptyState } from "@/components/ax/EmptyState";
import { PhotoImg } from "@/components/ax/photo/PhotoImg";

/* ---------------------------------------------------------------------------
   사진대지 (v24) — 준공 서류에 붙이는 사진 묶음. 고른 사진이 A4에 컷 단위로 나간다.
   설명은 여기서 바로 고친다. 종이에는 사진·종류·설명·날짜와 공사 이름만 들어간다.
--------------------------------------------------------------------------- */
const LAYOUTS = [2, 4, 6] as const;

export default function PhotoBoardPage() {
  return <Suspense fallback={<AxSkeleton variant="cards" />}><Route /></Suspense>;
}
function Route() {
  const { projects, hydrated } = useApp();
  const id = useSearchParams().get("p") ?? "";
  if (!hydrated) return <AxSkeleton variant="cards" />;
  const p = projects.find((x) => x.id === id);
  if (!p) return <div className="p-4 sm:p-6"><EmptyState icon="🖼" testId="board-missing" title={id ? "이 프로젝트를 찾을 수 없습니다" : "어느 프로젝트의 사진대지인가요?"} desc="프로젝트를 열고 사진을 올리면 사진대지를 만들 수 있습니다." actions={[{ label: "프로젝트 관리로", href: "/ax/pipeline", primary: true }]} /></div>;
  return <Board key={id} project={p} />;
}

function Board({ project: p }: { project: Project }) {
  const { updatePhoto } = useApp();
  const list = inOrder(p.photos ?? []);
  const has = (k: PhotoKind) => list.some((x) => x.kind === k);
  // 준공 서류가 가장 흔한 쓰임 — 준공 사진이 있으면 그것부터
  const [kinds, setKinds] = useState<PhotoKind[]>(() => (has("준공") ? ["준공"] : PHOTO_KINDS.filter((k) => k !== "시안" && has(k))));
  const [off, setOff] = useState<string[]>([]);
  const [ready, setReady] = useState(true);
  const [per, setPer] = useState<(typeof LAYOUTS)[number]>(4);
  const picked = list.filter((x) => kinds.includes(x.kind) && !off.includes(x.id));
  const pages = chunk(picked, per);
  const demo = isSeedProjectId(p.id);

  const print = async () => {
    if (/KAKAOTALK/i.test(navigator.userAgent)) { toast("카카오톡 안에서는 인쇄가 열리지 않습니다 — 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요", "info"); return; }
    // 큰 그림을 아직 읽는 중이거나 다 풀리기 전에 인쇄창이 뜨면 빈 칸으로 나온다
    setReady(false);
    for (let i = 0; i < 200 && document.querySelector(".print-area [data-loading]"); i++) await new Promise((r) => setTimeout(r, 50));
    await Promise.all([...document.querySelectorAll<HTMLImageElement>(".print-area img")].map((i) => i.decode().catch(() => {})));
    setReady(true);
    const old = document.title;
    document.title = `사진대지_${p.client}_${p.name}`.replace(/[\\/:*?"<>|]/g, " ").slice(0, 120);
    const back = () => { document.title = old; window.removeEventListener("afterprint", back); };
    window.addEventListener("afterprint", back);
    track("ax_photo_print", { id: p.id, count: picked.length });
    window.print();
  };

  return (
    <>
      <div className="no-print space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-56">
            <Link href={openProject(p.id)} className="tap tap-pad text-xs font-semibold text-muted hover:text-ink">← 프로젝트로</Link>
            <h2 className="mt-1 break-words text-lg font-black text-ink">{p.client} <span className="font-semibold text-ink-2">사진대지</span></h2>
            <p className="mt-0.5 break-words text-xs text-muted">{p.name}</p>
          </div>
          {list.length > 0 && <button type="button" onClick={print} disabled={!picked.length || !ready} className="tap btn btn-primary btn-sm disabled:opacity-40">{ready ? `🖨 인쇄 · PDF (${pages.length}장)` : "사진 준비 중…"}</button>}
        </div>
        {list.length === 0 ? (
          <EmptyState icon="📷" title="아직 올린 사진이 없습니다" desc="프로젝트를 열고 '사진 찍기 · 고르기'를 누르면 폰 카메라나 앨범에서 바로 올릴 수 있습니다." actions={[{ label: "프로젝트 열기", href: openProject(p.id), primary: true }]} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-line bg-surface p-4 shadow-sm">
              <fieldset className="min-w-0"><legend className="mb-1.5 text-xs font-semibold text-ink-2">넣을 사진</legend>
                <div className="flex flex-wrap gap-1.5">
                  {PHOTO_KINDS.filter(has).map((k) => { const on = kinds.includes(k); return <button key={k} type="button" aria-pressed={on} onClick={() => setKinds(on ? kinds.filter((x) => x !== k) : [...kinds, k])} className={`tap rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-accent bg-accent/10 text-ink" : "border-line text-ink-2 hover:bg-soft"}`}>{k} {list.filter((x) => x.kind === k).length}</button>; })}
                </div>
              </fieldset>
              <fieldset className="min-w-0"><legend className="mb-1.5 text-xs font-semibold text-ink-2">한 장에</legend>
                <div className="flex gap-1.5" role="radiogroup" aria-label="한 장에 넣을 컷 수">
                  {LAYOUTS.map((n) => <button key={n} type="button" role="radio" aria-checked={per === n} onClick={() => setPer(n)} className={`tap rounded-full border px-3.5 py-1.5 text-xs font-semibold ${per === n ? "border-accent bg-accent/10 text-ink" : "border-line text-ink-2 hover:bg-soft"}`}>{n}컷</button>)}
                </div>
              </fieldset>
            </div>
            {demo && <p className="rounded-xl bg-[var(--ic-sales)]/10 px-4 py-3 text-xs text-ink-2">시연용 프로젝트입니다. 종이에 &lsquo;시연용&rsquo; 표시가 찍힙니다.</p>}
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="board-list">
              {list.filter((x) => kinds.includes(x.kind)).map((x) => <Cut key={x.id} photo={x} on={!off.includes(x.id)} onToggle={() => setOff(off.includes(x.id) ? off.filter((i) => i !== x.id) : [...off, x.id])} onCaption={(caption) => updatePhoto(p.id, x.id, { caption })} />)}
            </ul>
            {kinds.length === 0 && <p className="rounded-xl bg-canvas p-6 text-center text-sm text-muted">넣을 사진 종류를 골라 주세요.</p>}
          </>
        )}
      </div>

      <div className="hidden print-area" data-testid="board-print">
        {pages.map((xs, i) => (
          <div key={i} className="sheet-photos" data-per={per}>
            <div className="sheet-head2">
              {demo && <p className="paper-demo">시연용 — 실제 준공 서류가 아닙니다</p>}
              <p className="sheet-title">사 진 대 지</p>
              <table><tbody>
                <tr><th scope="row">사업명</th><td>{p.name}</td><th scope="row">발주처</th><td>{p.client}</td></tr>
                <tr><th scope="row">시공사</th><td>{COMPANY.name}</td><th scope="row">쪽</th><td>{i + 1} / {pages.length}</td></tr>
              </tbody></table>
            </div>
            <div className="sheet-grid" style={{ "--h": `${cutHeight(xs, per)}mm` } as React.CSSProperties}>
              {xs.map((x) => (
                <figure key={x.id}>
                  <div className="sheet-img"><PhotoImg photo={x} size="full" className="" /></div>
                  <figcaption><b>{x.kind}</b><span>{x.caption ?? ""}</span><time>{dayOf(x.taken).replace(/-/g, ". ")}.</time></figcaption>
                </figure>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function Cut({ photo: x, on, onToggle, onCaption }: { photo: ProjectPhoto; on: boolean; onToggle: () => void; onCaption: (v: string) => void }) {
  const [v, setV] = useState(x.caption ?? "");
  return (
    <li className={`flex gap-3 rounded-2xl border bg-surface p-3 shadow-sm ${on ? "border-line" : "border-dashed border-line opacity-60"}`}>
      <PhotoImg photo={x} size="thumb" className="h-24 w-24 shrink-0 rounded-lg object-cover" />
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
        <input value={v} onChange={(e) => setV(e.target.value)} onBlur={() => onCaption(v.trim())} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} className="input !py-2 !text-sm" aria-label={`${x.kind} 사진 설명`} placeholder="설명 (예: 1층 로비)" maxLength={120} autoComplete="off" />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs tabular-nums text-muted">{x.kind} · {dayOf(x.taken).slice(2).replace(/-/g, ".")}</span>
          <button type="button" role="checkbox" aria-checked={on} onClick={onToggle} className={`tap rounded-lg border px-3 py-1.5 text-xs font-bold ${on ? "border-accent bg-accent/10 text-ink" : "border-line text-ink-2"}`}>{on ? "✓ 넣음" : "뺌"}</button>
        </div>
      </div>
    </li>
  );
}
