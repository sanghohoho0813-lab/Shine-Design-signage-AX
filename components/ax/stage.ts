import type { Stage } from "@/lib/data";

/** 단계 색 — 점·막대처럼 면으로 쓰는 색 */
export const STAGE_COLORS: Record<Stage, string> = {
  문의: "var(--ic-overview)",
  "현장·요구사항": "var(--ic-ops)",
  디자인: "var(--ic-crm)",
  견적: "var(--ic-sales)",
  승인: "var(--ic-ai)",
  제작: "var(--ic-partner)",
  설치: "var(--ic-risk)",
  완료: "var(--ic-evidence)",
};
/** 같은 색의 글자용 — 흰 바탕에서 4.5:1 이상 (v20) */
export const STAGE_INK: Record<Stage, string> = {
  문의: "var(--ink-overview)",
  "현장·요구사항": "var(--ink-ops)",
  디자인: "var(--ink-crm)",
  견적: "var(--ink-sales)",
  승인: "var(--ink-ai)",
  제작: "var(--ink-partner)",
  설치: "var(--ink-risk)",
  완료: "var(--ink-evidence)",
};
/** 의미색(--ic-*)을 글자용(--ink-*)으로. 그 밖의 색은 그대로 */
export const ink = (c: string) => c.replace(/--ic-/g, "--ink-");
