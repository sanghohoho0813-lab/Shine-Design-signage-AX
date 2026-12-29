"use client";

import { useState } from "react";
import type { PhotoKind, Project } from "@/lib/data";
import { useApp } from "@/lib/store";
import { track } from "@/lib/events";
import { takenAt } from "@/lib/photo";
import { savePhoto } from "@/lib/photoStore";
import { toast, toastUndo } from "@/components/Toast";

/* 사진 올리기 (v24, v29에서 분리) — 프로젝트 화면과 '빠른 기록'이 같은 길을 쓴다 */
const pid = () => "ph-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function usePhotoUpload() {
  const { addPhotos, removePhotos, setCloseout } = useApp();
  const [busy, setBusy] = useState<{ done: number; all: number } | null>(null);
  /** 올린 사진의 id들을 돌려준다 */
  const upload = async (p: Project, kind: PhotoKind, files: FileList | null): Promise<string[]> => {
    const fs = [...(files ?? [])];
    if (!fs.length || busy) return [];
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
    return ok;
  };
  return { busy, upload };
}
