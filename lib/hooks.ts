"use client";

/* ---------------------------------------------------------------------------
   데이터 모드를 반영한 입찰·발주 목록 (v19). 화면마다 resolveBids/resolveOrders를
   직접 부르지 않고 이 훅을 쓴다 — '실데이터만' 모드에서 시드가 한 화면이라도 새지 않게.
--------------------------------------------------------------------------- */
import { useMemo } from "react";
import { useApp } from "./store";
import { resolveBids } from "./bids";
import { resolveOrders } from "./production";

export function useBids() {
  const { customBids, bidChecks, bidStates, dataMode } = useApp();
  return useMemo(() => resolveBids(customBids, bidChecks, bidStates, dataMode === "demo"), [customBids, bidChecks, bidStates, dataMode]);
}

export function useOrders() {
  const { customOrders, orderStates, dataMode } = useApp();
  return useMemo(() => resolveOrders(customOrders, orderStates, dataMode === "demo"), [customOrders, orderStates, dataMode]);
}

/** 화면에 보이는 입찰의 상태 기록만 — 낙찰률 KPI가 숨긴 시드 결과를 세지 않게 */
export function useVisibleBidStates() {
  const bids = useBids();
  const { bidStates } = useApp();
  return useMemo(() => Object.fromEntries(Object.entries(bidStates).filter(([id]) => bids.some((b) => b.id === id))), [bids, bidStates]);
}

/** 오늘(로컬) YYYY-MM-DD */
export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
