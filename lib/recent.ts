/* 최근에 연 프로젝트 (v29) — 이 기기에서만. '빠른 기록'과 검색이 맨 위에 보여 준다 */
import type { Project } from "./data";
import { lastTouched } from "./merge";

const KEY = "shine-ax-recent-v1", MAX = 12;
export function readRecent(): string[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, MAX) : []; } catch { return []; }
}
export function pushRecent(id: string) { try { localStorage.setItem(KEY, JSON.stringify([id, ...readRecent().filter((x) => x !== id)].slice(0, MAX))); } catch {} }
/** 연 순서대로, 모자라면 요즘 움직인 진행 중인 건으로 채운다 */
export function recentProjects(projects: Project[], ids: string[], n = 6): Project[] {
  const by = new Map(projects.map((p) => [p.id, p]));
  const first = ids.map((id) => by.get(id)).filter((p): p is Project => !!p).slice(0, n), had = new Set(first.map((p) => p.id));
  return [...first, ...projects.filter((p) => !had.has(p.id) && p.stage !== "완료").sort((a, b) => (lastTouched(a) < lastTouched(b) ? 1 : -1)).slice(0, n - first.length)];
}
