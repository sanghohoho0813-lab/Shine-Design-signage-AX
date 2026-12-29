/* ---------------------------------------------------------------------------
   오늘 할 일 (v20에서 대시보드 밖으로 분리) — 데이터에서 규칙으로 뽑은 실행 목록.
   대시보드·주간 점검이 같은 함수를 쓴다. 순수 함수, LLM 없음.
--------------------------------------------------------------------------- */
import { CLOSEOUT_DOCS, costTotal, type Project } from "./data";
import type { ActionRecord, ActionState, Inquiry } from "./state";
import type { ResolvedBid } from "./bids";
import type { ResolvedOrder } from "./production";
import { lastTouched } from "./merge";
import { outsideTouches } from "./activity";
import { addDays, daysBetween, dayOf, isDate, shortDate } from "./date";
import { buildClients, months } from "./client";
import { dateLabel, gist, nextDue } from "./note";
import { billRows, needsInvoice } from "./bill";
import { PROOF_DAYS, proofWait } from "./proof";
import { DRAFT_DAYS, REPLY_DAYS, draftOf, sheetHref, validUntil, waitingReply } from "./quote";

export interface TodoItem {
  id: string;
  label: string;
  why: string;
  href: string;
  tone: string;
  /** 급한 정도 — 목록이 길어지면 위에서부터 보여준다 (v22) */
  weight: number;
  /** 이 일을 맡은 사람(프로젝트 담당). '내 담당만' 보기에 쓴다 */
  owner?: string;
  /** 처리 기록에 남길 이름 — 제목에 메모 글이 들어간 일은 따로 정한다(증빙에는 메모를 싣지 않는다) */
  log?: string;
}

/** 이 일수 동안 아무 기록이 없으면 '멈춘 프로젝트' */
export const STALE_DAYS = 7;
/** 이 일수 동안 백업이 없으면 알린다 */
export const BACKUP_DAYS = 7;

export const proofHref = (id: string) => `/ax/pipeline?open=${encodeURIComponent(id)}&view=proof`;
export const moneyHref = (id?: string) => `/ax/money${id ? `?p=${encodeURIComponent(id)}` : ""}`;
export const openProject = (id: string) => `/ax/pipeline?open=${encodeURIComponent(id)}`;

/** 처리 상태의 유효 기간. '완료'로 표시해도 조건이 그대로면 다음 날 다시 뜬다 —
    예전에는 한 번 완료한 할 일이 몇 주 뒤 같은 문제가 생겨도 영원히 완료로 남았다 */
const KEEP_DAYS: Partial<Record<ActionState, number>> = { done: 1, hold: 3, skip: 14 };
export function effectiveState(rec: ActionRecord | undefined, today: string): { state: ActionState; reopened: boolean } {
  if (!rec) return { state: "todo", reopened: false };
  const keep = KEEP_DAYS[rec.state];
  if (keep !== undefined && daysBetween(dayOf(rec.at), today) >= keep) return { state: "todo", reopened: true };
  return { state: rec.state, reopened: false };
}

/** 며칠째 조용한지. 시각 기록이 하나도 없는 건(시연 시드)은 판단하지 않는다 */
export function quietDays(p: Project, today: string, outside?: Map<string, string>): number | null {
  const own = lastTouched(p);
  if (!own) return null;
  // 언제 다시 볼지 정해 둔 건은 멈춘 것이 아니다 (v29)
  if (nextDue(p, today)) return 0;
  // 발주 상태나 문의 응대도 그 프로젝트의 움직임이다
  const days = [own, outside?.get(p.id)].filter((x): x is string => !!x).map((x) => daysBetween(dayOf(x), today));
  return Math.min(...days);
}

