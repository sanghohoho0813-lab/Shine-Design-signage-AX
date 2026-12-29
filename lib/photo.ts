/* ---------------------------------------------------------------------------
   현장 사진 규칙 (v24) — 순수 함수. 사진 파일 자체는 lib/photoStore.ts(IndexedDB)에 있고,
   프로젝트에는 '언제·무슨 사진인지'만 남는다. 그래서 팀원 파일과 합쳐도 용량이 늘지 않고,
   사진이 없는 기기에서는 '찍은 기기에 있음'이라고 말할 수 있다.
--------------------------------------------------------------------------- */
import type { PhotoKind, Project, ProjectPhoto, Stage } from "./data";
import { PHOTO_KINDS } from "./data";
import { dayOf } from "./date";

/** 지금 단계에서 찍는 사진은 대개 이것 — 고르는 수고를 줄인다 */
export function kindForStage(stage: Stage): PhotoKind {
  if (stage === "완료") return "준공";
  if (stage === "설치") return "설치";
  if (stage === "제작" || stage === "승인") return "제작";
  return "현장";
}
const ORDER = new Map(PHOTO_KINDS.map((k, i) => [k, i]));
/** 현장 → 제작 → 설치 → 준공, 같은 종류 안에서는 찍은 순서 */
export const inOrder = (xs: ProjectPhoto[]) => [...xs].sort((a, b) => ORDER.get(a.kind)! - ORDER.get(b.kind)! || (a.taken < b.taken ? -1 : a.taken > b.taken ? 1 : 0));
export const photoCount = (p: Pick<Project, "photos">, kind?: PhotoKind) => (p.photos ?? []).filter((x) => !kind || x.kind === kind).length;

/** 파일의 시각이 말이 되면 찍은 때로 본다. 미래이거나 20년보다 오래됐으면 올린 때 */
export function takenAt(lastModified: number, now: number): string {
  const ok = lastModified > now - 20 * 365 * 86400000 && lastModified <= now + 60000;
  return new Date(ok ? lastModified : now).toISOString();
}

/** 긴 변을 max에 맞춘 크기. 작은 사진은 키우지 않는다 */
export function fitSize(w: number, h: number, max: number): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** 두 기기의 사진 목록을 합친다. 설명·종류는 나중에 고친 쪽, 지운 사진은 되살리지 않는다 */
export function mergePhotos(a: ProjectPhoto[] | undefined, b: ProjectPhoto[] | undefined, dead: string[] = []): ProjectPhoto[] | undefined {
  if (!a && !b) return undefined;
  const m = new Map((a ?? []).map((x) => [x.id, x]));
  for (const t of b ?? []) { const mine = m.get(t.id); if (!mine || (t.edited ?? "") > (mine.edited ?? "")) m.set(t.id, t); }
  const out = [...m.values()].filter((x) => !dead.includes(x.id)).sort((x, y) => (x.at < y.at ? -1 : x.at > y.at ? 1 : 0)); // 한 번에 올린 사진은 시각이 같다 — 올린 순서를 지킨다
  return out.length ? out : undefined;
}

const S = (v: unknown, d = "") => (typeof v === "string" ? v : d);
export function normalizePhoto(raw: unknown): ProjectPhoto | null {
  if (!raw || typeof raw !== "object") return null;
  const x = raw as Record<string, unknown>;
  const at = typeof x.at === "string" && !Number.isNaN(Date.parse(x.at)) ? x.at : null;
  if (typeof x.id !== "string" || !/^ph-[\w-]+$/.test(x.id) || !at) return null;
  const n = (v: unknown) => (Number(v) > 0 ? Math.round(Number(v)) : 1);
  return {
    id: x.id, at, taken: typeof x.taken === "string" && !Number.isNaN(Date.parse(x.taken)) ? x.taken : at,
    kind: (PHOTO_KINDS as string[]).includes(S(x.kind)) ? (x.kind as PhotoKind) : "현장",
    w: n(x.w), h: n(x.h),
    ...(S(x.caption) ? { caption: S(x.caption) } : {}), ...(S(x.by) ? { by: S(x.by) } : {}), ...(S(x.edited) ? { edited: S(x.edited) } : {}),
  };
}

/* ------------------------------ zip 안의 이름 ------------------------------ */
const safe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "이름 없음";
/** 앱 없이 열어도 알아볼 수 있는 이름: 사진/하남도서관_층별 안내사인/준공_2026-09-15_1층 로비 (ph-abc).jpg */
export const photoPath = (p: Pick<Project, "client" | "name">, x: ProjectPhoto) =>
  `사진/${safe(`${p.client}_${p.name}`)}/${x.kind}_${dayOf(x.taken)}${x.caption ? `_${safe(x.caption).slice(0, 40)}` : ""} (${x.id}).jpg`;
export const idFromPath = (name: string): string | null => /\((ph-[\w-]+)\)\.jpe?g$/i.exec(name)?.[1] ?? null;
export const DATA_FILE = "shine-ax-data.json";

/** 저장값·되돌리기 사본에서 아직 쓰는 사진 id. '지운 사진' 목록(deletedPhotos)은 쓰는 것이 아니다.
    못 읽는 사본에 적힌 id는 모두 쓰는 것으로 친다. 저장값 자체를 못 읽으면 null — 아무것도 치우지 않는다 */
export function photoRefs(state: string | null, copies: string[]): Set<string> | null {
  const out = new Set<string>();
  const collect = (raw: string) => {
    const v = JSON.parse(raw) as { projects?: { photos?: { id?: unknown }[] }[] };
    if (!Array.isArray(v.projects)) throw new Error("no projects");
    for (const p of v.projects) for (const x of p?.photos ?? []) if (typeof x?.id === "string") out.add(x.id);
  };
  if (!state) return null;
  try { collect(state); } catch { return null; }
  for (const c of copies) try { collect(c); } catch { for (const id of c.match(/ph-[\w-]+/g) ?? []) out.add(id); }
  return out;
}
const DAY = 86400000;
/** 치우기 계획 — 처음 '안 쓰는 것'으로 보인 때를 적어 두고(mark), 하루가 지나도 그대로면 지운다(drop).
    올린 날이 아니라 안 쓰게 된 날부터 센다. 다시 쓰이면 표시를 지운다(clear) */
export function sweepPlan(files: { id: string; gone?: number }[], refs: Set<string> | null, now: number): { mark: string[]; clear: string[]; drop: string[] } {
  const plan = { mark: [] as string[], clear: [] as string[], drop: [] as string[] };
  if (!refs) return plan;
  for (const f of files) {
    if (refs.has(f.id)) { if (f.gone) plan.clear.push(f.id); }
    else if (!f.gone) plan.mark.push(f.id);
    else if (now - f.gone > DAY) plan.drop.push(f.id);
  }
  return plan;
}

/** 사진대지 한 컷의 사진 높이(mm) — 가로 사진만 있는 쪽은 낮춰서 빈 띠를 줄이고, 세로 사진이 있으면 쪽을 넘지 않는 데까지 키운다 */
export function cutHeight(xs: Pick<ProjectPhoto, "w" | "h">[], per: number): number {
  // 설명 두 줄(약 12mm)과 두 줄짜리 사업명까지 들어가도 한 쪽을 넘지 않는 높이
  const width = per === 2 ? 183 : 89.5, max = per === 6 ? 60 : 99;
  const need = Math.max(...xs.map((x) => (width * x.h) / x.w), 40);
  return Math.round(Math.min(max, need));
}
/** 사진대지 한 장에 몇 컷씩 */
export function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}
