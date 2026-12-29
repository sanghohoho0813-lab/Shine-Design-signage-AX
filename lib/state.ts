/* ---------------------------------------------------------------------------
   저장 형식 (v20) — 브라우저에 남는 모든 것의 모양·기본값·정규화가 이 파일 하나에 있다.

   예전에는 같은 필드 목록이 읽기·쓰기·내보내기·가져오기·초기화에 다섯 번 적혀 있었다.
   필드를 하나 더할 때 한 곳만 빠뜨려도 백업에서 그 데이터가 조용히 사라지는 구조였다.
   지금은 normalizeState가 유일한 입구다: 저장값·백업 파일·다른 탭·팀원 파일이 모두 여기를 지난다.

   원칙: 키는 바꾸지 않는다. 필드는 더하기만 한다. 모르는 값은 기본값으로, 깨진 행은 살릴 수 있는 만큼 살린다.
   React·브라우저 API를 쓰지 않는다 — qa/unit.mjs가 그대로 불러 검사한다.
--------------------------------------------------------------------------- */
import { isDate } from "./date";
import { seedProjects, SEED_AT, STAGES, DEFAULT_TEAM, isSeedProjectId, type Bill, type Project, type ProductionOrder, type ProductionStatus, type ProjectNote, type ProjectPhoto, type Proof, type Quote, type Risk, type Stage } from "./data";
import { normalizePhoto } from "./photo";
import { normalizeQuote } from "./quote";
import { normalizeBill } from "./bill";
import { normalizeProof } from "./proof";

/* -------------------------------- Theme ---------------------------------- */
/* Unified v3.0 Q-1 — Canonical 팔레트에서 고른 7종. 01은 브랜드 시드(Onyx Gold를
   샤인 골드로 미세조정)이고 나머지 6종은 표준 팔레트 그대로다.
   v16에서 Burgundy Slate·Plum Indigo를 뺐다 — 공공 발주처 화면에서 와인·자주 계열이
   사인 시안 색과 부딪혀 실제로 고르지 않는 색이었다. 저장값은 아래 맵으로 살린다. */