export function buildTodo(input: {
  projects: Project[];
  /** 거래처의 마지막 연락을 셀 때만 — 치운 일도 최근에 한 일이다 */
  archived?: Project[];
  inquiries: Inquiry[];
  bids: ResolvedBid[];
  orders: ResolvedOrder[];
  team: string[];
  today: string;
  /** 직원 역할 — 견적·원가는 대표만 여는 화면이라 그 할 일을 만들지 않는다. 다 만든 뒤에 빼면 그 때문에 숨긴 '멈춤'까지 사라진다 */
  staff?: boolean;
  /** v21 — 점검할 주가 있으면 (lib/weekly.ts dueReview) */
  review?: { week: string; last: boolean } | null;
  /** 실데이터 모드 — 백업 알림은 잃으면 안 되는 데이터가 있을 때만 */
  backup?: { real: boolean; lastBackupAt: string | null; since: string | null };
}): TodoItem[] {
  const { projects, inquiries, bids, orders, team, today, staff } = input;
  const raw: (Omit<TodoItem, "weight" | "owner"> & { owner?: string })[] = [];
  const out = raw;
  const active = projects.filter((p) => p.stage !== "완료");
  const outside = outsideTouches(orders, inquiries);

  active
    .filter((p) => p.risk === "높음")
    .forEach((p) => out.push({ id: "risk-" + p.id, label: `${p.client} 일정 확인`, why: p.riskNote ?? "리스크 높음", href: openProject(p.id), tone: "var(--ic-risk)" }));
  orders
    .filter((m) => m.status === "검수대기")
    .forEach((m) => out.push({ id: "qc-" + m.id, label: `${m.partner} 검수 처리`, why: `${m.item} · 납기 ${m.due}`, href: "/ax/production", tone: "var(--ic-sales)" }));
  inquiries
    .filter((q) => q.axStatus === "접수")
    .forEach((q) => out.push({ id: "inq-" + q.id, label: "신규 문의 응대", why: [q.org || q.clientType, q.projectType, q.name].filter(Boolean).join(" · "), href: openProject("pi-" + q.id), tone: "var(--ic-overview)" }));
  if (!staff) active
    .filter((p) => p.costs && p.budget > 0 && costTotal(p.costs) > 0 && (p.budget - costTotal(p.costs)) / p.budget < 0.25)
    .forEach((p) =>
      out.push({
        id: "mg-" + p.id,
        label: `${p.client} 견적 재검토`,
        why: `예상 Margin ${(((p.budget - costTotal(p.costs)) / p.budget) * 100).toFixed(1)}% — 목표 미달`,
        href: "/ax/quotes",
        tone: "var(--ic-sales)",
      }),
    );
  // 입찰: 결과가 없는 건 중 마감이 가장 가까운 것 + 마감 D-7 이내 전부
  [...bids]
    .filter((b) => !b.record?.result)
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
    .forEach((b, i) => {
      const days = isDate(b.deadline) ? daysBetween(today, b.deadline) : 999;
      if (i !== 0 && days > 7) return;
      out.push({
        id: "bid-" + b.id,
        label: days < 0 ? `${b.institution} 입찰 결과 입력` : `${b.institution} 입찰 서류 점검`,
        why: `마감 ${b.deadline}${days >= 0 ? ` (D-${days})` : " (마감 지남)"} · 준비도 ${b.readiness}%`,
        href: "/ax/bids",
        tone: "var(--ic-crm)",
      });
    });
  // v15 — 지난 납기 · 원가 미입력 (Schedule Guard · Margin Guard 규칙)
  active
    .filter((p) => isDate(p.deadline) && p.deadline < today)
    .forEach((p) => out.push({ id: "late-" + p.id, label: `${p.client} 납기 조정 또는 완료 처리`, why: `납기 ${p.deadline} 지남 · 현재 ${p.stage}`, href: openProject(p.id), tone: "var(--ic-risk)" }));
  if (!staff) active
    .filter((p) => !p.costs && p.stage !== "문의")
    .forEach((p) => out.push({ id: "cost-" + p.id, label: `${p.client} 원가 입력`, why: `${p.stage} 단계인데 원가 7항목이 비어 있음 — Margin 계산 불가`, href: "/ax/quotes", tone: "var(--ic-sales)" }));
  // v19 — 담당자 없는 진행 프로젝트 (문의·CSV로 들어온 건)
  active
    .filter((p) => p.owner === "미배정" || !team.includes(p.owner))
    .forEach((p) =>
      out.push({
        id: "own-" + p.id,
        label: `${p.client} 담당자 배정`,
        why: p.owner === "미배정" ? `${p.stage} 단계 · 아직 맡은 사람이 없음` : `'${p.owner}' — 팀 목록에 없는 이름`,
        href: openProject(p.id),
        tone: "var(--ic-sales)",
      }),
    );
  // v23 — 견적: 쓰다 만 것 · 보내고 답이 없는 것. '견적·승인 대기'가 이 회사의 가장 큰 병목이다
  active.forEach((p) => {
    const d = draftOf(p);
    const age = d ? daysBetween(dayOf(d.createdAt), today) : 0;
    if (d && !staff && age >= DRAFT_DAYS) out.push({ id: "qd-" + p.id, label: `${p.client} 견적서 마무리해서 보내기`, why: `${d.rev}차 견적서를 쓰기 시작한 지 ${age}일`, href: sheetHref(p.id, d.id), tone: "var(--ic-sales)" });
    const w = waitingReply(p, today, [lastTouched(p), outside.get(p.id) ?? ""].sort().pop());
    if (w && (w.expired || (w.quiet >= REPLY_DAYS && !nextDue(p, today))))
      out.push({ id: "qw-" + p.id, label: `${p.client} 견적 답변 확인`, why: `${shortDate(w.quote.sent!.on)} 보냄 · ${w.quiet}일째 소식 없음 · 유효기간 ${shortDate(validUntil(w.quote))}${w.expired ? " 지남" : "까지"}`, href: openProject(p.id), tone: "var(--ic-sales)" });
  });
  // v32 — 시안: 답이 없는 것 · 수정 요청을 받고 새 차수를 안 보낸 것. 언제 다시 볼지 정해 뒀으면 재촉하지 않는다
  active.forEach((p) => {
    const w = proofWait(p, today);
    if (!w || w.days < PROOF_DAYS || nextDue(p, today)) return;
    if (w.turn === "고객") out.push({ id: "pf-" + w.proof.id, label: `${p.client} 시안 답변 확인`, why: `${w.proof.rev}차 시안을 ${dateLabel(w.proof.on)}에 보냄 · ${w.days}일째 답 없음`, href: proofHref(p.id), tone: "var(--ic-ops)", owner: p.owner });
    else out.push({ id: "pr-" + w.proof.id, label: `${p.client} 수정 시안 보내기`, why: `${dateLabel(w.proof.answer!.on)}에 수정 요청 받음 · ${w.days}일째`, href: proofHref(p.id), tone: "var(--ic-ops)", owner: p.owner });
  });
  // v20 — 조용히 멈춘 프로젝트. 다른 이유로 이미 떠 있는 건은 한 번만 말한다
  active.forEach((p) => {
    const n = quietDays(p, today, outside);
    if (n === null || n < STALE_DAYS || out.some((t) => ["late-", "risk-", "qd-", "qw-"].some((k) => t.id === k + p.id) || /^p[fr]-/.test(t.id) && t.href === proofHref(p.id))) return;
    out.push({ id: "stale-" + p.id, label: `${p.client} 진행 상황 확인`, why: `${n}일째 기록 없음 · ${p.stage} · ${p.owner}`, href: openProject(p.id), tone: "var(--ic-system)" });
  });
  // v20 — 완료했지만 증빙이 덜 모인 건 (완료 후 30일까지만 재촉한다)
  projects
    .filter((p) => p.stage === "완료")
    .forEach((p) => {
      // 이미 완료된 채 들어온 건(옛 목록 가져오기)은 언제 끝났는지 모른다 — 재촉하지 않는다
      if (p.stageLog?.[0]?.stage === "완료") return;
      const at = [...(p.stageLog ?? [])].reverse().find((l) => l.stage === "완료")?.at;
      if (!at || daysBetween(dayOf(at), today) > 30) return;
      const left = CLOSEOUT_DOCS.filter((d) => !p.closeout?.[d]);
      if (left.length) out.push({ id: "doc-" + p.id, label: `${p.client} 완료 증빙 챙기기`, why: `남은 증빙: ${left.join(" · ")}`, href: "/ax/evidence#closeout", tone: "var(--ic-evidence)" });
    });
  // v26 — 다시 연락할 거래처. 하루에 한 곳만: 급하지 않은 일이 목록을 덮지 않게
  const recall = input.backup?.real ? buildClients(projects, input.archived ?? [], today).filter((c) => c.recall !== null && c.note).sort((a, b) => b.recall! - a.recall!)[0] : undefined;
  if (recall) out.push({ id: "cl-" + recall.note!, label: `${recall.name}에 안부 전화`, why: `마지막 기록 뒤 ${months(recall.recall!)} — 설치한 사인 상태와 추가 계획을 물어보세요`, href: "/ax/clients", tone: "var(--ic-crm)" });
  // v30 — 받을 돈. 받기로 한 날이 지났는데 안 들어온 것 · 일은 끝났는데 세금계산서를 안 낸 것. 대표만 본다
  if (!staff) billRows(projects, input.archived ?? [], today).forEach(({ p, b, state, late }) => {
    if (state === "지남") out.push({ id: "bill-" + b.id, label: `${p.client} ${b.name} 입금 확인`, why: `${dateLabel(b.due!)}까지 받기로 함 · ${late}일 지남${b.issued ? "" : " · 세금계산서 발행 기록 없음"}`, href: moneyHref(p.id), tone: "var(--ic-sales)", owner: p.owner });
    else if (needsInvoice(p, b, today)) out.push({ id: "inv-" + b.id, label: `${p.client} ${b.name} 세금계산서 발행`, why: b.paid ? `${dateLabel(b.paid)} 입금됐는데 계산서를 낸 기록이 없습니다` : `완료한 프로젝트입니다${b.due ? ` · ${dateLabel(b.due)}까지 받기로 함` : " · 받기로 한 날도 정해 두세요"}`, href: moneyHref(p.id), tone: "var(--ic-evidence)", owner: p.owner });
  });
  // v29 — 사람이 적어 둔 '다시 볼 날'. 완료한 프로젝트에도 남길 수 있다(하자 확인·잔금)
  projects.forEach((p) => p.notes?.forEach((n) => {
    if (!n.due || n.due > today || (n.done && dayOf(n.dueAt ?? n.at) !== today)) return;
    const late = daysBetween(n.due, today);
    out.push({ id: "do-" + n.id, label: `${p.client} — ${gist(n.text)}`, log: `${p.client} 다시 보기`, why: `${dateLabel(n.due)}에 보기로 한 일${late ? ` · ${late}일 지남` : ""}${n.by ? ` · ${n.by}` : ""}`, href: openProject(p.id), tone: "var(--ic-ai)", owner: n.by ?? p.owner });
  }));
  if (input.review)
    out.push({
      id: "week-" + input.review.week,
      label: input.review.last ? "지난주 점검 마무리하기" : "이번 주 점검하기",
      why: "5분 — 멈춘 프로젝트와 다음 주 납기를 함께 보고 결정한 것을 한 줄 남깁니다",
      href: `/ax/weekly?week=${input.review.week}`,
      tone: "var(--ic-ai)",
    });
  // v20 — 백업. 브라우저 저장이라 지워지면 끝이다
  const b = input.backup;
  if (b?.real && projects.length > 0) {
    const base = b.lastBackupAt ?? b.since;
    const n = base ? daysBetween(dayOf(base), today) : BACKUP_DAYS;
    if (n >= BACKUP_DAYS)
      out.push({
        // 날짜를 넣어 매주 새 할 일이 되게 한다
        id: "backup-" + (base ? addDays(dayOf(base), BACKUP_DAYS) : today),
        label: "데이터 백업 내려받기",
        why: b.lastBackupAt ? `마지막 백업 ${n}일 전 — 이 데이터는 이 브라우저에만 있습니다` : "아직 백업한 적이 없습니다 — 이 데이터는 이 브라우저에만 있습니다",
        href: "/ax/settings#backup",
        tone: "var(--ic-system)",
      });
  }
  // 고객이 기다리는 일 > 이미 늦은 일 > 위험 > 곧 닥칠 일 > 챙길 일. 같은 무게면 규칙 순서 그대로
  const WEIGHT: [RegExp, number][] = [[/^inq-/, 90], [/^do-/, 88], [/^late-/, 85], [/^bill-/, 78], [/^inv-/, 58], [/^risk-/, 80], [/^qw-/, 75], [/^pf-/, 74], [/^pr-/, 73], [/^qd-/, 72], [/^qc-/, 70], [/^backup-/, 65], [/^bid-/, 62], [/^week-/, 60], [/^own-/, 55], [/^mg-/, 50], [/^cost-/, 45], [/^stale-/, 40], [/^doc-/, 30], [/^cl-/, 20]];
  const ownerOf = new Map(projects.map((p) => [p.id, p.owner]));
  const orderProject = new Map(orders.map((o) => [o.id, o.projectId]));
  return raw
    .map((t) => {
      const ref = t.id.replace(/^[a-z]+-/, "");
      const pid = t.id.startsWith("qc-") ? orderProject.get(ref) : t.id.startsWith("inq-") ? "pi-" + ref : ref;
      return { ...t, weight: WEIGHT.find(([re]) => re.test(t.id))?.[1] ?? 50, owner: t.owner ?? (pid ? ownerOf.get(pid) : undefined) };
    })
    .sort((a, b) => b.weight - a.weight);
}
