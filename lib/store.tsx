"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { STAGES, CLOSEOUT_DOCS, costTotal, isSeedProjectId, fmtKRWshort, type Bill, type Project, type Stage, type ProductionOrder, type ProductionStatus, type Risk, type CostBreakdown, type NoteKind, type PhotoKind, type ProjectPhoto, type Quote } from "./data";
import {
  defaultState, normalizeState, parseBackup, serializeState, FONT_SCALES, NOTE_KEYS, SCHEMA_VERSION,
  type PersistedState, type ThemeId, type Role, type FontScale, type Inquiry, type ActionState, type ActionRecord, type ActionLogItem, type DeliveryStage,
  type BaselineSnapshot, type BidRecord, type BidStatus, type BidResult, type CustomBid, type OrderRecord, type DataMode, type WeeklyReview, type NoteKey,
} from "./state";
import { mergeStates, type MergeSummary } from "./merge";
import { nextRev } from "./proof";
import { onePlan, payBill } from "./bill";
import { mergeTombs, tomb } from "./tomb";
import { dropOldestRecovery, pushRecovery } from "./recovery";
import { revertChange, settleUndo } from "./undo";
import { localDate } from "./date";
import { filledLines, quoteTotals } from "./quote";
import { dropPhotos } from "./photoStore";
import { track } from "./events";

/* ---------------------------------------------------------------------------
   Global app state (theme / font / role / motion / data bridge / action
   lifecycle) — demo-only, persisted to localStorage. Demo Reset restores seed.

   v20: 저장되는 값은 PersistedState 객체 하나다(lib/state.ts). 읽기·쓰기·백업·초기화가
   같은 정규화 함수를 지나므로 필드를 더해도 빠뜨릴 곳이 없다.
   · 다른 탭이 저장하면 이 탭도 따라간다. 둘이 동시에 바꿨으면 합친다(lib/merge.ts)
   · 저장에 실패하면 조용히 넘기지 않고 saveError로 알린다(AxShell 배너)
   · 저장값이 깨졌으면 원문을 복구 사본으로 남기고 시작한다(lib/recovery.ts)
--------------------------------------------------------------------------- */
export * from "./state";

export interface NewProject {
  client: string;
  name: string;
  category: string;
  stage: Stage;
  deadline: string;
  budget: number;
  owner: string;
  risk: Risk;
  riskNote?: string;
  costs?: CostBreakdown;
  contact?: Project["contact"];
}

