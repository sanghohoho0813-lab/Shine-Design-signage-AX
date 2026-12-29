"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PHOTO_KINDS, type PhotoKind, type Project, type ProjectPhoto } from "@/lib/data";
import { useApp } from "@/lib/store";
import { dayOf, shortDate } from "@/lib/date";
import { track } from "@/lib/events";
import { inOrder, kindForStage, takenAt } from "@/lib/photo";
import { getPhoto, savePhoto } from "@/lib/photoStore";
import { Overlay } from "@/components/Overlay";
import { toast, toastUndo } from "@/components/Toast";
import { PhotoImg } from "./PhotoImg";

/* ---------------------------------------------------------------------------
   프로젝트 사진 (v24) — 현장에서 폰으로. 종류는 지금 단계에서 정해 두고, 누르면 바로 카메라·앨범이 열린다.
   카톡 대화방에 흩어지던 사진이 프로젝트에 남고, 준공 때 '사진대지'로 이어진다.
--------------------------------------------------------------------------- */
const FOLD = 6;
const pid = () => "ph-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const boardHref = (id: string) => `/ax/evidence/photos?p=${encodeURIComponent(id)}`;

export function PhotoPanel({ project: p }: { project: Project }) {
  const { addPhotos, removePhotos, setCloseout } = useApp();
  const [kind, setKind] = useState<PhotoKind>(() => kindForStage(p.stage));
  useEffect(() => setKind(kindForStage(p.stage)), [p.id, p.stage]);
  const [busy, setBusy] = useState<{ done: number; all: number } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = [...inOrder(p.photos ?? [])].reverse();
  const shown = all ? list : list.slice(0, FOLD);

  const pick = async (files: FileList | null) => {
    const fs = [...(files ?? [])];
    if (!fs.length || busy) return;
    setBusy({ done: 0, all: fs.length });
    const ok: string[] = [];
    const at = new Date().toISOString(); // 한 번에 올린 사진은 같은 시각 — 기록에 한 줄로 남는다
    const proof = !!p.closeout?.["준공 사진"];
    let bad = 0, full = false;
    // 한 장씩 풀고, 한 장 될 때마다 바로 프로젝트에 적는다 — 서른 장을 올리다 창이 꺼져도 앞의 스무 장은 남는다
    for (const f of fs) {
      const id = pid();
      const r = await savePhoto(id, f);
      if (r === "read") bad++;
      else if (r === "store") { full = true; break; }
      else { addPhotos(p.id, [{ id, at, taken: takenAt(f.lastModified, Date.now()), kind, w: r.w, h: r.h }]); ok.push(id); }
      setBusy({ done: ok.length + bad, all: fs.length });
    }
    setBusy(null);
    if (ok.length) {
      track("ax_photo_add", { id: p.id, count: ok.length, kind });
      toastUndo(`${kind} 사진 ${ok.length}장을 올렸습니다`, () => { removePhotos(p.id, ok); if (kind === "준공" && !proof) setCloseout(p.id, "준공 사진", false); });
    }
    if (full) toast(ok.length ? "저장 공간이 모자라 나머지는 올리지 못했습니다" : "이 브라우저에 사진을 저장할 수 없습니다 — 비공개 창이거나 공간이 모자랍니다", "info");
    else if (bad) toast(`${bad}장은 사진으로 읽지 못해 건너뛰었습니다`, "info");
  };

  return (
    <section aria-label="현장 사진" className="rounded-xl border border-line bg-surface p-3" data-testid="photos">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-muted">사진 {list.length > 0 && <span className="tabular-nums">{list.length}장</span>}</h4>
        {list.length > 0 && <Link href={boardHref(p.id)} className="tap tap-pad text-xs font-semibold text-ink-2 underline underline-offset-2">사진대지 만들기 →</Link>}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="올릴 사진 종류">
          {PHOTO_KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} className={`tap rounded-full border px-3 py-1 text-xs font-semibold ${kind === k ? "border-accent bg-accent/10 text-ink" : "border-line text-ink-2 hover:bg-soft"}`}>{k}</button>
          ))}
        </div>
      </div>
      <input ref={input} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="사진 고르기" onChange={(e) => { const f = e.target.files; void pick(f).finally(() => { if (input.current) input.current.value = ""; }); }} />
      <button type="button" disabled={!!busy} onClick={() => input.current?.click()} className="tap btn btn-ghost btn-sm mt-2 w-full disabled:opacity-60" data-testid="photo-add">
        {busy ? `올리는 중 ${busy.done}/${busy.all}` : `📷 ${kind} 사진 찍기 · 고르기`}
      </button>
      {list.length === 0 ? (
        <p className="mt-2 text-[0.6875rem] text-muted">찍은 위치정보는 지우고 줄여서 이 기기에 저장합니다.</p>
      ) : (
        <ul className="mt-2 grid grid-cols-3 gap-1.5">
          {shown.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => setOpen(x.id)} className="tap relative block aspect-square w-full overflow-hidden rounded-lg border border-line" aria-label={`${x.kind} 사진 크게 보기${x.caption ? ` — ${x.caption}` : ""}`}>
                <PhotoImg photo={x} size="thumb" className="h-full w-full object-cover" alt="" />
                <span className="absolute inset-x-0 bottom-0 flex justify-between gap-1 bg-black/60 px-1.5 py-0.5 text-[0.625rem] font-semibold text-white"><span>{x.kind}</span><span className="tabular-nums">{shortDate(dayOf(x.taken))}</span></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > FOLD && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="tap mt-1.5 w-full rounded-lg py-1.5 text-xs font-semibold text-muted hover:bg-soft">{all ? "접기" : `사진 ${list.length - FOLD}장 더 보기`}</button>}
      {open && list.some((x) => x.id === open) && <PhotoViewer project={p} list={list} id={open} onMove={setOpen} onClose={() => setOpen(null)} />}
    </section>
  );
}

