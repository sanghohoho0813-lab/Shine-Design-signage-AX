/* ---------------------------------------------------------------------------
   Event Tracking Ready (Platform v2.5 §0-9)

   실제 Analytics를 붙이기 전이라도 "어떤 고객 행동이 중요한가"를 코드로 고정한다.
   지금은 localStorage 링 버퍼(최근 200건)에 쌓고, 뒤에 GA4 / PostHog / Supabase
   이벤트 테이블로 sink만 바꾸면 된다. 모든 클릭을 추적하지 않는다 —
   Primary Conversion(문의)과 그 앞뒤 행동만 이름을 가진다.
--------------------------------------------------------------------------- */

export type EventName =
  | "view_home"
  | "view_portfolio_item"
  | "search_records"
  | "start_inquiry"
  | "submit_inquiry"
  | "view_inquiry_status"
  | "open_future_preview"
  | "ax_inquiry_status"
  | "ax_project_advance"
  | "ax_action_state"
  | "ax_project_update"
  | "ax_bid_update"
  | "ax_bid_create"
  | "ax_order_update"
  | "ax_deadline_change"
  | "ax_project_create"
  | "ax_data_mode"
  | "ax_pilot_start"
  | "ax_stage_back"
  | "ax_undo"
  | "ax_project_archive"
  | "ax_project_note"
  | "ax_closeout"
  | "ax_merge"
  | "ax_weekly_review"
  | "ax_quote_create"
  | "ax_quote_send"
  | "ax_quote_print"
  | "ax_photo_add"
  | "ax_quick_open"
  | "ax_calendar_export"
  | "ax_bill_plan"
  | "ax_proof_send"
  | "ax_proof_answer"
  | "ax_bill_paid"
  | "ax_photo_print"
  | "ax_order_print"
  | "ax_report_print"
  | "export_evidence"
  | "theme_change"
  | "demo_reset";

export interface TrackedEvent {
  name: EventName;
  at: string;
  props?: Record<string, string | number | boolean | undefined>;
}

const KEY = "shine-ax-events-v1";
const MAX = 200;
/** 외부 Analytics sink — 환경변수가 있으면 같은 이벤트를 beacon으로도 보낸다. 없으면 no-op */
const SINK = process.env.NEXT_PUBLIC_ANALYTICS_ENDPOINT;

export function track(name: EventName, props?: TrackedEvent["props"]) {
  if (typeof window === "undefined") return;
  try {
    const list: TrackedEvent[] = JSON.parse(localStorage.getItem(KEY) || "[]");
    list.push({ name, at: new Date().toISOString(), props });
    while (list.length > MAX) list.shift();
    localStorage.setItem(KEY, JSON.stringify(list));
    window.dispatchEvent(new Event("shine-events"));
    if (SINK && typeof navigator !== "undefined" && "sendBeacon" in navigator) {
      navigator.sendBeacon(SINK, JSON.stringify({ name, at: list[list.length - 1].at, props }));
    }
  } catch {}
}

export function readEvents(): TrackedEvent[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

export function clearEvents() {
  try {
    localStorage.removeItem(KEY);
    window.dispatchEvent(new Event("shine-events"));
  } catch {}
}

/** 이벤트 이름 → 사람이 읽는 설명 (설정 > 데이터에서 보여준다) */
export const EVENT_LABELS: Record<EventName, string> = {
  view_home: "홈 방문",
  view_portfolio_item: "포트폴리오 상세 열람",
  search_records: "수행 실적 검색",
  start_inquiry: "문의 시작",
  submit_inquiry: "문의 접수 (Primary Conversion)",
  view_inquiry_status: "문의 현황 확인",
  open_future_preview: "향후 확장 미리보기",
  ax_inquiry_status: "AX · 문의 응대 상태 변경",
  ax_project_advance: "AX · 프로젝트 단계 진행",
  ax_action_state: "AX · Action 상태 변경",
  ax_project_update: "AX · 원가·견적 실입력",
  ax_bid_update: "AX · 입찰 상태·결과 입력",
  ax_bid_create: "AX · 입찰 신규 등록",
  ax_order_update: "AX · 제작 발주 등록·상태 변경",
  ax_deadline_change: "AX · 납기 변경(사유)",
  ax_project_create: "AX · 프로젝트 직접 등록 / CSV 가져오기",
  ax_data_mode: "AX · 데이터 모드 전환(시연 ↔ 실데이터)",
  ax_pilot_start: "AX · PILOT 시작",
  ax_stage_back: "AX · 단계 되돌리기(사유)",
  ax_undo: "AX · 실행 취소 · 복원",
  ax_project_archive: "AX · 프로젝트 보관 · 삭제",
  ax_project_note: "AX · 프로젝트 기록 남기기",
  ax_closeout: "AX · 완료 증빙 확인",
  ax_merge: "AX · 팀 데이터 합치기",
  ax_weekly_review: "AX · 주간 점검 저장",
  ax_quote_create: "AX · 견적서 쓰기 시작",
  ax_quote_send: "AX · 견적서 보냄 기록",
  ax_quote_print: "AX · 견적서 인쇄·PDF",
  ax_photo_add: "AX · 현장 사진 올리기",
  ax_quick_open: "AX · 빠른 기록 열기",
  ax_calendar_export: "AX · 폰 캘린더에 넣기",
  ax_bill_plan: "AX · 받을 돈 나누기",
  ax_proof_send: "AX · 시안 보냄 기록",
  ax_proof_answer: "AX · 시안 답 기록",
  ax_bill_paid: "AX · 입금 기록",
  ax_photo_print: "AX · 사진대지 인쇄",
  ax_order_print: "AX · 발주서 인쇄",
  ax_report_print: "AX · PILOT 보고서 인쇄",
  export_evidence: "AX · Evidence Log 내보내기",
  theme_change: "테마 변경",
  demo_reset: "Demo Reset",
};
