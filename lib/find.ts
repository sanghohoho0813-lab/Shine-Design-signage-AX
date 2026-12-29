/* ---------------------------------------------------------------------------
   AX 통합 검색 (v29) — 전화가 왔을 때 번호 끝 네 자리, 견적번호, 파트너 이름으로도 바로 찾게.
   프로젝트 · 거래처 · 견적서 · 발주 · 입찰 · 보관함을 한 번에 본다. 순수 함수.
--------------------------------------------------------------------------- */
import type { Project } from "./data";
import type { Client } from "./client";
import type { ResolvedBid } from "./bids";
import type { ResolvedOrder } from "./production";
import { shortDate, dayOf } from "./date";
import { orderHref, orderNo, orderTitle } from "./order";
import { sheetHref } from "./quote";
import { matchProject, matchText } from "./search";
import { openProject } from "./todo";

export interface Hit { id: string; group: string; title: string; sub?: string; href: string; tel?: string; more?: boolean }
const CAP = 6;

export function findAx(input: { projects: Project[]; archived: Project[]; clients: Client[]; orders: ResolvedOrder[]; bids: ResolvedBid[]; staff: boolean }, q: string): Hit[] {
  if (!q.trim()) return [];
  const out: Hit[] = [];
  const put = (group: string, xs: Hit[], cap = CAP) => out.push(...xs.slice(0, cap));
  const tel = (p: Project) => p.contact?.phone?.replace(/[^\d+]/g, "") || undefined;
  /* 발주처 이름이 맞는 것 → 사업명·담당·번호가 맞는 것 → 메모에서만 나온 것. 같은 급이면 진행 중인 것부터 */
  const ps = input.projects.map((p) => ({ p, m: matchProject(p, q) })).filter((x) => x.m)
    .map((x) => ({ ...x, r: (x.m !== "title" ? 4 : matchText(x.p.client, q) ? 0 : 2) + (x.p.stage === "완료" ? 1 : 0) })).sort((a, b) => a.r - b.r);
  put("프로젝트", ps.map(({ p, m }) => ({ id: "p" + p.id, group: "프로젝트", title: `${p.client} · ${p.name}`, sub: m !== "title" && m ? `기록: ${m.snippet}` : `${p.stage} · ${p.owner} · 납기 ${p.deadline}`, href: openProject(p.id), tel: tel(p) })), 8);
  if (ps.length > 8) out.push({ id: "p-more", group: "프로젝트", title: `프로젝트 ${ps.length}건 모두 보기`, href: `/ax/pipeline?q=${encodeURIComponent(q.trim())}`, more: true });
  // 프로젝트가 한 건뿐인 거래처는 위의 프로젝트와 같은 말이다
  put("거래처", input.clients.filter((c) => c.projects.length > 1 && matchText(c.name, q)).map((c) => ({ id: "cl" + c.key, group: "거래처", title: c.name, sub: `프로젝트 ${c.projects.length}건${c.active.length ? ` · 진행 중 ${c.active.length}` : ""}${c.lastAt ? ` · 마지막 기록 ${shortDate(c.lastAt)}` : ""}`, href: "/ax/clients", tel: c.contact?.phone?.replace(/[^\d+]/g, "") || undefined })));
  if (!input.staff) put("견적서", input.projects.flatMap((p) => (p.quotes ?? []).filter((x) => matchText([x.no, x.to, x.title, ...x.lines.map((l) => l.name)].join(" "), q)).map((x) => ({ p, x }))).sort((a, b) => (a.x.updatedAt < b.x.updatedAt ? 1 : -1))
    .map(({ p, x }) => ({ id: "q" + x.id, group: "견적서", title: `${x.to || p.client} · ${x.title || p.name}`, sub: `${x.no} · ${x.rev}차 · ${x.sent ? `${shortDate(x.sent.on)} 보냄` : "쓰는 중"}`, href: sheetHref(p.id, x.id) })));
  const nameOf = new Map([...input.projects, ...input.archived].map((p) => [p.id, p.client]));
  put("발주", input.orders.filter((o) => matchText([o.partner, o.item, orderNo(o), nameOf.get(o.projectId) ?? "", o.place ?? ""].join(" "), q)).map((o) => ({ id: "o" + o.id, group: "발주", title: `${o.partner} · ${o.item}`, sub: `${nameOf.get(o.projectId) ?? "프로젝트 미정"} · ${o.status} · 납기 ${o.due} · ${orderTitle(o)} ${orderNo(o)}`, href: orderHref(o.id) })));
  put("입찰", input.bids.filter((b) => matchText(`${b.institution} ${b.project}`, q)).map((b) => ({ id: "b" + b.id, group: "입찰", title: `${b.institution} · ${b.project}`, sub: `${b.record?.result ?? b.status} · 마감 ${b.deadline}`, href: "/ax/bids" })));
  put("보관함", input.archived.filter((p) => matchProject(p, q)).map((p) => ({ id: "a" + p.id, group: "보관함", title: `${p.client} · ${p.name}`, sub: `${p.archived?.reason ?? "보관"} · ${p.archived ? shortDate(dayOf(p.archived.at)) : ""}`, href: openProject(p.id) })));
  return out;
}
