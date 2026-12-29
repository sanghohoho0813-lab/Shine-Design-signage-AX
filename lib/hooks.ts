"use client";

/* ---------------------------------------------------------------------------
   데이터 모드를 반영한 입찰·발주 목록 (v19). 화면마다 resolveBids/resolveOrders를
   직접 부르지 않고 이 훅을 쓴다 — '실데이터만' 모드에서 시드가 한 화면이라도 새지 않게.
--------------------------------------------------------------------------- */
import { useMemo } from "react";
import { useApp } from "./store";
import { resolveBids } from "./bids";
import { resolveOrders } from "./production";
import { buildTodo } from "./todo";
import { localDate } from "./date";
import { dueReview } from "./weekly";
import { actionActivity, bidActivity, inquiryActivity, orderActivity, projectActivity, reviewActivity } from "./activity";

export function useBids() {
  const { customBids, bidChecks, bidStates, dataMode } = useApp();
  return useMemo(() => resolveBids(customBids, bidChecks, bidStates, dataMode === "demo"), [customBids, bidChecks, bidStates, dataMode]);
}

export function useOrders() {
  const { customOrders, orderStates, dataMode, archivedProjects } = useApp();
  return useMemo(() => {
    // 보관한 프로젝트의 발주는 함께 숨긴다 — 복원하면 다시 보인다 (v20)
    const hidden = new Set(archivedProjects.map((p) => p.id));
    return resolveOrders(customOrders, orderStates, dataMode === "demo").filter((o) => !hidden.has(o.projectId));
  }, [customOrders, orderStates, dataMode, archivedProjects]);
}

/** 화면에 보이는 입찰의 상태 기록만 — 낙찰률 KPI가 숨긴 시드 결과를 세지 않게 */
export function useVisibleBidStates() {
  const bids = useBids();
  const { bidStates } = useApp();
  return useMemo(() => Object.fromEntries(Object.entries(bidStates).filter(([id]) => bids.some((b) => b.id === id))), [bids, bidStates]);
}

/** 오늘(이 기기 시간대) YYYY-MM-DD */
export const todayIso = () => localDate();

/** 모든 활동 기록(보관한 건 포함) — 주간 점검·사용 현황·PILOT 조건이 같은 원천을 쓴다 (v21) */
export function useActivity() {
  const { projects, archivedProjects, inquiries, actionLog, actionStates, weeklyReviews } = useApp();
  const orders = useOrders();
  const bidStates = useVisibleBidStates();
  return useMemo(
    () => [
      ...[...projects, ...archivedProjects].flatMap(projectActivity),
      ...orderActivity(orders),
      ...inquiryActivity(inquiries),
      ...bidActivity(bidStates, (id) => id),
      ...actionActivity(actionLog, actionStates),
      ...reviewActivity(weeklyReviews),
    ],
    [projects, archivedProjects, orders, inquiries, bidStates, actionLog, actionStates, weeklyReviews],
  );
}

/** 오늘 할 일 — 대시보드와 주간 점검이 같은 목록을 본다 (v20) */
export function useTodo() {
  const { projects, inquiries, team, dataMode, lastBackupAt, pilotStartedAt, role, weeklyReviews } = useApp();
  const bids = useBids();
  const orders = useOrders();
  const today = localDate();
  return useMemo(
    () => {
      const all = buildTodo({ projects, inquiries, bids, orders, team, today, review: dataMode === "real" ? dueReview(weeklyReviews, pilotStartedAt, today) : null, backup: { real: dataMode === "real", lastBackupAt, since: pilotStartedAt } });
      // 견적·원가는 대표만 여는 화면이다 — 직원에게 열 수 없는 할 일을 주지 않는다
      return role === "staff" ? all.filter((t) => t.href !== "/ax/quotes") : all;
    },
    [projects, inquiries, bids, orders, team, today, dataMode, lastBackupAt, pilotStartedAt, role, weeklyReviews],
  );
}
