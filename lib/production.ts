/* ---------------------------------------------------------------------------
   제작 발주 해석기 (v15) — 시드 발주 6건 + 직접 등록한 발주에 상태·검수 기록을
   덮어 씌운다. 시드 값은 기록이 없을 때만 쓴다.
--------------------------------------------------------------------------- */
import { seedProduction, SEED_PROJECT_IDS, type ProductionOrder } from "./data";
import type { OrderRecord } from "./store";

export interface ResolvedOrder extends ProductionOrder {
  custom: boolean;
  record?: OrderRecord;
}

export function resolveOrders(customOrders: ProductionOrder[], orderStates: Record<string, OrderRecord>, includeSeed = true): ResolvedOrder[] {
  const apply = (o: ProductionOrder, custom: boolean): ResolvedOrder => {
    const r = orderStates[o.id];
    return r ? { ...o, status: r.status, qc: r.qc, custom, record: r } : { ...o, custom };
  };
  // 실데이터 모드: 시드 발주와, 시연 중 시드 프로젝트에 붙인 발주를 함께 숨긴다
  const custom = includeSeed ? customOrders : customOrders.filter((o) => !SEED_PROJECT_IDS.has(o.projectId));
  return [...custom.map((o) => apply(o, true)), ...(includeSeed ? seedProduction : []).map((o) => apply(o, false))];
}

/** 파트너 요약 (v19) — 발주 데이터에서 계산한다. 예전의 납기준수율·부하는 지어낸 시연 값이라 뺐다 */
export function partnerSummary(orders: ResolvedOrder[], todayIso: string) {
  const m = new Map<string, { name: string; total: number; active: number; overdue: number }>();
  orders.forEach((o) => {
    const r = m.get(o.partner) ?? { name: o.partner, total: 0, active: 0, overdue: 0 };
    r.total++;
    const open = o.status !== "완료" && o.status !== "설치대기";
    if (open) r.active++;
    if (open && /^\d{4}-\d{2}-\d{2}$/.test(o.due) && o.due < todayIso) r.overdue++;
    m.set(o.partner, r);
  });
  return [...m.values()].sort((a, b) => b.active - a.active || b.total - a.total);
}

/** 상태 흐름 — 발주 전 → 제작중 → 검수대기 → 완료 → 설치대기 (되돌림은 사람이 직접) */
export const ORDER_FLOW: ProductionOrder["status"][] = ["발주 전", "제작중", "검수대기", "완료", "설치대기"];
export function nextOrderStatus(s: ProductionOrder["status"]) {
  const i = ORDER_FLOW.indexOf(s);
  return i >= 0 && i < ORDER_FLOW.length - 1 ? ORDER_FLOW[i + 1] : null;
}