export const THEMES = [
  { id: "shine", name: "Shine Graphite Gold", seed: "Onyx Gold 기반 브랜드 시드", shell: "#16181d", accent: "#c4a15f" },
  { id: "navy-blue", name: "Deep Navy Blue", seed: "Canonical 01", shell: "#0b1830", accent: "#17a889" },
  { id: "navy-gold", name: "Navy Gold", seed: "Canonical 02", shell: "#111a2d", accent: "#d0a84b" },
  { id: "emerald-gold", name: "Emerald Gold", seed: "Canonical 03", shell: "#11332b", accent: "#b4862a" },
  { id: "forest-sage", name: "Forest Sage", seed: "Canonical 04", shell: "#17352c", accent: "#a58e4d" },
  { id: "deep-teal", name: "Deep Teal", seed: "Canonical 05", shell: "#08323a", accent: "#d2704c" },
  { id: "steel-platinum", name: "Steel Platinum", seed: "Canonical 09", shell: "#24303b", accent: "#4c9aaa" },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

/** 삭제·개명된 테마 id → 가장 가까운 현재 id. 저장값을 잃지 않는다.
    v1~v11 짧은 id와 v16에서 뺀 2종을 함께 받는다. */
const LEGACY_THEME: Record<string, ThemeId> = {
  navy: "navy-gold",
  teal: "deep-teal",
  forest: "forest-sage",
  copper: "steel-platinum",
  // v16 제거 — 어두운 셸 + 따뜻한 강조는 shine, 어두운 셸 + 차가운 강조는 navy-blue로
  burgundy: "shine",
  "burgundy-slate": "shine",
  indigo: "navy-blue",
  "plum-indigo": "navy-blue",
};
export function normalizeTheme(id: unknown): ThemeId {
  if (typeof id !== "string") return "shine";
  if ((THEMES as readonly { id: string }[]).some((t) => t.id === id)) return id as ThemeId;
  return LEGACY_THEME[id] ?? "shine";
}

/* --------------------------------- Role ---------------------------------- */
export type Role = "ceo" | "staff" | "customer";
export const ROLE_LABELS: Record<Role, string> = { ceo: "대표", staff: "직원", customer: "고객" };

/* 기본 크기를 다시 1.1배 상향(1.1 → 1.22). 단계 간 차이도 뚜렷하게 벌린다. */
export type FontScale = "md" | "lg" | "xl";
export const FONT_SCALES: Record<FontScale, number> = { md: 1.22, lg: 1.45, xl: 1.7 };

/* -------------------------------- Inquiry -------------------------------- */
export interface Inquiry {
  id: string;
  clientType: string;
  projectType: string;
  status: string;
  location: string;
  schedule: string;
  budget: string;
  sites: string;
  name: string;
  org: string;
  phone: string;
  createdAt: string;
  axStatus: "접수" | "검토중" | "상담예약";
  /** 상태가 바뀐 시각 — 고객 문의 현황 타임라인에 쓴다 */
  statusLog?: { status: Inquiry["axStatus"]; at: string; by?: string }[];
}

/* ---------------------------- Action Lifecycle --------------------------- */
/* v3.0 §22 — 추천은 보여주고 끝나지 않는다. 확인 → 실행중 → 완료 / 보류 / 무시(사유) */
export type ActionState = "todo" | "confirmed" | "doing" | "done" | "hold" | "skip";
export const ACTION_LABELS: Record<ActionState, string> = {
  todo: "추천됨",
  confirmed: "확인",
  doing: "실행중",
  done: "완료",
  hold: "보류",
  skip: "무시",
};
export interface ActionRecord {
  state: ActionState;
  reason?: string;
  at: string; // ISO
}
/** v20 — 처리할 때마다 한 줄씩 쌓인다. actionStates는 '지금 상태' 하나만 남아서
    같은 할 일을 매주 처리하면 지난주 기록이 사라졌다 */
export interface ActionLogItem {
  id: string;
  label?: string;
  state: ActionState;
  reason?: string;
  at: string;
  by?: string;
}

/* ------------------------- Delivery Stage / Baseline ---------------------- */
/* v3.0 §15 — DEMO → PILOT → PRODUCTION. 단계는 '선언'이며 화면 라벨과 KPI 표시 규칙을 바꾼다.
   Demo 값으로 개선율을 계산하지 않도록 DEMO 단계에서는 Baseline 대비 변화를 숨긴다. */
export type DeliveryStage = "DEMO" | "PILOT" | "PRODUCTION";
export const STAGE_LABELS: Record<DeliveryStage, string> = {
  DEMO: "DEMO — 시연 데이터",
  PILOT: "PILOT — 실데이터 일부 · 현장 실증",
  PRODUCTION: "PRODUCTION — 실제 업무 사용",
};
export const NOTE_KEYS = ["good", "bad", "next"] as const;
export type NoteKey = (typeof NOTE_KEYS)[number];
export type ReportNote = Record<NoteKey, string> & { at?: Partial<Record<NoteKey, string>> };

export interface BaselineSnapshot {
  at: string;
  stage: DeliveryStage;
  values: Record<string, string>;
  note?: string;
}

/* ------------------------------- Bid Record ------------------------------ */
/* v14 — 입찰은 시드(seedBids)가 고정 자료이고, 상태·결과만 여기 쌓인다.
   결과(낙찰/유찰/미참여)가 입력돼야 '낙찰률' KPI가 "—"에서 숫자가 된다. */
export type BidStatus = "발굴" | "검토" | "준비" | "제출" | "결과대기";
export const BID_STATUSES: BidStatus[] = ["발굴", "검토", "준비", "제출", "결과대기"];
export type BidResult = "낙찰" | "유찰" | "미참여";
export interface BidRecord {
  status: BidStatus;
  result?: BidResult;
  resultAt?: string;
  note?: string;
  log: { status: BidStatus | BidResult; at: string; by?: string }[];
}

/* v15 — 사람이 직접 등록하는 입찰. 시드와 같은 모양이되 체크리스트는 bidChecks로 따로 둔다 */
export interface CustomBid {
  id: string;
  institution: string;
  project: string;
  deadline: string;
  amount: number;
  status: BidStatus;
  createdAt: string;
}
/* v15 — 제작 발주 상태·검수 기록 (시드 발주 6건 + 신규 발주) */
export interface OrderRecord {
  status: ProductionStatus;
  qc: "완료" | "대기" | "-";
  at: string;
  log: { status: string; at: string; by?: string }[];
}

/* v19 — 데이터 모드. demo: 시연 시드 포함 / real: 시드를 숨기고 사람이 넣은 기록만 (지우지 않는다) */
export type DataMode = "demo" | "real";

/** 저장 형식 버전 — 앞으로의 마이그레이션 기준점. 키는 바꾸지 않는다.
    v3: bidStates · readAlerts / v4: customBids · bidChecks · customOrders · orderStates
    v5: team · dataMode · pilotStartedAt
    v6: actionLog · me · lastBackupAt · deletedIds + Project의 기록·연락처·보관·증빙 필드
    v7: weeklyReviews
    v8: Project.quotes · deletedQuotes
    v9: Project.photos · deletedPhotos
    v10: reportNote (없으면 기본값)
    v11: ProjectNote.due · done · dueAt (전부 선택)
    v12: Project.bills · deletedBills
    v13: Project.proofs · deletedProofs, 사진 종류 '시안'
    v14: Bill.plan · from · whole
    v15: Bill.amountAt · paidAt · issuedAt(전부 선택), 지운 표시에 '지울 때 본 시각'(lib/tomb.ts) */
export const SCHEMA_VERSION = 15;

/* v21 — 주간 점검 한 번. 그 주의 숫자를 함께 고정한다: 지난주의 '지금 상태'는 나중에 다시 계산할 수 없다 */
export interface WeeklyReview {
  /** 그 주의 월요일 YYYY-MM-DD */
  week: string;
  at: string;
  by?: string;
  decision: string;
  stage: DeliveryStage;
  /** 사용일 수 · 할 일 확인률(%) · 처리 건수 등 */
  use: { days: number; handled: number; rate: number | null; notes: number };
  /** Money KPI 5개의 그 시점 값 */
  values: Record<string, string>;
}

export interface PersistedState {
  theme: ThemeId;
  fontScale: FontScale;
  role: Role;
  reducedMotion: boolean;
  projects: Project[];
  inquiries: Inquiry[];
  actionStates: Record<string, ActionRecord>;
  actionLog: ActionLogItem[];
  axOwner: string;
  updatedAt: string | null;
  deliveryStage: DeliveryStage;
  baselines: BaselineSnapshot[];
  bidStates: Record<string, BidRecord>;
  readAlerts: string[];
  customBids: CustomBid[];
  bidChecks: Record<string, Record<string, boolean>>;
  customOrders: ProductionOrder[];
  orderStates: Record<string, OrderRecord>;
  team: string[];
  dataMode: DataMode;
  pilotStartedAt: string | null;
  /** 이 기기를 지금 쓰는 사람 — 기록에 이름을 남긴다. 로그인이 아니라 자기 신고 */
  me: string | null;
  /** 마지막으로 백업 파일을 내려받은 시각 */
  lastBackupAt: string | null;
  /** v21 — 주간 점검 기록, 주마다 하나 */
  weeklyReviews: WeeklyReview[];
  /** 완전히 지운 프로젝트 id — 팀원 파일과 합칠 때 되살아나지 않게 */
  deletedIds: string[];
  /** v28 — PILOT 보고서에 사람이 적는 세 줄 */
  /** at: 칸마다 마지막으로 고친 시각 — 다른 일로 저장된 상대 파일이 내가 고친 글을 되돌리지 않게 */
  reportNote: ReportNote;
}

export function defaultState(): PersistedState {
  return {
    theme: "shine",
    fontScale: "md",
    role: "ceo",
    reducedMotion: false,
    projects: seedProjects,
    inquiries: [],
    actionStates: {},
    actionLog: [],
    axOwner: "권유진",
    updatedAt: null,
    deliveryStage: "DEMO",
    baselines: [],
    bidStates: {},
    readAlerts: [],
    customBids: [],
    bidChecks: {},
    customOrders: [],
    orderStates: {},
    team: DEFAULT_TEAM,
    dataMode: "demo",
    pilotStartedAt: null,
    me: null,
    lastBackupAt: null,
    weeklyReviews: [],
    deletedIds: [],
    reportNote: { good: "", bad: "", next: "" },
  };
}

/* ------------------------------- normalize ------------------------------- */
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
const iso = (v: unknown): string | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);
const rows = <T extends object>(v: unknown, need: (x: Obj) => boolean): T[] => (Array.isArray(v) ? (v.filter((x) => isObj(x) && need(x)) as T[]) : []);
const hasId = (x: Obj) => typeof x.id === "string" && x.id !== "";
const hasAt = (x: Obj) => typeof x.at === "string";
const recs = <T extends object>(v: unknown, need: (x: Obj) => boolean): Record<string, T> =>
  isObj(v) ? (Object.fromEntries(Object.entries(v).filter(([, x]) => isObj(x) && need(x as Obj))) as Record<string, T>) : {};

