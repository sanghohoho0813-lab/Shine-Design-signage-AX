/* ---------------------------------------------------------------------------
   직인 이미지 (v23) — 견적서 '(인)' 자리에 겹쳐 찍는다.
   도장 이미지는 새어 나가면 문제가 되는 자료다. 그래서 이 기기의 별도 칸에만 두고
   백업 파일·팀 데이터 합치기·이벤트 어디에도 싣지 않는다.
--------------------------------------------------------------------------- */
const KEY = "shine-ax-seal-v1";

export function readSeal(): string | null {
  try {
    const v = localStorage.getItem(KEY);
    return v && /^data:image\/(png|jpeg|webp);base64,/.test(v) ? v : null;
  } catch { return null; }
}
export function saveSeal(dataUrl: string): boolean {
  try { localStorage.setItem(KEY, dataUrl); return true; } catch { return false; }
}
export function clearSeal() {
  try { localStorage.removeItem(KEY); } catch {}
}

/** 올린 사진을 긴 변 280px PNG로 줄인다 — 저장 공간을 거의 쓰지 않게. 이미지가 아니면 null */
export async function shrinkSeal(file: Blob, max = 280): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