interface AppState extends Omit<PersistedState, "projects" | "deletedIds"> {
  setTheme: (t: ThemeId) => void;
  setFontScale: (f: FontScale) => void;
  setRole: (r: Role) => void;
  setReducedMotion: (v: boolean) => void;
  /** 화면에 보이는 프로젝트 — 보관한 건은 빼고, 실데이터 모드면 시연 시드도 뺀 목록 */
  projects: Project[];
  /** v20 — 보관함 (실데이터 모드면 시드 제외) */
  archivedProjects: Project[];
  /** 다음 단계로. 되돌리기에 쓸 '직전 모습'을 돌려준다 */
  advanceProject: (id: string) => Project | null;
  /** v20 — 원하는 단계로 바로. 뒤로 갈 때는 사유가 이력에 남는다 */
  moveStage: (id: string, to: Stage, reason?: string) => Project | null;
  /** v20 — 방금 한 일을 없던 일로 (토스트의 '되돌리기') */
  restoreProject: (prev: Project) => void;
  archiveProject: (id: string, reason: string) => void;
  unarchiveProject: (id: string) => void;
  /** 보관함에서만 — 완전히 지운다. 직전 상태는 되돌리기 사본에 남는다 */
  deleteProject: (id: string) => boolean;
  /** v19 — 직접 등록 · CSV 가져오기 */
  addProject: (p: NewProject) => Project;
  importProjects: (rows: NewProject[]) => string[];
  /** v20 — 방금 가져온 묶음을 통째로 되돌린다. 그 사이 손댄 건은 남긴다. 지운 건수를 돌려준다 */
  undoImport: (ids: string[]) => number;
  /** v29 — due를 주면 그날 '오늘 할 일'에 뜬다. 되돌리기에 쓸 기록 id를 돌려준다 */
  addNote: (id: string, kind: NoteKind, text: string, due?: string | null) => string;
  /** 다시 볼 날을 정하거나(날짜) 지운다(null) */
  setNoteDue: (id: string, noteId: string, due: string | null) => void;
  removeNote: (id: string, noteId: string) => void;
  /** v24 — 사진 설명을 더한다(파일은 이미 photoStore에 들어간 뒤). 준공 사진이면 완료 증빙도 체크한다 */
  addPhotos: (id: string, photos: Omit<ProjectPhoto, "by">[]) => void;
  updatePhoto: (id: string, photoId: string, patch: { kind?: PhotoKind; caption?: string }) => void;
  removePhotos: (id: string, photoIds: string[]) => Project | null;
  /** v23 — 견적서 초안을 저장(없으면 더한다). 이미 보낸 견적서는 바꾸지 않는다 */
  saveQuote: (id: string, q: Quote) => void;
  /** 초안만 지울 수 있다. 되돌리기용 직전 모습을 돌려준다 */
  deleteQuote: (id: string, quoteId: string) => Project | null;
  /** '보냈다'를 기록 — 견적서를 잠그고, 단계를 '견적'까지 올리고, 견적금액을 공급가액으로 맞춘다 */
  sendQuote: (id: string, q: Quote, sent: { on: string; how: string }) => Project | null;
  /** 잘못 기록했을 때 — 견적서를 다시 고칠 수 있게 연다. 단계·금액은 그대로 둔다 */
  unsendQuote: (id: string, quoteId: string) => Project | null;
  /** v32 — 시안. 보냄 기록 · 받은 답(null이면 답을 지운다) · 지우기. 되돌리기용 직전 모습을 돌려준다 */
  addProof: (id: string, x: { on: string; how: string; note?: string; photos?: string[] }) => Project | null;
  answerProof: (id: string, proofId: string, a: { ok: boolean; on: string; who?: string; note?: string } | null) => Project | null;
  removeProof: (id: string, proofId: string) => Project | null;
  /** v30 — 받을 돈. 셋 다 되돌리기용 직전 모습을 돌려준다 */
  addBills: (id: string, rows: { name: string; amount: number; due?: string }[]) => Project | null;
  saveBill: (id: string, b: Omit<Bill, "at" | "by">) => Project | null;
  removeBill: (id: string, ...billIds: string[]) => Project | null;
  /** 들어온 돈을 적는다. 적게 들어왔으면 나머지를 새 줄로 남긴다 */
  receiveBill: (id: string, billId: string, on: string, amount: number) => Project | null;
  setCloseout: (id: string, doc: (typeof CLOSEOUT_DOCS)[number], done: boolean) => void;
  /** v19 — 팀(담당자) 목록. 1인당 KPI의 분모, 담당자 선택지 */
  setTeam: (names: string[]) => void;
  setMe: (name: string | null) => void;
  setDataMode: (m: DataMode) => void;
  /** 실데이터 모드 + PILOT 선언 + 시작 시각. clear면 시연 중 입력한 기록도 지운다(되돌리기 사본은 남는다) */
  startPilot: (opts: { clearDemoRecords: boolean }) => boolean;
  /** 원가·견적금액 등 필드 수정 — 금액·원가·담당·리스크는 변경 이력이 남는다 */
  updateProject: (id: string, patch: Partial<Project>) => void;
  submitInquiry: (i: Omit<Inquiry, "id" | "createdAt" | "axStatus">) => Inquiry;
  markInquiry: (id: string, s: Inquiry["axStatus"]) => void;
  /** 완료 상태인 action id 목록 — 이전 API 호환 */
  doneActions: string[];
  setActionState: (id: string, state: ActionState, reason?: string, label?: string) => void;
  /** 방금 누른 것을 없던 일로 — 기록 줄까지 걷는다. 실수로 누른 '완료'가 증빙에 남지 않게 (v33) */
  undoAction: (id: string, prev: ActionRecord | undefined) => void;
  setAxOwner: (v: string) => void;
  setDeliveryStage: (s: DeliveryStage) => void;
  captureBaseline: (values: Record<string, string>, note?: string) => void;
  /** v21 — 그 주의 점검을 저장(있으면 고쳐 쓴다) */
  saveReview: (r: Omit<WeeklyReview, "at" | "by" | "stage"> & { stage?: DeliveryStage }) => void;
  /** v28 — PILOT 보고서에 적는 세 줄 */
  setReportNote: (patch: Partial<Record<NoteKey, string>>) => void;
  setBidStatus: (id: string, status: BidStatus, seedStatus: BidStatus) => void;
  /** 결과 입력. 낙찰이면 파이프라인에 '승인' 단계 프로젝트를 만든다 */
  setBidResult: (id: string, result: BidResult, seed: { status: BidStatus; institution: string; project: string; amount: number; deadline: string }, note?: string) => void;
  markAlertsRead: (keys: string[]) => void;
  addBid: (b: Omit<CustomBid, "id" | "createdAt" | "status">) => CustomBid;
  setBidCheck: (bidId: string, label: string, done: boolean) => void;
  addOrder: (o: Omit<ProductionOrder, "id" | "status" | "qc" | "orderDate">) => ProductionOrder;
  setOrderState: (id: string, patch: { status?: ProductionStatus; qc?: OrderRecord["qc"] }, seed: { status: ProductionStatus; qc: OrderRecord["qc"] }) => void;
  /** v20 — 입찰·발주 기록을 직전으로. 낙찰로 막 생긴 프로젝트도 손대지 않았으면 함께 없앤다 */
  undoRecord: (kind: "bid" | "order", id: string, prev: BidRecord | OrderRecord | undefined, opts?: { force?: boolean }) => boolean;
  /** v25 — 발주서 내용(사양·납품 장소·전달 사항). 직접 등록한 발주만 */
  updateOrder: (id: string, patch: Pick<Partial<ProductionOrder>, "detail" | "place" | "memo">) => void;
  /** v20 — 직접 등록한 발주·입찰을 지운다. 되돌리는 함수를 돌려준다 */
  removeOrder: (id: string) => () => void;
  removeBid: (id: string) => () => void;
  /** v15 — 납기 변경 + 사유 (deadlineLog) */
  changeDeadline: (id: string, to: string, reason: string) => void;
  /** 전체 상태를 JSON 문자열로 — 백업·이관용 */
  exportState: () => string;
  /** 백업 파일을 내려받았다고 표시 — '백업할 때' 알림의 기준 */
  markBackup: () => void;
  /** JSON을 검증해 통째로 바꾼다. bad(형식 아님)·cancel(사본을 못 남겨 멈춤)이면 기존 데이터는 그대로 */
  importState: (json: string) => "ok" | "bad" | "cancel";
  /** v20 — 팀원 파일을 합치면 무엇이 달라지는지 미리 계산한다. 우리 파일이 아니면 null */
  previewMerge: (json: string) => MergeSummary | null;
  applyMerge: (json: string) => MergeSummary | null;
  resetDemo: () => boolean;
  hydrated: boolean;
  isEmbedded: boolean; // rendered inside a device-preview iframe
  /** 브라우저가 저장을 거부했을 때의 사유. 정상이면 null */
  saveError: "quota" | "blocked" | null;
  /** 이번에 열 때 저장값이 깨져 있었다. kept: 원문이 복구 사본에 있다 / lost: 자리가 없어 남기지 못했다 */
  loadBroken: "kept" | "lost" | null;
}

const Ctx = createContext<AppState | null>(null);

const LS_KEY = "shine-ax-state-v1";
const uid = (prefix: string) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/** 값이 바뀐 필드만 이력 한 줄씩. 이력은 '누가 마지막에 고쳤나'의 근거라 이름·연락처도 남긴다(합치기가 쓴다) */
function diffLog(p: Project, patch: Partial<Project>, at: string, by?: string) {
  const out: NonNullable<Project["changeLog"]> = [];
  const add = (field: string, from: string, to: string) => { if (from !== to) out.push({ at, field, from, to, ...(by ? { by } : {}) }); };
  const won = (n: number) => (n ? fmtKRWshort(n) : "없음");
  // 줄여 쓴 금액이 같아 보여도(2.54억 → 2.5억) 값이 다르면 남긴다 — 이 줄이 없으면 합칠 때 옛 금액이 이긴다
  const money = (field: string, a: number, b: number) => { const [x, y] = won(a) !== won(b) ? [won(a), won(b)] : [`${a.toLocaleString("ko-KR")}원`, `${b.toLocaleString("ko-KR")}원`]; out.push({ at, field, from: x, to: y, ...(by ? { by } : {}) }); };
  if (patch.budget !== undefined && patch.budget !== p.budget) money("견적금액", p.budget, patch.budget);
  if (patch.costs !== undefined && JSON.stringify(patch.costs) !== JSON.stringify(p.costs)) money("원가 합계", costTotal(p.costs), costTotal(patch.costs));
  if (patch.client !== undefined) add("발주처", p.client, patch.client);
  if (patch.name !== undefined) add("사업명", p.name, patch.name);
  if (patch.category !== undefined) add("분야", p.category, patch.category);
  // 연락처는 바뀐 사실만 — 번호를 이력에 남기지 않는다
  const key = (c?: Project["contact"]) => [c?.name, c?.phone, c?.email].map((v) => v ?? "").join("|");
  if ("contact" in patch && key(patch.contact) !== key(p.contact)) out.push({ at, field: "연락처", from: "", to: "", ...(by ? { by } : {}) });
  if (patch.owner !== undefined) add("담당", p.owner, patch.owner);
  if (patch.risk !== undefined) add("리스크", p.risk, patch.risk);
  return out;
}

