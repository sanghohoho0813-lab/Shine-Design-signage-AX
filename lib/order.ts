/* ---------------------------------------------------------------------------
   발주서 (v25) — 파트너나 자체 공장에 넘기는 한 장. 순수 함수.
   고객 견적서의 품목을 가져올 때 단가는 가져오지 않는다 — 고객에게 받는 값이 파트너에게 새면 안 된다.
--------------------------------------------------------------------------- */
import type { ProductionOrder, Project } from "./data";
import { proofGate } from "./proof";
import { draftOf, filledLines, lastSent } from "./quote";

export const orderHref = (id: string) => `/ax/production/sheet?o=${encodeURIComponent(id)}`;
/** 우리 공장에 넘기는 일은 '발주'가 아니라 '제작 지시'다 */
export const isInHouse = (partner: string) => /공장|자체|사내|직영/.test(partner);
export const orderTitle = (o: Pick<ProductionOrder, "partner">) => (isInHouse(o.partner) ? "제작 지시서" : "발주서");
/** 발주번호 PO-260915-X7K2 — 발주일 + 발주 id 끝 네 자리. 따로 세지 않으니 기기끼리 겹치지 않는다 */
export const orderNo = (o: Pick<ProductionOrder, "id" | "orderDate">) => `PO-${/^\d{4}-/.test(o.orderDate) ? o.orderDate.slice(2).replace(/-/g, "") : "000000"}-${o.id.replace(/[^a-z0-9]/gi, "").slice(-4).toUpperCase()}`;

/** 우리가 직접 하는 일(설치비·디자인비 등)인지. '전시안내사인'에도 '시안'이, '채널간판 제작·설치'에도 '설치'가 들어 있다.
    ① 무언가를 '제작'하는 줄은 물건이다('시안 제작'처럼 디자인 일만 빼고)  ② '설치비'처럼 비용이 적혀 있거나  ③ 이름이 일의 이름으로 끝날 때만 우리 일로 본다.
    애매하면 싣는다 — 빠진 물건은 아무도 모르고 지나가지만, 더 실린 줄은 보고 지울 수 있다 */
export function isService(name: string): boolean {
  const n = name.replace(/\([^)]*\)|（[^）]*）/g, " ").replace(/^\s*((?:디자인|시안|도면)[\s·/,]*)+제작/, "디자인").trim();
  if (/제작|(?:비용|비|료)\s*(?:일체\s*)?포함/.test(n)) return false; // '외부 간판 설치비 포함'은 간판이다
  return /(?:설치|시공|운반|운송|배송|실측|철거|출장|디자인|시안|제안|도면|인건|장비|작업|공사)\s*(?:비용|비|료)(?=$|[\s·/,+&:-]|및)/.test(n)
    || /(?:운반|운송|배송|실측|철거|출장)(?:\s*(?:작업|공사))?$/.test(n)
    || /^(?:(?:현장|야간|주간|추가|디자인|시안|제안|도면|설치|시공|및|작업|공사)[\s·/,+&-]*)+$/.test(n);
}

/** 견적 품목 → 사양 글. 한 줄에 '품목 · 규격 · 수량'. 단가·금액은 절대 넣지 않는다.
    보낸 견적이 있으면 그것을 쓴다 — 쓰다 만 다음 차수의 수량으로 제작이 나가면 안 된다 */
export function linesFromQuote(p: Pick<Project, "quotes"> | undefined): { text: string; rev: number; draft: boolean; skipped: string[] } | null {
  const q = p ? lastSent(p) ?? draftOf(p) : null;
  if (!q) return null;
  const all = filledLines(q), mine = all.filter((l) => isService(l.name)).map((l) => l.name.trim());
  const text = all.filter((l) => !isService(l.name)).map((l) => [l.name.trim(), l.spec.trim(), `${l.qty.toLocaleString("ko-KR")}${l.unit}`].filter(Boolean).join(" · ")).join("\n");
  return text ? { text, rev: q.rev, draft: !q.sent, skipped: mine } : null;
}

export interface OrderSheet { title: string; no: string; site: string; rows: [string, string][]; detail: string[] }
/** 종이와 카톡 문구가 같은 자료를 쓴다. withCost가 꺼져 있으면 금액 줄이 아예 없다 */
export function orderSheet(o: ProductionOrder, p: Pick<Project, "client" | "name" | "owner" | "proofs"> | undefined, withCost: boolean): OrderSheet {
  const rows: [string, string][] = [["품목", o.item], ["납기", o.due]];
  if (o.place?.trim()) rows.push(["납품 장소", o.place.trim()]);
  if (o.installLink && o.installLink !== "미정") rows.push(["설치 일정", o.installLink]);
  const ok = proofGate(p).line; // 어느 시안으로 만드는지 — 종이와 카톡에 함께 적힌다 (v32)
  if (ok) rows.push(["승인 시안", ok]);
  if (withCost && o.cost > 0) rows.push(["제작비", `${o.cost.toLocaleString("ko-KR")}원 (부가세 별도)`]);
  if (p?.owner && p.owner !== "미배정") rows.push(["담당", p.owner]);
  return { title: orderTitle(o), no: orderNo(o), site: p ? `${p.client} ${p.name}` : "현장 미정", rows, detail: (o.detail ?? "").split("\n").map((x) => x.trim()).filter(Boolean) };
}
export function orderMessage(s: OrderSheet, o: Pick<ProductionOrder, "partner" | "memo">, company: { name: string; tel: string }): string {
  return [
    `[${s.title}] ${company.name}`,
    `${o.partner} 앞 · ${s.no}`,
    "",
    `현장: ${s.site}`,
    ...s.rows.map(([k, v]) => `${k}: ${v}`),
    ...(s.detail.length ? ["", "■ 사양", ...s.detail.map((d) => `- ${d}`)] : []),
    ...(o.memo?.trim() ? ["", "■ 전달 사항", o.memo.trim()] : []),
    "",
    `확인하셨으면 답장 부탁드립니다. 문의 ${company.tel}`,
  ].join("\n");
}
