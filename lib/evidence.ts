/* ---------------------------------------------------------------------------
   Evidence Log — 사람이 무엇을 했는지가 시간순으로 남는다 (v3.0 §9).
   화면(증빙 페이지)과 내보내기(CSV)가 같은 함수를 쓴다.
   v20: 원천은 lib/activity.ts 하나. 여기서는 증빙 유형만 붙인다.
   메모 본문은 증빙·CSV에 싣지 않는다 — 통화 내용에 개인정보가 섞일 수 있다.
--------------------------------------------------------------------------- */
import type { ActionLogItem, ActionRecord, BaselineSnapshot, BidRecord, Inquiry, WeeklyReview } from "./state";
import type { Project } from "./data";
import type { ResolvedOrder } from "./production";
import { actionActivity, baselineActivity, bidActivity, inquiryActivity, newestFirst, orderActivity, projectActivity, reviewActivity, type ActivityKind } from "./activity";

export type EvidenceType = "RESULT" | "ACTION" | "RISK" | "CUSTOMER" | "BASELINE" | "BID" | "SCHEDULE" | "ADOPTION";
export interface EvidenceItem {
  type: EvidenceType;
  at: string;
  note: string;
  by?: string;
}

export const EVIDENCE_TYPES: EvidenceType[] = ["BASELINE", "ADOPTION", "ACTION", "RESULT", "CUSTOMER", "BID", "SCHEDULE", "RISK"];

const TYPE_OF: Partial<Record<ActivityKind, EvidenceType>> = {
  create: "ACTION", stage: "ACTION", back: "RISK", done: "RESULT", deadline: "SCHEDULE", note: "ACTION", change: "ACTION", archive: "RISK", closeout: "RESULT", draft: "ACTION", quote: "RESULT", photo: "ACTION",
};

export function buildEvidence(input: {
  projects: Project[];
  orders: ResolvedOrder[];
  inquiries: Inquiry[];
  actionLog: ActionLogItem[];
  actionStates: Record<string, ActionRecord>;
  bidStates: Record<string, BidRecord>;
  bidName: (id: string) => string;
  baselines: BaselineSnapshot[];
  weeklyReviews?: WeeklyReview[];
  /** 직원 역할 — 견적·원가 변경 줄을 화면·CSV·복사에서 모두 뺀다 (v22) */
  hideMoney?: boolean;
}): EvidenceItem[] {
  const out: EvidenceItem[] = [];
  input.projects.forEach((p) =>
    projectActivity(p).forEach((a) => {
      if (input.hideMoney && a.money) return;
      const detail = a.kind === "note" || a.kind === "proof" ? "" : a.detail ? ` · ${a.detail}` : "";
      out.push({ type: TYPE_OF[a.kind] ?? "ACTION", at: a.at, by: a.by, note: `${p.client} ${a.kind === "note" ? `${a.title} 기록` : a.title}${detail}` });
    }),
  );
  orderActivity(input.orders).forEach((a) => out.push({ type: "ACTION", at: a.at, by: a.by, note: a.title }));
  // 입금·계산서·원가·Margin 할 일을 처리한 줄도 돈 이야기다 — 직원에게는 보이지 않는다 (v30)
  actionActivity(input.actionLog, input.actionStates).filter((a) => !(input.hideMoney && a.money)).forEach((a) =>
    out.push({ type: a.state === "done" ? "RESULT" : a.state === "skip" || a.state === "hold" ? "RISK" : "ACTION", at: a.at, by: a.by, note: `${a.title}${a.detail ? ` (${a.detail})` : ""}` }),
  );
  inquiryActivity(input.inquiries).forEach((a) => out.push({ type: "CUSTOMER", at: a.at, by: a.by, note: a.title }));
  reviewActivity(input.weeklyReviews ?? []).forEach((a) => out.push({ type: "ADOPTION", at: a.at, by: a.by, note: a.title }));
  baselineActivity(input.baselines, input.hideMoney).forEach((a) => out.push({ type: "BASELINE", at: a.at, note: a.title }));
  bidActivity(input.bidStates, input.bidName).forEach((a) => out.push({ type: "BID", at: a.at, by: a.by, note: `${a.title}${a.detail ? ` (${a.detail})` : ""}` }));
  return newestFirst(out);
}

/** 엑셀이 수식으로 실행하지 않게(= + - @ 로 시작하는 값) 앞에 작은따옴표를 붙인다 */
const csvCell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? "'" + v : v).replace(/"/g, '""')}"`;

/** Evidence Log + KPI 현재값을 CSV 텍스트로. 엑셀에서 한글이 깨지지 않게 BOM을 붙인다 */
export function evidenceCsv(items: EvidenceItem[], kpi: { name: string; value: string; stage: string }[]): string {
  const lines = ["\ufefftype,at,note,by"];
  items.forEach((e) => lines.push([e.type, e.at, e.note, e.by ?? ""].map(csvCell).join(",")));
  lines.push("");
  lines.push("kpi,value,stage");
  kpi.forEach((k) => lines.push([k.name, k.value, k.stage].map(csvCell).join(",")));
  return lines.join("\n");
}
