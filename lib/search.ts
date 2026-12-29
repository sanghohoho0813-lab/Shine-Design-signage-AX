/* ---------------------------------------------------------------------------
   검색 (v22) — 프로젝트 목록과 ⌘K가 같은 규칙을 쓴다.
   띄어쓰기를 무시하고, 여러 낱말은 모두 들어 있어야 하고, 초성(ㅎㄴㅅ)으로도 찾는다.
--------------------------------------------------------------------------- */
import type { Project } from "./data";

const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const flat = (s: string) => s.toLowerCase().replace(/[\s·\-_/(),.]/g, "");
/** 하남시 → ㅎㄴㅅ (한글이 아니면 그대로) */
export function chosung(s: string): string {
  let out = "";
  for (const c of s) {
    const n = c.charCodeAt(0) - 0xac00;
    out += n >= 0 && n < 11172 ? CHO[Math.floor(n / 588)] : c;
  }
  return out;
}
const onlyCho = (q: string) => /^[ㄱ-ㅎ]+$/.test(q);

export function matchText(text: string, query: string): boolean {
  const terms = query.trim().split(/\s+/).map(flat).filter(Boolean);
  if (!terms.length) return true;
  const t = flat(text);
  const c = terms.some(onlyCho) ? chosung(t) : "";
  return terms.every((q) => t.includes(q) || (onlyCho(q) && c.includes(q)));
}

/** 찾은 곳 — 제목 쪽이면 "title", 메모에서만 나오면 그 메모 한 조각. 없으면 null */
export function matchProject(p: Project, query: string): "title" | { snippet: string } | null {
  if (!query.trim()) return "title";
  if (matchText([p.client, p.name, p.category, p.owner, p.contact?.name ?? "", p.contact?.phone ?? "", ...(p.quotes ?? []).map((q) => q.no)].join(" "), query)) return "title";
  // 메모는 초성으로 찾지 않는다 — 긴 글에서는 아무거나 걸린다
  const terms = query.trim().split(/\s+/).map(flat).filter(Boolean);
  if (terms.some(onlyCho)) return null;
  const hit = [...(p.notes ?? [])].reverse().find((n) => terms.every((q) => flat(n.text).includes(q))) ?? null;
  const text = hit?.text ?? (terms.every((q) => flat(p.riskNote ?? "").includes(q)) ? p.riskNote! : null);
  if (!text) return null;
  const first = query.trim().split(/\s+/)[0].toLowerCase();
  const i = Math.max(0, text.toLowerCase().indexOf(first));
  const from = Math.max(0, i - 12);
  return { snippet: (from ? "…" : "") + text.slice(from, i + 40).replace(/\s+/g, " ") + (text.length > i + 40 ? "…" : "") };
}