/** 프로젝트 한 건 — 화면이 기대하는 필드가 빠져 있어도 죽지 않게 채운다. 모르는 필드는 그대로 둔다 */
/** 다시 볼 날(v29) — 날짜가 아니면 날짜 칸만 버린다. 기록은 남는다 */
function normalizeNote(n: ProjectNote): ProjectNote {
  const { due, done, dueAt, ...rest } = n;
  return { ...rest, ...(typeof due === "string" && isDate(due) ? { due } : {}), ...(done === true ? { done } : {}), ...(iso(dueAt) ? { dueAt } : {}) };
}

export function normalizeProject(raw: unknown): Project | null {
  if (!isObj(raw) || !hasId(raw)) return null;
  const p = raw as unknown as Project;
  const budget = Number(p.budget);
  const out: Project = {
    ...p,
    client: str(p.client, "") || "이름 없음",
    name: str(p.name, "") || "이름 없는 프로젝트",
    category: str(p.category, "") || "미분류",
    stage: (STAGES as readonly string[]).includes(p.stage) ? p.stage : ("문의" as Stage),
    deadline: str(p.deadline, "") || "미정",
    budget: Number.isFinite(budget) && budget > 0 ? budget : 0,
    owner: str(p.owner, "") || "미배정",
    risk: (["높음", "보통", "낮음"] as Risk[]).includes(p.risk) ? p.risk : "낮음",
  };
  if (p.costs !== undefined) {
    if (isObj(p.costs)) {
      const c = p.costs as unknown as Record<string, unknown>;
      const n = (k: string) => { const v = Number(c[k]); return Number.isFinite(v) && v > 0 ? v : 0; };
      out.costs = { design: n("design"), material: n("material"), oem: n("oem"), direct: n("direct"), transport: n("transport"), install: n("install"), etc: n("etc") };
    } else delete out.costs;
  }
  for (const k of ["stageLog", "deadlineLog", "notes", "changeLog"] as const) {
    if (p[k] === undefined) continue;
    const list = k === "notes" ? (rows<ProjectNote>(p[k], hasAt).map(normalizeNote) as never[]) : rows<never>(p[k], hasAt);
    if (list.length) (out as unknown as Obj)[k] = list;
    else delete (out as unknown as Obj)[k];
  }
  if (p.quotes !== undefined) {
    const list = Array.isArray(p.quotes) ? p.quotes.map(normalizeQuote).filter((q): q is Quote => !!q) : [];
    if (list.length) out.quotes = list;
    else delete out.quotes;
  }
  if (p.bills !== undefined) {
    const list = Array.isArray(p.bills) ? p.bills.map(normalizeBill).filter((b): b is Bill => !!b) : [];
    if (list.length) out.bills = list;
    else delete out.bills;
  }
  if (p.proofs !== undefined) {
    const list = Array.isArray(p.proofs) ? p.proofs.map(normalizeProof).filter((x): x is Proof => !!x) : [];
    if (list.length) out.proofs = list;
    else delete out.proofs;
  }
  if (p.photos !== undefined) {
    const list = Array.isArray(p.photos) ? p.photos.map(normalizePhoto).filter((x): x is ProjectPhoto => !!x) : [];
    if (list.length) out.photos = list;
    else delete out.photos;
  }
  if (p.archived !== undefined && !(isObj(p.archived) && hasAt(p.archived))) delete out.archived;
  if (p.closeout !== undefined && !isObj(p.closeout)) delete out.closeout;
  if (p.contact !== undefined && !isObj(p.contact)) delete out.contact;
  return out;
}

