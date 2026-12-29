"use client";

import type { ProjectPhoto } from "@/lib/data";
import { usePhotoUrl } from "@/lib/photoStore";

/** 사진 한 장. 이 기기에 파일이 없으면(팀원 파일과 합친 경우) 그렇다고 말한다 */
export function PhotoImg({ photo: x, size, className = "", alt }: { photo: ProjectPhoto; size: "thumb" | "full"; className?: string; alt?: string }) {
  const url = usePhotoUrl(x.id, size);
  if (url === undefined) return <span className={`block animate-pulse bg-soft ${className}`} aria-hidden data-loading />;
  if (url === null)
    return (
      <span className={`flex flex-col items-center justify-center gap-0.5 bg-soft p-1 text-center text-[0.625rem] leading-tight text-muted ${className}`} data-missing>
        <span aria-hidden>🖼</span>찍은 기기에 있음
      </span>
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt ?? `${x.kind} 사진${x.caption ? ` — ${x.caption}` : ""}`} className={className} draggable={false} />;
}
