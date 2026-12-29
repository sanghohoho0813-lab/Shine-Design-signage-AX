/** 브라우저에서 파일로 내려받기 — 백업·CSV·샘플이 같은 길을 쓴다 */
export const saveFile = (name: string, text: string, type: string) => saveBlob(name, new Blob([text], { type }));
export function saveBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  // 일부 브라우저는 클릭 직후 해제하면 빈 파일을 받는다
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const saveJson = (name: string, json: string) => saveFile(name, json, "application/json");
/** 엑셀에서 한글이 깨지지 않게 BOM을 붙인다(이미 있으면 그대로) */
export const saveCsv = (name: string, text: string) => saveFile(name, text.startsWith("\ufeff") ? text : "\ufeff" + text, "text/csv;charset=utf-8");

/** 클립보드로 복사. 권한이 없는 임베디드 환경에서는 옛 방식으로 한 번 더 */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch {}
    document.body.removeChild(ta);
    return ok;
  }
}