/** 시연 시드는 저장된 뒤에도 오늘 기준 날짜를 유지한다. 예전에는 처음 연 날의 날짜가 저장돼
    몇 달 뒤 다시 열면 시연 프로젝트가 전부 '납기 지남'이 됐다. 사람이 납기를 바꾼 시드는 건드리지 않는다. */
function refreshSeed(p: Project): Project {
  const seed = seedProjects.find((s) => s.id === p.id);
  if (!seed) return p;
  const next = { ...p };
  if (!p.deadlineLog?.length) next.deadline = seed.deadline;
  if (!p.closeout && seed.closeout && p.stage === "완료" && !p.stageLog?.length) next.closeout = seed.closeout;
  // v34 — 받을 돈·시안 예시도 같은 규칙. 사람이 한 줄이라도 고치거나 지웠으면 그대로 둔다.
  // 예시가 생기기 전에 저장된 시연 프로젝트는, 단계·금액이 처음 그대로일 때만 채운다
  const asBorn = !p.archived && !p.stageLog?.length && !p.quotes?.length && p.stage === seed.stage && p.budget === seed.budget && p.name === seed.name && p.client === seed.client;
  const fresh = (mine: { id: string; at: string }[] | undefined, born: { id: string }[] | undefined, gone: string[] | undefined) =>
    !!born && !gone?.length && (mine?.length ? mine.length === born.length && mine.every((x) => x.at === SEED_AT && born.some((y) => y.id === x.id)) : asBorn);
  if (fresh(p.bills, seed.bills, p.deletedBills)) next.bills = seed.bills;
  if (fresh(p.proofs, seed.proofs, p.deletedProofs)) next.proofs = seed.proofs;
  return next;
}

