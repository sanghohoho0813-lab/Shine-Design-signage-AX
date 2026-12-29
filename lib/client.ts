/* ---------------------------------------------------------------------------
   거래처 (v26) — 프로젝트를 발주처 이름으로 묶어 본다. 새로 입력하는 것은 없다.
   이 회사의 매출은 같은 발주처의 여러 지점·여러 해 발주에서 되풀이된다(지명원 실적). 그런데 끝난 고객에게
   언제 다시 연락해야 하는지는 아무도 세고 있지 않았다. 순수 함수.
--------------------------------------------------------------------------- */
import { STAGES, isLost, isVoid, type Project } from "./data";
import { dayOf, daysBetween } from "./date";
import { lastTouched } from "./merge";
import { lastSent } from "./quote";

/** 마지막 완료 뒤 이만큼 조용하면 다시 연락할 때 */
export const RECALL_DAYS = 180;

/** ㈜·주식회사·띄어쓰기 차이는 같은 곳으로 본다. '하남시청'과 '하남시'처럼 뜻이 달라질 수 있는 것은 합치지 않는다 */
export const clientKey = (name: string) => name.replace(/㈜|\(주\)|（주）|주식회사|유한회사|\(유\)/g, "").replace(/[\s·.,\-_()]/g, "").toLowerCase();

/** 기관 이름을 안 적은 문의에 붙는 자리 이름 — 묶으면 서로 모르는 사람들이 한 거래처가 된다 */
const NO_NAME = new Set(["신규고객", "이름없음", "미정"].map((x) => x.toLowerCase()));
export const isNamed = (p: Pick<Project, "client">) => { const k = clientKey(p.client); return !!k && !NO_NAME.has(k); };

export interface Client {
  key: string;
  name: string;
  projects: Project[];
  active: Project[];
  done: Project[];
  /** 가장 최근에 적힌 연락처 */
  contact?: Project["contact"];
  /** 이 발주처와 관련해 마지막으로 무언가 기록된 날 */
  lastAt: string | null;
  lastDone: string | null;
  /** 승인까지 간 프로젝트의 견적금액 합(취소·무산된 일은 뺀다) — 대표 화면에서만 쓴다 */
  won: number;
  sent: number;
  /** 통화 기록을 남길 수 있는(보관하지 않은) 프로젝트 id — 없으면 할 일로 재촉하지 않는다. 전화해도 적을 곳이 없어 내일 또 뜬다 */
  note: string | null;
  /** 다시 연락할 때가 됐으면 마지막 기록 뒤 며칠째인지 */
  recall: number | null;
}

export function buildClients(projects: Project[], archived: Project[], today: string): Client[] {
  const live = new Set(projects.map((p) => p.id));
  const all = [...projects, ...archived.filter((p) => !isVoid(p))].filter(isNamed);
  const m = new Map<string, Project[]>();
  for (const p of all) { const k = clientKey(p.client); if (k) m.set(k, [...(m.get(k) ?? []), p]); }
  const WON = STAGES.indexOf("승인");
  return [...m].map(([key, ps]) => {
    const sorted = [...ps].sort((a, b) => (lastTouched(a) < lastTouched(b) ? 1 : -1));
    const active = sorted.filter((p) => p.stage !== "완료" && live.has(p.id));
    const done = sorted.filter((p) => p.stage === "완료");
    const doneAt = done.map((p) => [...(p.stageLog ?? [])].reverse().find((l) => l.stage === "완료")?.at).filter((x): x is string => !!x).sort().pop() ?? null;
    const last = sorted.map(lastTouched).filter(Boolean).sort().pop() ?? null;
    const quiet = last ? daysBetween(dayOf(last), today) : null;
    return {
      key, name: sorted[0].client, projects: sorted, active, done,
      contact: sorted.find((p) => p.contact?.phone || p.contact?.name)?.contact,
      lastAt: last ? dayOf(last) : null, lastDone: doneAt ? dayOf(doneAt) : null,
      won: ps.filter((p) => !isLost(p) && STAGES.indexOf(p.stage) >= WON).reduce((n, p) => n + p.budget, 0),
      sent: sorted.filter((p) => lastSent(p)).length,
      note: sorted.find((p) => live.has(p.id))?.id ?? null,
      // 진행 중인 일이 있으면 이미 연락하고 있다. 끝난 일이 하나는 있어야 '다시'다
      recall: !active.length && doneAt && quiet !== null && quiet >= RECALL_DAYS ? quiet : null,
    };
  }).sort((a, b) => b.active.length - a.active.length || ((a.lastAt ?? "") < (b.lastAt ?? "") ? 1 : -1));
}

/** 이름을 치는 중에 — 이미 있는 발주처면 그 연락처를 이어 쓸 수 있게 */
export const findClient = (clients: Client[], name: string) => { const k = clientKey(name); return k ? clients.find((c) => c.key === k) ?? null : null; };
/** 지명원 실적 중 이 발주처 이름이 그대로 들어간 것. 입찰 화면의 '비슷한 실적'(시청 → 하남이 들어간 모든 기관)과는 다르다 */
export const recordsOf = (name: string, groups: readonly { items: readonly string[] }[]) => { const k = clientKey(name); return k.length < 2 ? [] : groups.flatMap((g) => g.items.filter((x) => clientKey(x).includes(k))); };
export const months = (days: number) => (days >= 365 ? `${Math.floor(days / 365)}년${Math.floor((days % 365) / 30) ? ` ${Math.floor((days % 365) / 30)}개월` : ""}` : `${Math.floor(days / 30)}개월`);
export const newProjectHref = (c: Pick<Client, "name">) => `/ax/pipeline?new=1&client=${encodeURIComponent(c.name)}`;