/** 큰 변경 직전 상태를 사본으로 남긴다. 자리가 없어 못 남기면 멈추고 묻는다 —
    "되돌리기 사본에 남습니다"라고 해 놓고 남기지 못한 채 지우는 일이 없게 (v22) */
function guard(reason: string, raw: string): boolean {
  if (pushRecovery(reason, raw)) return true;
  return window.confirm("저장 공간이 모자라 되돌리기 사본을 남기지 못했습니다.\n계속하면 지금 상태로 돌아올 수 없습니다. 먼저 백업 파일을 받아 두는 것이 안전합니다.\n\n그래도 계속할까요?");
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<PersistedState>(defaultState);
  const [hydrated, setHydrated] = useState(false);
  const [isEmbedded, setIsEmbedded] = useState(false);
  const [saveError, setSaveError] = useState<AppState["saveError"]>(null);
  const [loadBroken, setLoadBroken] = useState<AppState["loadBroken"]>(null);
  /** 가장 최근 상태 — 토스트의 '되돌리기'처럼 나중에 불리는 함수가 옛 화면의 값을 보지 않게 */
  const now = useRef(s);
  now.current = s;
  /** 저장소에 들어 있다고 알고 있는 문자열 — 다르면 다른 탭이 바꾼 것 */
  const lastRaw = useRef<string | null>(null);
  /** 저장할 필요가 없는 상태 — 다른 탭 것을 받아들인 직후. 시드 날짜처럼 읽을 때 새로 계산하는 값 때문에
      원문과 달라도 되쓰지 않는다. 되쓰면 서로 다른 날 연 두 탭이 끝없이 주고받는다 (v22) */
  const synced = useRef<string | null>(null);
  /** 되돌리기용 — '하기 전' 객체 → '한 직후' 객체 */
  const undoOf = useRef(new WeakMap<Project, Project>());

  /* ------------------------------ 읽기 ------------------------------ */
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(LS_KEY);
    } catch {
      setSaveError("blocked");
    }
    if (raw) {
      let next: PersistedState | null = null;
      try { next = normalizeState(JSON.parse(raw)); } catch {}
      if (next) setS(next);
      else {
        // 덮어쓰기 전에 원문을 남긴다 — 예전에는 여기서 조용히 시드로 바뀌었다
        setLoadBroken(pushRecovery("저장값을 읽지 못함", raw) ? "kept" : "lost");
      }
      lastRaw.current = raw;
    }
    try {
      setIsEmbedded(window.self !== window.top);
    } catch {
      setIsEmbedded(true);
    }
    setHydrated(true);
  }, []);

  /* --------------------------- 다른 탭 따라가기 --------------------------- */
  useEffect(() => {
    if (!hydrated) return;
    const adopt = (raw: string) => {
      if (raw === lastRaw.current) return;
      try {
        const parsed = JSON.parse(raw);
        const theirs = normalizeState(parsed);
        if (!theirs) return;
        lastRaw.current = raw;
        // 옛 버전 탭이 쓴 값에는 새 필드가 없다 — 그대로 받으면 기록이 사라지므로 합친다
        if (typeof parsed.schemaVersion === "number" && parsed.schemaVersion < SCHEMA_VERSION) setS((cur) => mergeStates(cur, theirs, { sameUser: true }).state);
        else {
          synced.current = serializeState(theirs);
          setS(theirs);
        }
      } catch {}
    };
    const onStorage = (e: StorageEvent) => { if (e.key === LS_KEY && e.newValue) adopt(e.newValue); };
    // 폰에서 잠들었던 탭은 storage 이벤트를 놓친다 — 다시 보일 때 직접 확인한다
    const onWake = () => {
      if (document.visibilityState !== "visible") return;
      try { const raw = localStorage.getItem(LS_KEY); if (raw) adopt(raw); } catch {}
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onWake);
    document.addEventListener("visibilitychange", onWake);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [hydrated]);

  /* ------------------------------ 쓰기 ------------------------------ */
  useEffect(() => {
    if (!hydrated) return;
    const next = serializeState(s);
    if (next === lastRaw.current || next === synced.current) return;
    try {
      const cur = localStorage.getItem(LS_KEY);
      if (cur !== null && cur !== lastRaw.current) {
        // 우리가 모르는 사이 다른 탭이 썼다 — 덮어쓰지 않고 합친 뒤 다음 렌더에서 저장한다
        let theirs: PersistedState | null = null;
        try { theirs = normalizeState(JSON.parse(cur)); } catch {}
        if (theirs) {
          // 열 때는 저장된 게 없었는데 첫 저장 직전에 생겼다 — 우리 쪽은 아직 기본값뿐이니 그쪽을 그대로 쓴다
          const first = lastRaw.current === null;
          lastRaw.current = cur;
          setS(first ? theirs : mergeStates(s, theirs, { sameUser: true }).state);
          return;
        }
      }
      localStorage.setItem(LS_KEY, next);
      lastRaw.current = next;
      synced.current = null; // 이제부터는 우리가 쓴 값이 기준이다
      setSaveError(null);
    } catch (e) {
      // 자리가 모자라면 덜 중요한 것부터 비우고 다시 — 행동 이벤트, 그다음 오래된 되돌리기 사본
      const retry = () => { try { localStorage.setItem(LS_KEY, next); return true; } catch { return false; } };
      try { localStorage.removeItem("shine-ax-events-v1"); } catch {}
      let ok = retry();
      while (!ok && dropOldestRecovery()) ok = retry();
      if (ok) {
        lastRaw.current = next;
        synced.current = null;
        setSaveError(null);
      } else setSaveError((e as DOMException)?.name === "SecurityError" ? "blocked" : "quota");
    }
  }, [s, hydrated]);

  useEffect(() => {
    document.documentElement.dataset.theme = s.theme;
    document.documentElement.style.setProperty("--font-scale", String(FONT_SCALES[s.fontScale]));
    document.documentElement.dataset.font = s.fontScale;
    // 기기에서 '동작 줄이기'를 켰으면 앱 설정과 관계없이 따른다 (v22)
    const os = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => { document.documentElement.dataset.motion = s.reducedMotion || os.matches ? "reduced" : "full"; };
    apply();
    os.addEventListener("change", apply);
    return () => os.removeEventListener("change", apply);
  }, [s.theme, s.fontScale, s.reducedMotion]);
  // 저장값까지 읽어 화면이 자리 잡았다는 표시 — 테스트가 시간을 재는 대신 이 신호를 기다린다
  useEffect(() => { if (hydrated) document.documentElement.dataset.ready = "1"; }, [hydrated]);

  const visible = useMemo(() => (s.dataMode === "real" ? s.projects.filter((p) => !isSeedProjectId(p.id)) : s.projects), [s.projects, s.dataMode]);
  const projects = useMemo(() => visible.filter((p) => !p.archived), [visible]);
  const archivedProjects = useMemo(() => visible.filter((p) => p.archived), [visible]);
  const doneActions = useMemo(() => Object.entries(s.actionStates).filter(([, r]) => r.state === "done").map(([id]) => id), [s.actionStates]);

  /** 화면 설정 — 데이터가 바뀐 것은 아니므로 updatedAt을 건드리지 않는다 */
  const pref = useCallback((patch: Partial<PersistedState>) => setS((x) => ({ ...x, ...patch })), []);
  /** 데이터 변경 — updatedAt을 함께 남긴다 */
  const mut = useCallback((fn: (x: PersistedState, at: string) => Partial<PersistedState>) => {
    const at = new Date().toISOString();
    setS((x) => ({ ...x, ...fn(x, at), updatedAt: at }));
  }, []);
  /** 프로젝트 한 건 변경 — 그 건의 updatedAt도 함께 */
  const mutProject = useCallback(
    (id: string, fn: (p: Project, at: string, by?: string) => Project) => {
      const at = new Date().toISOString();
      const run = (p: Project, me: string | null) => { const n = fn(p, at, me ?? undefined); return n === p ? p : { ...n, updatedAt: at }; };
      const before = now.current.projects.find((p) => p.id === id);
      if (before) undoOf.current.set(before, run(before, now.current.me));
      setS((x) => ({ ...x, projects: x.projects.map((p) => (p.id === id ? run(p, x.me) : p)), updatedAt: at }));
    },
    [],
  );

  const value = useMemo<AppState>(() => {
    const by = s.me ? { by: s.me } : {};
    // 값을 읽을 때는 now.current를 쓴다 — 이 함수들은 토스트가 떠 있는 동안, 화면이 바뀐 뒤에도 불린다
    const find = (id: string) => now.current.projects.find((p) => p.id === id) ?? null;

    const moveStage: AppState["moveStage"] = (id, to, reason) => {
      const prev = find(id);
      if (!prev || prev.stage === to) return null;
      const back = STAGES.indexOf(to) < STAGES.indexOf(prev.stage);
      mutProject(id, (p, at) => ({
        ...p,
        stage: to,
        // 끝난 일은 더 이상 위험하지 않다. 설치 단계까지는 사람이 매긴 리스크를 그대로 둔다
        risk: to === "완료" ? "낮음" : p.risk,
        // 단계 진입 시각을 남긴다 — 문의→견적 소요일 같은 KPI의 측정 근거
        stageLog: [...(p.stageLog ?? []), { stage: to, at, ...by, ...(back ? { back: true } : {}), ...(reason ? { reason } : {}) }],
      }));
      track(back ? "ax_stage_back" : "ax_project_advance", { id, to });
      return prev;
    };

    /** 다른 탭에서 지운 초안을 이 탭에서 이어 썼다 — '지운 것' 표시를 걷어야 다음 합치기에서 사라지지 않는다 */
    const revive = (p: Project, quoteId: string): Project => {
      if (!p.deletedQuotes?.includes(quoteId)) return p;
      const { deletedQuotes, ...rest } = p;
      const left = deletedQuotes.filter((x) => x !== quoteId);
      return { ...rest, ...(left.length ? { deletedQuotes: left } : {}) };
    };

    return {
      ...s,
      projects,
      archivedProjects,
      doneActions,
      setTheme: (t) => {
        pref({ theme: t });
        track("theme_change", { theme: t });
      },
      setFontScale: (f) => pref({ fontScale: f }),
      setRole: (r) => pref({ role: r }),
      setReducedMotion: (v) => pref({ reducedMotion: v }),
      setMe: (name) => pref({ me: name && name.trim() ? name.trim() : null }),

      /* -------------------------- 프로젝트 -------------------------- */
      advanceProject: (id) => {
        const p = find(id);
        const i = p ? STAGES.indexOf(p.stage) : -1;
        return i < 0 || i >= STAGES.length - 1 ? null : moveStage(id, STAGES[i + 1]);
      },
      moveStage,
      restoreProject: (prev) => {
        mut((x, at) => ({
          // 그 행동이 바꾼 것만 걷어낸다 — 그 사이 남긴 메모나 다른 수정은 그대로 (lib/undo.ts)
          projects: x.projects.some((p) => p.id === prev.id)
            ? x.projects.map((p) => { if (p.id !== prev.id) return p; const after = undoOf.current.get(prev); return { ...settleUndo(after ? revertChange(prev, after, p) : prev, p, at), updatedAt: at }; })
            : [{ ...prev, updatedAt: at }, ...x.projects],
          deletedIds: x.deletedIds.filter((d) => d !== prev.id),
        }));
        track("ax_undo", { id: prev.id });
      },
      archiveProject: (id, reason) => {
        mutProject(id, (p, at) => ({ ...p, archived: { at, reason, ...by } }));
        // 직접 적은 사유에는 이름·연락처가 섞일 수 있다 — 이벤트로 보내지 않는다
        track("ax_project_archive", { id });
      },
      unarchiveProject: (id) => {
        mutProject(id, (p) => { const { archived: _drop, ...rest } = p; void _drop; return rest; });
        track("ax_undo", { id });
      },
      deleteProject: (id) => {
        if (!guard("프로젝트 완전 삭제", serializeState(now.current))) return false;
        // 고객이 적어 준 이름·전화(문의 원본)와 딸린 발주까지 함께 지운다 — 프로젝트만 지우면 연락처가 남는다 (v22)
        const inquiryId = id.startsWith("pi-") ? id.slice(3) : null;
        mut((x) => {
          const orders = x.customOrders.filter((o) => o.projectId === id).map((o) => o.id);
          return {
            projects: x.projects.filter((p) => p.id !== id),
            inquiries: x.inquiries.filter((q) => q.id !== inquiryId),
            customOrders: x.customOrders.filter((o) => o.projectId !== id),
            orderStates: Object.fromEntries(Object.entries(x.orderStates).filter(([k]) => !orders.includes(k))),
            deletedIds: Array.from(new Set([...x.deletedIds, id, ...(inquiryId ? [inquiryId] : []), ...orders])),
          };
        });
        // 완전 삭제는 개인정보 요청일 수 있다 — 사진 파일은 기다리지 않고 바로 지운다
        void dropPhotos((find(id)?.photos ?? []).map((x) => x.id));
        track("ax_project_archive", { id, how: "delete" });
        return true;
      },
      addProject: (np) => {
        const at = new Date().toISOString();
        const proj: Project = { ...np, id: uid("pc-"), updatedAt: at, stageLog: [{ stage: np.stage, at, ...by }] };
        mut((x) => ({ projects: [proj, ...x.projects] }));
        track("ax_project_create", { id: proj.id, stage: np.stage, how: "form" });
        return proj;
      },
      importProjects: (list) => {
        const at = new Date().toISOString();
        const base = uid("pc-");
        const created: Project[] = list.map((np, i) => ({ ...np, id: `${base}-${i}`, updatedAt: at, stageLog: [{ stage: np.stage, at, ...by }] }));
        mut((x) => ({ projects: [...created, ...x.projects] }));
        track("ax_project_create", { count: created.length, how: "csv" });
        return created.map((p) => p.id);
      },
      undoImport: (ids) => {
        const set = new Set(ids);
        // 가져온 뒤 사람이 손댄 건(단계 이동·메모·수정)은 남긴다
        const untouched = (p: Project) => set.has(p.id) && p.updatedAt === p.stageLog?.[0]?.at && (p.stageLog?.length ?? 0) === 1;
        const n = now.current.projects.filter(untouched).length;
        if (n) mut((x) => ({ projects: x.projects.filter((p) => !untouched(p)) }));
        track("ax_undo", { count: n, how: "csv" });
        return n;
      },
      updateProject: (id, patch) => {
        mutProject(id, (p, at, who) => {
          const log = diffLog(p, patch, at, who);
          return { ...p, ...patch, ...(log.length ? { changeLog: [...(p.changeLog ?? []), ...log] } : {}) };
        });
        track("ax_project_update", { id, fields: Object.keys(patch).join(",") });
      },
      changeDeadline: (id, to, reason) => {
        mutProject(id, (p, at) => (p.deadline === to ? p : { ...p, deadline: to, deadlineLog: [...(p.deadlineLog ?? []), { from: p.deadline, to, reason, at, ...by }] }));
        // 사유 원문은 이벤트로 보내지 않는다 — 외부 분석으로 나갈 수 있는 길이다
        track("ax_deadline_change", { id, to });
      },
      addNote: (id, kind, text, due) => {
        const noteId = uid("n");
        mutProject(id, (p, at) => ({ ...p, notes: [...(p.notes ?? []), { id: noteId, at, kind, text, ...by, ...(due ? { due, dueAt: at } : {}) }] }));
        track("ax_project_note", { id, kind, due: !!due });
        return noteId;
      },
      setNoteDue: (id, noteId, due) => mutProject(id, (p, at) => ({ ...p, notes: (p.notes ?? []).map((n) => { if (n.id !== noteId) return n; const { due: _d, done: _x, ...rest } = n; void _d; void _x; return { ...rest, dueAt: at, ...(due ? { due } : {}) }; }) })),
      removeNote: (id, noteId) => mutProject(id, (p) => ({ ...p, notes: (p.notes ?? []).filter((n) => n.id !== noteId), deletedNotes: [...(p.deletedNotes ?? []), noteId] })),
      addPhotos: (id, photos) => {
        mutProject(id, (p, at, who) => ({
          ...p,
          photos: [...(p.photos ?? []), ...photos.map((x) => ({ ...x, ...(who ? { by: who } : {}) }))],
          ...(photos.some((x) => x.kind === "준공") && !p.closeout?.["준공 사진"] ? { closeout: { ...(p.closeout ?? {}), "준공 사진": at } } : {}),
        }));
      },
      updatePhoto: (id, photoId, patch) =>
        mutProject(id, (p, at) => {
          const cur = p.photos?.find((x) => x.id === photoId);
          if (!cur || ((patch.kind ?? cur.kind) === cur.kind && (patch.caption === undefined || patch.caption === (cur.caption ?? "")))) return p;
          return { ...p, photos: p.photos!.map((x) => { if (x.id !== photoId) return x; const { caption: _c, ...rest } = x; void _c; const caption = patch.caption ?? x.caption; return { ...rest, ...(patch.kind ? { kind: patch.kind } : {}), ...(caption ? { caption } : {}), edited: at }; }) };
        }),
      removePhotos: (id, photoIds) => {
        const prev = find(id);
        if (!prev?.photos?.some((x) => photoIds.includes(x.id))) return null;
        // 파일은 바로 지우지 않는다 — 되돌리기와 사본이 쓸 수 있게. sweepPhotos가 하루를 두고 치운다
        mutProject(id, (p) => {
          const { photos = [], ...rest } = p;
          const left = photos.filter((x) => !photoIds.includes(x.id));
          return { ...rest, ...(left.length ? { photos: left } : {}), deletedPhotos: [...(p.deletedPhotos ?? []), ...photoIds] };
        });
        return prev;
      },
      addProof: (id, x) => {
        const prev = find(id);
        if (!prev) return null;
        const rev = nextRev(prev), pid = uid("pf");
        mutProject(id, (p, at) => ({ ...p, proofs: [...(p.proofs ?? []), { id: pid, at, made: at, ...by, rev, on: x.on, how: x.how, ...(x.note?.trim() ? { note: x.note.trim() } : {}), ...(x.photos?.length ? { photos: x.photos } : {}) }] }));
        track("ax_proof_send", { id, rev });
        return prev;
      },
      answerProof: (id, pid, a) => {
        const prev = find(id);
        if (!prev?.proofs?.some((x) => x.id === pid)) return null;
        mutProject(id, (p, at) => ({ ...p, proofs: p.proofs?.map((x) => { if (x.id !== pid) return x; const { answer: _a, ...rest } = x; void _a; return { ...rest, at, ...(a ? { answer: { ok: a.ok, on: a.on, at, ...(a.who?.trim() ? { who: a.who.trim() } : {}), ...(a.note?.trim() ? { note: a.note.trim() } : {}), ...by } } : {}) }; }) }));
        if (a) track("ax_proof_answer", { id, ok: a.ok });
        return prev;
      },
      removeProof: (id, pid) => {
        const prev = find(id);
        if (!prev?.proofs?.some((x) => x.id === pid)) return null;
        mutProject(id, (p) => { const { proofs = [], ...rest } = p; const left = proofs.filter((x) => x.id !== pid); return { ...rest, ...(left.length ? { proofs: left } : {}), deletedProofs: mergeTombs(p.deletedProofs, proofs.filter((x) => x.id === pid).map((x) => tomb(x, !!x.answer))) }; });
        return prev;
      },
      addBills: (id, list) => {
        const prev = find(id);
        if (!prev || !list.length) return null;
        // id를 밖에서 정한다 — 안에서 만들면 되돌리기용 사본과 저장값의 id가 달라 되돌려지지 않는다
        const tag = uid("s"), ids = list.map((_, i) => `${uid("b")}${i}`); // 같은 순간에 여러 줄 — 차례를 붙여 겹치지 않게
        mutProject(id, (p, at) => ({ ...p, bills: [...(p.bills ?? []), ...list.map((x, i) => ({ id: ids[i], at, ...by, plan: tag, name: x.name, amount: x.amount, ...(x.due ? { due: x.due } : {}) }))] }));
        track("ax_bill_plan", { id, parts: list.length });
        return prev;
      },
      saveBill: (id, b) => {
        const prev = find(id);
        if (!prev) return null;
        mutProject(id, (p, at) => ({ ...p, bills: p.bills?.some((x) => x.id === b.id)
          ? p.bills.map((x) => {
              if (x.id !== b.id) return x;
              // 폼은 보이는 칸만 돌려준다 — 나눈 묶음 표시 같은 안 보이는 것은 이어받고, 무엇을 바꿨는지에 따라 시각을 적는다
              const amount = x.amount !== b.amount, money = x.paid !== b.paid || x.received !== b.received, paper = x.issued !== b.issued;
              const keep = { ...(x.plan ? { plan: x.plan } : {}), ...(x.from ? { from: x.from, whole: x.whole } : {}), ...(x.amountAt ? { amountAt: x.amountAt } : {}), ...(x.paidAt ? { paidAt: x.paidAt } : {}), ...(x.issuedAt ? { issuedAt: x.issuedAt } : {}) };
              return { ...keep, ...b, at, ...by, ...(amount ? { amountAt: at } : {}), ...(money ? { paidAt: at } : {}), ...(paper ? { issuedAt: at } : {}) };
            })
          : [...(p.bills ?? []), { ...b, at, ...by }] }));
        return prev;
      },
      removeBill: (id, ...ids) => {
        const prev = find(id);
        if (!prev?.bills?.some((b) => ids.includes(b.id))) return null;
        mutProject(id, (p, at) => { const { bills = [], ...rest } = p; const left = bills.filter((b) => !ids.includes(b.id)); return onePlan({ ...rest, ...(left.length ? { bills: left } : {}), deletedBills: mergeTombs(p.deletedBills, bills.filter((b) => ids.includes(b.id)).map((b) => tomb(b, !!b.paid))) }, at); });
        return prev;
      },
      receiveBill: (id, billId, on, amount) => {
        const prev = find(id);
        if (!prev?.bills?.some((b) => b.id === billId)) return null;
        const rest = uid("b");
        mutProject(id, (p, at) => ({ ...p, bills: p.bills?.flatMap((b) => (b.id === billId ? payBill({ ...b, ...by }, on, amount, rest, at) : [b])) }));
        track("ax_bill_paid", { id });
        return prev;
      },
      saveQuote: (id, q) => {
        mutProject(id, (p, at) => {
          const cur = p.quotes?.find((x) => x.id === q.id);
          if (cur?.sent) return p;
          const next = { ...q, updatedAt: at };
          return { ...revive(p, q.id), quotes: cur ? p.quotes!.map((x) => (x.id === q.id ? next : x)) : [...(p.quotes ?? []), next] };
        });
        // 자동 저장이라 글자마다 불린다 — 처음 한 번만 센다
        if (!find(id)?.quotes?.some((x) => x.id === q.id)) track("ax_quote_create", { id, rev: q.rev });
      },
      deleteQuote: (id, quoteId) => {
        const prev = find(id);
        if (!prev?.quotes?.some((x) => x.id === quoteId && !x.sent)) return null;
        mutProject(id, (p) => {
          const { quotes = [], ...rest } = p;
          const left = quotes.filter((x) => x.id !== quoteId);
          return { ...rest, ...(left.length ? { quotes: left } : {}), deletedQuotes: [...(p.deletedQuotes ?? []), quoteId] };
        });
        return prev;
      },
      sendQuote: (id, q, { on, how }) => {
        const prev = find(id);
        if (!prev) return null;
        const supply = quoteTotals(q).supply;
        mutProject(id, (p, at, who) => {
          const { unsentAt: _u, ...rest } = q;
          void _u;
          const done: Quote = { ...rest, lines: filledLines(q), updatedAt: at, sent: { on, at, how, ...(who ? { by: who } : {}) } };
          const has = p.quotes?.some((x) => x.id === q.id);
          const log = diffLog(p, { budget: supply }, at, who);
          const up = STAGES.indexOf(p.stage) < STAGES.indexOf("견적");
          return {
            ...revive(p, q.id),
            quotes: has ? p.quotes!.map((x) => (x.id === q.id ? done : x)) : [...(p.quotes ?? []), done],
            budget: supply,
            ...(log.length ? { changeLog: [...(p.changeLog ?? []), ...log] } : {}),
            ...(up ? { stage: "견적" as Stage, stageLog: [...(p.stageLog ?? []), { stage: "견적" as Stage, at, ...(who ? { by: who } : {}) }] } : {}),
          };
        });
        track("ax_quote_send", { id, rev: q.rev, how });
        return prev;
      },
      unsendQuote: (id, quoteId) => {
        const prev = find(id);
        if (!prev) return null;
        mutProject(id, (p, at) => ({ ...revive(p, quoteId), quotes: p.quotes?.map((x) => { if (x.id !== quoteId || !x.sent) return x; const { sent: _s, ...rest } = x; void _s; return { ...rest, unsentAt: at, updatedAt: at }; }) }));
        track("ax_undo", { id, kind: "quote" });
        return prev;
      },
      setCloseout: (id, doc, done) => {
        mutProject(id, (p, at) => {
          const next = { ...(p.closeout ?? {}) };
          const off = { ...(p.closeoutOff ?? {}) };
          if (done) { next[doc] = at; delete off[doc]; }
          else { delete next[doc]; off[doc] = at; }
          return { ...p, closeout: next, closeoutOff: off };
        });
        track("ax_closeout", { id, doc, done });
      },

      /* ---------------------------- 팀 · 모드 ---------------------------- */
      setTeam: (names) => {
        const clean = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
        if (clean.length) mut(() => ({ team: clean }));
      },
      setDataMode: (m) => {
        mut(() => ({ dataMode: m }));
        track("ax_data_mode", { mode: m });
      },
      startPilot: ({ clearDemoRecords }) => {
        if (clearDemoRecords && !guard("PILOT 시작 — 시연 기록 지우기 전", serializeState(now.current))) return false;
        mut((x, at) => ({
          ...(clearDemoRecords
            ? {
                // 시드는 원본 배열에 남긴다(시연 모드로 돌아가면 다시 보인다). 사람이 넣은 시연 기록만 지운다
                projects: x.projects.filter((p) => isSeedProjectId(p.id) && !p.id.startsWith("pb-")),
                reportNote: { good: "", bad: "", next: "" }, inquiries: [], actionStates: {}, actionLog: [], weeklyReviews: [], baselines: [], bidStates: {}, readAlerts: [],
                customBids: [], bidChecks: {}, customOrders: [], orderStates: {},
              }
            : {}),
          dataMode: "real" as const,
          deliveryStage: "PILOT" as const,
          pilotStartedAt: at,
        }));
        // 브라우저가 공간 정리로 이 사이트 데이터를 지우지 않도록 요청한다(거절돼도 계속)
        try { navigator.storage?.persist?.().catch(() => {}); } catch {}
        track("ax_pilot_start", { cleared: clearDemoRecords });
        return true;
      },

      /* ------------------------------ 문의 ------------------------------ */
      submitInquiry: (i) => {
        const now = new Date().toISOString();
        const inquiry: Inquiry = { ...i, id: "q" + Date.now().toString(36), createdAt: localDate(), axStatus: "접수", statusLog: [{ status: "접수", at: now }] };
        mut((x) => ({
          inquiries: [inquiry, ...x.inquiries],
          projects: [
            {
              id: "pi-" + inquiry.id,
              client: i.org || "신규 고객",
              name: `${i.projectType} 문의`,
              category: i.clientType,
              stage: "문의" as Stage,
              deadline: i.schedule || "미정",
              budget: 0,
              owner: "미배정",
              risk: "낮음" as const,
              fromInquiry: true,
              updatedAt: now,
              contact: i.name || i.phone ? { name: i.name || undefined, phone: i.phone || undefined } : undefined,
              stageLog: [{ stage: "문의" as Stage, at: now }],
            },
            ...x.projects,
          ],
        }));
        track("submit_inquiry", { id: inquiry.id, clientType: i.clientType, projectType: i.projectType });
        return inquiry;
      },
      markInquiry: (id, st) => {
        mut((x, at) => ({ inquiries: x.inquiries.map((q) => (q.id === id ? { ...q, axStatus: st, statusLog: [...(q.statusLog ?? []), { status: st, at, ...by }] } : q)) }));
        track("ax_inquiry_status", { id, status: st });
      },

      /* ----------------------------- Action ----------------------------- */
      setActionState: (id, state, reason, label) => {
        mut((x, at) => {
          const rec: ActionRecord = { state, at, ...(reason ? { reason } : {}) };
          const line: ActionLogItem = { id, state, at, ...(label ? { label } : {}), ...(reason ? { reason } : {}), ...by };
          // 사람이 적어 둔 '다시 볼 날' — 규칙으로 뽑은 할 일과 달리 한 번 끝내면 끝이다. 내일 다시 뜨지 않게 기록에 적는다 (v29)
          const nid = id.startsWith("do-") ? id.slice(3) : null, done = state === "done" || state === "skip";
          const projects = nid ? x.projects.map((p) => (p.notes?.some((n) => n.id === nid && !!n.done !== done) ? { ...p, updatedAt: at, notes: p.notes.map((n) => { if (n.id !== nid) return n; const { done: _x, ...rest } = n; void _x; return { ...rest, dueAt: at, ...(done ? { done } : {}) }; }) } : p)) : x.projects;
          return { projects, actionStates: { ...x.actionStates, [id]: rec }, actionLog: [...x.actionLog, line] };
        });
        track("ax_action_state", { id, state });
      },

      undoAction: (id, prev) =>
        mut((x, at) => {
          const i = x.actionLog.map((l) => l.id).lastIndexOf(id), { [id]: _cur, ...rest } = x.actionStates; void _cur;
          const nid = id.startsWith("do-") ? id.slice(3) : null, done = prev?.state === "done" || prev?.state === "skip";
          return {
            actionLog: i < 0 ? x.actionLog : x.actionLog.filter((_, k) => k !== i),
            actionStates: prev ? { ...rest, [id]: prev } : rest,
            projects: nid ? x.projects.map((p) => (p.notes?.some((n) => n.id === nid && !!n.done !== done) ? { ...p, updatedAt: at, notes: p.notes.map((n) => { if (n.id !== nid) return n; const { done: _d, ...r } = n; void _d; return { ...r, dueAt: at, ...(done ? { done } : {}) }; }) } : p)) : x.projects,
          };
        }),

      setAxOwner: (v) => mut(() => ({ axOwner: v })),
      setDeliveryStage: (st) => mut(() => ({ deliveryStage: st })),
      captureBaseline: (values, note) =>
        mut((x, at) => {
          const snap: BaselineSnapshot = { at, stage: x.deliveryStage, values, note };
          return { baselines: [...x.baselines, snap] };
        }),

      saveReview: (r) => {
        mut((x, at) => ({ weeklyReviews: [...x.weeklyReviews.filter((w) => w.week !== r.week), { ...r, at, ...by, stage: r.stage ?? x.deliveryStage }].sort((a, b) => a.week.localeCompare(b.week)) }));
        track("ax_weekly_review", { week: r.week });
      },

      setReportNote: (patch) => {
        const cur = now.current.reportNote, ks = NOTE_KEYS.filter((k) => patch[k] !== undefined && patch[k] !== cur[k]);
        if (ks.length) mut((x, at) => ({ reportNote: { ...x.reportNote, ...Object.fromEntries(ks.map((k) => [k, patch[k]])), at: { ...x.reportNote.at, ...Object.fromEntries(ks.map((k) => [k, at])) } } }));
      },

      /* ------------------------------ 입찰 ------------------------------ */
      setBidStatus: (id, status, seedStatus) => {
        mut((x, at) => {
          const cur: BidRecord = x.bidStates[id] ?? { status: seedStatus, log: [] };
          return { bidStates: { ...x.bidStates, [id]: { ...cur, status, log: [...cur.log, { status, at, ...by }] } } };
        });
        track("ax_bid_update", { id, status });
      },
      setBidResult: (id, result, seed, note) => {
        mut((x, at) => {
          const cur: BidRecord = x.bidStates[id] ?? { status: seed.status, log: [] };
          const bidStates = { ...x.bidStates, [id]: { ...cur, status: "결과대기" as const, result, resultAt: at, note, log: [...cur.log, { status: result, at, ...by }] } };
          // Bridge 4 — 낙찰은 곧 프로젝트. 같은 입찰로 두 번 만들지 않는다
          if (result !== "낙찰" || x.projects.some((p) => p.id === "pb-" + id)) return { bidStates };
          const won: Project = {
            id: "pb-" + id,
            client: seed.institution,
            name: seed.project,
            category: "입찰 수주",
            stage: "승인",
            deadline: seed.deadline,
            budget: seed.amount,
            owner: "미배정",
            risk: "보통",
            riskNote: "낙찰 직후 — 원가 7항목 입력 필요",
            isBid: true,
            updatedAt: at,
            stageLog: [{ stage: "승인", at, ...by }],
          };
          return { bidStates, projects: [won, ...x.projects] };
        });
        track("ax_bid_update", { id, result });
      },
      addBid: (b) => {
        const bid: CustomBid = { ...b, id: uid("bc-"), status: "발굴", createdAt: new Date().toISOString() };
        mut((x) => ({ customBids: [bid, ...x.customBids] }));
        track("ax_bid_create", { id: bid.id });
        return bid;
      },
      setBidCheck: (bidId, label, done) => {
        mut((x) => ({ bidChecks: { ...x.bidChecks, [bidId]: { ...(x.bidChecks[bidId] ?? {}), [label]: done } } }));
        track("ax_bid_update", { id: bidId, check: label, done });
      },
      markAlertsRead: (keys) => setS((x) => ({ ...x, readAlerts: Array.from(new Set([...x.readAlerts, ...keys])) })),

      /* ------------------------------ 발주 ------------------------------ */
      addOrder: (o) => {
        const order: ProductionOrder = { ...o, id: uid("mc-"), status: "발주 전", qc: "-", orderDate: localDate() };
        mut((x) => ({ customOrders: [order, ...x.customOrders] }));
        track("ax_order_update", { id: order.id, status: "발주 전" });
        return order;
      },
      setOrderState: (id, patch, seed) => {
        mut((x, at) => {
          const cur: OrderRecord = x.orderStates[id] ?? { status: seed.status, qc: seed.qc, at, log: [] };
          const label = patch.status ? patch.status : `QC ${patch.qc}`;
          return { orderStates: { ...x.orderStates, [id]: { ...cur, ...patch, at, log: [...cur.log, { status: label, at, ...by }] } } };
        });
        track("ax_order_update", { id, ...patch });
      },

      undoRecord: (kind, id, prev, opts) => {
        // 그 사이 같은 건에 다른 기록이 쌓였으면 통째로 되돌리지 않는다
        const cur = (kind === "order" ? now.current.orderStates : now.current.bidStates)[id];
        if (!opts?.force && (cur?.log.length ?? 0) !== (prev?.log.length ?? 0) + 1) return false;
        mut((x) => {
          if (kind === "order") {
            const next = { ...x.orderStates };
            if (prev) next[id] = prev as OrderRecord;
            else delete next[id];
            return { orderStates: next };
          }
          const next = { ...x.bidStates };
          if (prev) next[id] = prev as BidRecord;
          else delete next[id];
          const fresh = (p: Project) => p.id === "pb-" + id && (p.stageLog?.length ?? 0) <= 1 && p.updatedAt === p.stageLog?.[0]?.at;
          return { bidStates: next, projects: x.projects.filter((p) => !fresh(p)) };
        });
        track("ax_undo", { id, kind });
        return true;
      },
      updateOrder: (id, patch) => mut((x, at) => ({ customOrders: x.customOrders.map((o) => (o.id === id ? { ...o, ...patch, updatedAt: at } : o)) })),
      removeOrder: (id) => {
        const order = now.current.customOrders.find((o) => o.id === id);
        mut((x) => ({ customOrders: x.customOrders.filter((o) => o.id !== id), deletedIds: Array.from(new Set([...x.deletedIds, id])) }));
        track("ax_order_update", { id, status: "삭제" });
        return () => { if (order) mut((x) => ({ customOrders: [order, ...x.customOrders.filter((o) => o.id !== id)], deletedIds: x.deletedIds.filter((d) => d !== id) })); };
      },
      removeBid: (id) => {
        const bid = now.current.customBids.find((b) => b.id === id);
        mut((x) => ({ customBids: x.customBids.filter((b) => b.id !== id), deletedIds: Array.from(new Set([...x.deletedIds, id])) }));
        track("ax_bid_update", { id, status: "삭제" });
        return () => { if (bid) mut((x) => ({ customBids: [bid, ...x.customBids.filter((b) => b.id !== id)], deletedIds: x.deletedIds.filter((d) => d !== id) })); };
      },

      /* ------------------------- 백업 · 합치기 · 초기화 ------------------------- */
      exportState: () => JSON.stringify({ ...JSON.parse(serializeState(now.current)), exportedAt: new Date().toISOString(), exportedBy: now.current.me ?? undefined }, null, 2),
      markBackup: () => pref({ lastBackupAt: new Date().toISOString() }),
      importState: (json) => {
        const next = parseBackup(json);
        if (!next) return "bad";
        if (!guard("백업 가져오기 전", serializeState(now.current))) return "cancel";
        // 이 기기를 누가 쓰는지, 언제 백업했는지는 파일이 아니라 이 기기의 사실이다
        mut(() => ({ ...next, me: now.current.me, lastBackupAt: now.current.lastBackupAt }));
        return "ok";
      },
      previewMerge: (json) => {
        const theirs = parseBackup(json);
        return theirs ? mergeStates(now.current, theirs).summary : null;
      },
      applyMerge: (json) => {
        const theirs = parseBackup(json);
        if (!theirs) return null;
        const { state, summary } = mergeStates(now.current, theirs);
        if (summary.any) {
          if (!guard("팀 데이터 합치기 전", serializeState(now.current))) return null;
          mut(() => state);
          track("ax_merge", { added: summary.added.length, updated: summary.updated.length });
        }
        return summary;
      },
      resetDemo: () => {
        if (!guard("Demo Reset 전", serializeState(now.current))) return false;
        setS(defaultState());
        track("demo_reset");
        return true;
      },
      hydrated,
      isEmbedded,
      saveError,
      loadBroken,
    };
  }, [s, projects, archivedProjects, doneActions, hydrated, isEmbedded, saveError, loadBroken, pref, mut, mutProject]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used within AppProvider");
  return v;
}

/* Live clock — "2026.08.31 (일) 14:02:11" and compact mobile variant */
export function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!now) return { full: "", date: "", time: "", compact: "" };
  const days = ["일", "월", "화", "수", "목", "금", "토"];
  const p = (n: number) => String(n).padStart(2, "0");
  const date = `${now.getFullYear()}.${p(now.getMonth() + 1)}.${p(now.getDate())} (${days[now.getDay()]})`;
  const time = `${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
  return { full: `${date} ${time}`, date, time, compact: `${p(now.getMonth() + 1)}.${p(now.getDate())} ${days[now.getDay()]}` };
}

/** "13:52" 같은 짧은 시각 — Data Freshness 표시용 */
export function fmtTime(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