/* 발주·입찰·문의·기록도 프로젝트와 같은 규칙으로 채운다 (v25). 전에는 id만 확인해서, 칸이 하나 빠진 발주가
   섞이면 제작 화면 전체가 열리지 않았다 */
const money = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const oneOf = <T extends string>(v: unknown, all: readonly T[], d: T): T => ((all as readonly string[]).includes(v as string) ? (v as T) : d);
const ORDER_STATUS: ProductionStatus[] = ["발주 전", "제작중", "검수대기", "완료", "설치대기"];
const QC: OrderRecord["qc"][] = ["완료", "대기", "-"];
export function normalizeOrder(x: Obj): ProductionOrder {
  const o = x as unknown as ProductionOrder;
  return { ...o, projectId: str(o.projectId, ""), item: str(o.item, "") || "품목 없음", partner: str(o.partner, "") || "파트너 미정", orderDate: str(o.orderDate, "") || "-", due: str(o.due, "") || "미정", cost: money(o.cost), status: oneOf(o.status, ORDER_STATUS, "발주 전"), qc: oneOf(o.qc, QC, "-"), installLink: str(o.installLink, "") || "미정" };
}
export function normalizeBid(x: Obj): CustomBid {
  const b = x as unknown as CustomBid;
  return { ...b, institution: str(b.institution, "") || "기관 미정", project: str(b.project, "") || "이름 없는 입찰", deadline: str(b.deadline, "") || "미정", amount: money(b.amount), status: oneOf(b.status, BID_STATUSES, "발굴"), createdAt: iso(b.createdAt) ?? "2026-01-01T00:00:00.000Z" };
}
export function normalizeInquiry(x: Obj): Inquiry {
  const q = x as unknown as Inquiry;
  const s = (k: keyof Inquiry) => str(q[k], "");
  const log = rows<NonNullable<Inquiry["statusLog"]>[number]>(q.statusLog, (l) => hasAt(l) && typeof l.status === "string");
  const { statusLog: _l, ...rest } = q; void _l;
  return { ...rest, clientType: s("clientType") || "기타", projectType: s("projectType") || "기타", status: s("status"), location: s("location"), schedule: s("schedule"), budget: s("budget"), sites: s("sites"), name: s("name"), org: s("org"), phone: s("phone"), createdAt: s("createdAt") || "2026-01-01", axStatus: oneOf(q.axStatus, ["접수", "검토중", "상담예약"] as const, "접수"), ...(log.length ? { statusLog: log } : {}) };
}
const logRows = (v: unknown) => rows<{ status: string; at: string; by?: string }>(v, (l) => hasAt(l) && typeof l.status === "string");

