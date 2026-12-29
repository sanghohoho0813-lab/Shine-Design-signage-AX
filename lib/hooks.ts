"use client";

/* ---------------------------------------------------------------------------
   데이터 모드를 반영한 입찰·발주 목록 (v19). 화면마다 resolveBids/resolveOrders를
   직접 부르지 않고 이 훅을 쓴다 — '실데이터만' 모드에서 시드가 한 화면이라도 새지 않게.
--------------------------------------------------------------------------- */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "./store";
import { ARCHIVE_VOID, marginOf } from "./data";
import { kpiNow } from "./kpi";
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

/** 보관한 프로젝트의 발주까지 — 이력·증빙용. 치웠어도 있었던 일이다 (v22) */
export function useAllOrders() {
  const { customOrders, orderStates, dataMode } = useApp();
  return useMemo(() => resolveOrders(customOrders, orderStates, dataMode === "demo"), [customOrders, orderStates, dataMode]);
}

/** 일하는 화면용 — 보관한 프로젝트의 발주는 함께 숨긴다. 복원하면 다시 보인다 (v20) */
export function useOrders() {
  const all = useAllOrders();
  const { archivedProjects } = useApp();
  return useMemo(() => {
    const hidden = new Set(archivedProjects.map((p) => p.id));
    return hidden.size ? all.filter((o) => !hidden.has(o.projectId)) : all;
  }, [all, archivedProjects]);
}

/** 일하는 화면·KPI용 문의 — 보관한 건(중복·스팸)은 할 일·알림·전환율에서 뺀다 (v22) */
export function useInquiries() {
  const { inquiries, archivedProjects } = useApp();
  return useMemo(() => {
    const hidden = new Set(archivedProjects.map((p) => p.id));
    return hidden.size ? inquiries.filter((q) => !hidden.has("pi-" + q.id)) : inquiries;
  }, [inquiries, archivedProjects]);
}

/** Money KPI 현재값 — 화면마다 재료를 따로 고르면 같은 KPI가 다르게 나온다 (v23)
    전환율의 분모: 중복·오입력·스팸은 없던 일이지만, '다른 업체로 결정'은 놓친 문의다. 치웠다고 전환율이 오르면 안 된다 */
export function useKpiNow(): Record<string, string> {
  const { projects, archivedProjects, inquiries, team } = useApp();
  const bidStates = useVisibleBidStates();
  return useMemo(() => {
    const drop = new Set(archivedProjects.filter((p) => (ARCHIVE_VOID as readonly string[]).includes(p.archived?.reason ?? "")).map((p) => p.id));
    return kpiNow(projects, inquiries.filter((q) => !drop.has("pi-" + q.id)), marginOf as never, bidStates, team.length);
  }, [projects, archivedProjects, inquiries, bidStates, team]);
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
  const orders = useAllOrders();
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
  const inquiries = useInquiries();
  const { projects, team, dataMode, lastBackupAt, pilotStartedAt, role, weeklyReviews } = useApp();
  const bids = useBids();
  const orders = useOrders();
  const today = localDate();
  return useMemo(
    () => {
      const all = buildTodo({ projects, inquiries, bids, orders, team, today, review: dataMode === "real" ? dueReview(weeklyReviews, pilotStartedAt, today) : null, backup: { real: dataMode === "real", lastBackupAt, since: pilotStartedAt } });
      // 견적·원가는 대표만 여는 화면이다 — 직원에게 열 수 없는 할 일을 주지 않는다
      return role === "staff" ? all.filter((t) => !t.href.startsWith("/ax/quotes")) : all;
    },
    [projects, inquiries, bids, orders, team, today, dataMode, lastBackupAt, pilotStartedAt, role, weeklyReviews],
  );
}

/** 화면을 오갔다 돌아와도 필터가 남아 있게 — 창을 닫으면 잊는다. 저장이 막혀 있어도 동작한다 (v22) */
export function useSession(key: string, initial: string): [string, (v: string) => void];
export function useSession(key: string, initial: boolean): [boolean, (v: boolean) => void];
export function useSession<T extends string | boolean>(key: string, initial: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("shine-ui-" + key);
      if (raw !== null) { const x = JSON.parse(raw); if (typeof x === typeof initial) setV(x); }
    } catch {}
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = useCallback((x: T) => {
    setV(x);
    try { sessionStorage.setItem("shine-ui-" + key, JSON.stringify(x)); } catch {}
  }, [key]);
  return [v, set];
}