function PhotoViewer({ project: p, list, id, onMove, onClose }: { project: Project; list: ProjectPhoto[]; id: string; onMove: (id: string) => void; onClose: () => void }) {
  const { updatePhoto, removePhotos, restoreProject } = useApp();
  const i = list.findIndex((x) => x.id === id);
  const x = list[i];
  const [caption, setCaption] = useState(x.caption ?? "");
  const cap = useRef(caption);
  cap.current = caption;
  const save = useRef(updatePhoto);
  save.current = updatePhoto;
  // 옮기거나 닫을 때 적던 설명을 남긴다
  useEffect(() => { setCaption(x.caption ?? ""); return () => save.current(p.id, id, { caption: cap.current.trim() }); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (d: number) => { const n = list[i + d]; if (n) onMove(n.id); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.target as HTMLElement)?.closest?.("input")) return; if (e.key === "ArrowLeft") go(-1); if (e.key === "ArrowRight") go(1); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const touch = useRef<number | null>(null);
  const remove = () => {
    const next = list[i + 1] ?? list[i - 1];
    const prev = removePhotos(p.id, [x.id]);
    if (next) onMove(next.id); else onClose();
    if (prev) toastUndo("사진을 지웠습니다", () => restoreProject(prev));
  };
  const download = async () => {
    const r = await getPhoto(x.id);
    if (!r) { toast("이 기기에는 사진 파일이 없습니다", "info"); return; }
    const a = document.createElement("a");
    const url = URL.createObjectURL(r.full);
    a.href = url; a.download = `${p.client}_${x.kind}_${dayOf(x.taken)}.jpg`.replace(/[\\/:*?"<>|]/g, " "); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Overlay onClose={onClose} label={`${p.client} 사진 ${i + 1}/${list.length}`}>
      <div className="flex max-h-dvh w-[min(100vw,56rem)] flex-col overflow-y-auto bg-surface sm:max-h-[94dvh] sm:rounded-2xl" data-testid="photo-viewer">
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <p className="min-w-0 truncate text-sm font-bold text-ink">{p.client} <span className="font-normal tabular-nums text-muted">{i + 1}/{list.length}</span></p>
          <button type="button" onClick={onClose} className="tap h-10 w-10 shrink-0 rounded-lg text-muted hover:bg-soft" aria-label="닫기">✕</button>
        </div>
        <div className="relative bg-black/90" onTouchStart={(e) => { touch.current = e.touches[0].clientX; }} onTouchEnd={(e) => { const s = touch.current; touch.current = null; if (s === null) return; const d = e.changedTouches[0].clientX - s; if (Math.abs(d) > 50) go(d < 0 ? 1 : -1); }}>
          <PhotoImg key={x.id} photo={x} size="full" className="mx-auto h-[min(56dvh,40rem)] w-full object-contain text-white" />
          {i > 0 && <button type="button" onClick={() => go(-1)} className="tap absolute left-2 top-1/2 h-11 w-11 -translate-y-1/2 rounded-full bg-black/55 text-xl text-white" aria-label="앞 사진">‹</button>}
          {i < list.length - 1 && <button type="button" onClick={() => go(1)} className="tap absolute right-2 top-1/2 h-11 w-11 -translate-y-1/2 rounded-full bg-black/55 text-xl text-white" aria-label="다음 사진">›</button>}
        </div>
        <form className="space-y-2.5 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]" onSubmit={(e) => { e.preventDefault(); updatePhoto(p.id, x.id, { caption: caption.trim() }); (document.activeElement as HTMLElement | null)?.blur(); toast("설명을 저장했습니다"); }} aria-label="사진 정보">
          <input value={caption} onChange={(e) => setCaption(e.target.value)} className="input" aria-label="사진 설명" placeholder="예: 1층 로비 종합안내사인 — 사진대지에 그대로 들어갑니다" maxLength={120} enterKeyHint="done" autoComplete="off" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="사진 종류">
              {PHOTO_KINDS.map((k) => <button key={k} type="button" role="radio" aria-checked={x.kind === k} onClick={() => updatePhoto(p.id, x.id, { kind: k })} className={`tap rounded-full border px-3 py-1 text-xs font-semibold ${x.kind === k ? "border-accent bg-accent/10 text-ink" : "border-line text-ink-2 hover:bg-soft"}`}>{k}</button>)}
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={download} className="tap btn btn-ghost btn-sm">⬇ 저장</button>
              <button type="button" onClick={remove} className="tap btn btn-ghost btn-sm text-[var(--ink-risk)]">지우기</button>
            </div>
          </div>
          <p className="text-xs tabular-nums text-muted">{dayOf(x.taken).replace(/-/g, ".")} 촬영{x.by ? ` · ${x.by}` : ""}</p>
        </form>
      </div>
    </Overlay>
  );
}