function noteOf(n: Record<string, unknown>): ReportNote {
  const at = isObj(n.at) ? Object.fromEntries(NOTE_KEYS.flatMap((k) => { const v = iso((n.at as Record<string, unknown>)[k]); return v ? [[k, v]] : []; })) : {};
  return { good: str(n.good, ""), bad: str(n.bad, ""), next: str(n.next, ""), ...(Object.keys(at).length ? { at } : {}) };
}

/** 저장값·백업·다른 탭의 내용을 현재 형식으로. 객체가 아니면 null */
export function normalizeState(raw: unknown): PersistedState | null {
  if (!isObj(raw)) return null;
  const d = defaultState();
  const s = raw;
  const team = Array.isArray(s.team) ? Array.from(new Set(s.team.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()))) : [];
  // actionStates가 있으면 그대로, 없고 옛 doneActions만 있으면 완료 상태로 변환
  let actionStates = recs<ActionRecord>(s.actionStates, (x) => typeof x.state === "string" && (x.state as string) in ACTION_LABELS);
  if (!isObj(s.actionStates) && Array.isArray(s.doneActions)) {
    const at = new Date().toISOString();
    actionStates = Object.fromEntries(s.doneActions.filter((id): id is string => typeof id === "string").map((id) => [id, { state: "done" as const, at }]));
  }
  const seen = new Set<string>();
  const projects = Array.isArray(s.projects)
    ? s.projects.map(normalizeProject).filter((p): p is Project => {
        if (!p || seen.has(p.id)) return false; // 같은 id가 두 번 있으면 React key가 겹친다
        seen.add(p.id);
        return true;
      }).map(refreshSeed)
    : d.projects;
  return {
    theme: normalizeTheme(s.theme),
    fontScale: typeof s.fontScale === "string" && s.fontScale in FONT_SCALES ? (s.fontScale as FontScale) : d.fontScale,
    role: s.role === "ceo" || s.role === "staff" || s.role === "customer" ? s.role : d.role,
    reducedMotion: s.reducedMotion === true,
    projects,
    inquiries: rows<Obj>(s.inquiries, hasId).map(normalizeInquiry),
    actionStates,
    actionLog: rows<ActionLogItem>(s.actionLog, (x) => hasId(x) && hasAt(x) && typeof x.state === "string" && (x.state as string) in ACTION_LABELS),
    axOwner: typeof s.axOwner === "string" && s.axOwner.trim() ? s.axOwner : d.axOwner,
    updatedAt: iso(s.updatedAt),
    deliveryStage: s.deliveryStage === "PILOT" || s.deliveryStage === "PRODUCTION" ? s.deliveryStage : "DEMO",
    baselines: rows<BaselineSnapshot>(s.baselines, (x) => hasAt(x) && isObj(x.values)),
    bidStates: Object.fromEntries(Object.entries(recs<BidRecord>(s.bidStates, (x) => BID_STATUSES.includes(x.status as BidStatus) && Array.isArray(x.log))).map(([k, r]) => [k, { ...r, log: logRows(r.log) as BidRecord["log"] }])),
    readAlerts: Array.isArray(s.readAlerts) ? s.readAlerts.filter((k): k is string => typeof k === "string") : [],
    customBids: rows<Obj>(s.customBids, hasId).map(normalizeBid),
    bidChecks: recs<Record<string, boolean>>(s.bidChecks, () => true),
    customOrders: rows<Obj>(s.customOrders, hasId).map(normalizeOrder),
    orderStates: Object.fromEntries(Object.entries(recs<OrderRecord>(s.orderStates, (x) => ORDER_STATUS.includes(x.status as ProductionStatus) && Array.isArray(x.log))).map(([k, r]) => { const log = logRows(r.log); return [k, { ...r, qc: oneOf(r.qc, QC, "-"), at: iso(r.at) ?? log[log.length - 1]?.at ?? "2026-01-01T00:00:00.000Z", log }]; })),
    team: team.length ? team : d.team,
    dataMode: s.dataMode === "real" ? "real" : "demo",
    pilotStartedAt: iso(s.pilotStartedAt),
    me: typeof s.me === "string" && s.me.trim() ? s.me : null,
    lastBackupAt: iso(s.lastBackupAt),
    weeklyReviews: rows<WeeklyReview>(s.weeklyReviews, (x) => hasAt(x) && typeof x.week === "string" && isObj(x.use) && isObj(x.values)).map((r) => ({ ...r, decision: str(r.decision, ""), use: { days: money(r.use.days), handled: money(r.use.handled), rate: typeof r.use.rate === "number" ? r.use.rate : null, notes: money(r.use.notes) } })),
    deletedIds: Array.isArray(s.deletedIds) ? s.deletedIds.filter((k): k is string => typeof k === "string") : [],
    reportNote: isObj(s.reportNote) ? noteOf(s.reportNote) : d.reportNote,
  };
}

/** 백업 파일로 볼 수 있는지 — projects 배열이 없으면 우리 파일이 아니다 */
export function parseBackup(json: string): PersistedState | null {
  try {
    const s = JSON.parse(json);
    if (!isObj(s) || !Array.isArray(s.projects)) return null;
    return normalizeState(s);
  } catch {
    return null;
  }
}

/** localStorage에 쓰는 문자열. 구버전이 읽을 수 있게 doneActions를 함께 남긴다 */
export function serializeState(s: PersistedState): string {
  return JSON.stringify({
    ...s,
    doneActions: Object.entries(s.actionStates).filter(([, r]) => r.state === "done").map(([id]) => id),
    schemaVersion: SCHEMA_VERSION,
  });
}

/** 시연 시드를 뺀, 사람이 넣은 프로젝트 */
export const isReal = (p: Pick<Project, "id">) => !isSeedProjectId(p.id);
