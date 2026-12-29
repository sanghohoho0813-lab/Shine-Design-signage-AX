/* ---------------------------------------------------------------------------
   시안과 승인 (v32) — 이 회사의 가장 큰 병목은 '승인 대기'다. 몇 차를 언제 보냈고 며칠째 답이 없는지,
   누가 언제 승인했는지가 카톡 대화방에 흩어져 있었다. 승인 기록이 없으면 재작업 때 책임도 흐려진다. 순수 함수.

   · 차수는 보낸 순서다. 답은 둘뿐이다 — 승인 / 수정 요청
   · 승인본은 '승인된 가장 높은 차수'다. 그 뒤에 새 차수를 보냈으면 '검토 중'이라고 함께 말한다
   · 여기 적는 것은 우리가 받은 답의 기록이다. 고객이 이 앱에서 승인하는 것이 아니다
--------------------------------------------------------------------------- */
import { STAGES, type Project, type Proof } from "./data";
import { daysBetween, isDate, shortDate } from "./date";

export const PROOF_HOW = ["카톡·문자", "이메일", "직접 보여줌"] as const;
/** 보낸 뒤(또는 수정 요청을 받은 뒤) 이 일수가 지나면 알린다 */
export const PROOF_DAYS = 3;

export type ProofState = "답 기다림" | "승인" | "수정 요청";
export const proofState = (x: Pick<Proof, "answer">): ProofState => (!x.answer ? "답 기다림" : x.answer.ok ? "승인" : "수정 요청");
/** 높은 차수가 앞. 같은 차수가 둘이면 나중에 보낸 것이 앞 */
export const byRev = (p: Pick<Project, "proofs">): Proof[] => [...(p.proofs ?? [])].sort((a, b) => b.rev - a.rev || (a.on < b.on ? 1 : -1));
export const lastProof = (p: Pick<Project, "proofs">): Proof | null => byRev(p)[0] ?? null;
export const approvedProof = (p: Pick<Project, "proofs">): Proof | null => byRev(p).find((x) => x.answer?.ok) ?? null;
export const nextRev = (p: Pick<Project, "proofs">) => (lastProof(p)?.rev ?? 0) + 1;

export interface ProofWait { proof: Proof; days: number; /** 우리가 할 차례(수정 시안)인지, 고객이 답할 차례인지 */ turn: "고객" | "우리" }
/** 지금 누구 차례인지. 승인됐거나, 설치·완료까지 간 일이면 null */
export function proofWait(p: Pick<Project, "proofs" | "stage">, today: string): ProofWait | null {
  const x = lastProof(p);
  if (!x || x.answer?.ok || STAGES.indexOf(p.stage) >= STAGES.indexOf("설치")) return null;
  return x.answer ? { proof: x, days: Math.max(0, daysBetween(x.answer.on, today)), turn: "우리" } : { proof: x, days: Math.max(0, daysBetween(x.on, today)), turn: "고객" };
}

/** 제작에 넘길 때 볼 것. 시안을 기록하지 않는 프로젝트에는 아무 말도 하지 않는다 */
export function proofGate(p: Pick<Project, "proofs"> | undefined): { line: string | null; warn: string | null } {
  if (!p?.proofs?.length) return { line: null, warn: null };
  const ok = approvedProof(p), last = lastProof(p)!;
  const line = ok ? `${ok.rev}차 (${ok.answer!.on.replace(/-/g, ".")} 승인)` : null;
  if (!ok) return { line, warn: last.answer ? `${last.rev}차 시안에 수정 요청을 받은 상태입니다. 승인된 시안이 아직 없습니다.` : `${last.rev}차 시안의 답을 기다리는 중입니다. 승인된 시안이 아직 없습니다.` };
  if (last.rev > ok.rev) return { line, warn: `${last.rev}차 시안이 ${last.answer ? "수정 요청을 받은" : "답을 기다리는"} 상태입니다. 승인본은 ${ok.rev}차입니다. 어느 것으로 제작할지 확인하세요.` };
  return { line, warn: null };
}

export function proofLine(p: Pick<Project, "proofs" | "stage">, today: string): string {
  const x = lastProof(p);
  if (!x) return "아직 보낸 시안이 없습니다";
  if (x.answer?.ok) return `${x.rev}차 승인 · ${shortDate(x.answer.on)}${x.answer.who ? ` ${x.answer.who}` : ""}`;
  const w = proofWait(p, today), d = w ? (w.days ? `${w.days}일째` : "오늘") : "";
  return x.answer ? `${x.rev}차 수정 요청 · ${shortDate(x.answer.on)}${d ? ` · ${d}` : ""}` : `${x.rev}차 보냄 · ${shortDate(x.on)}${d ? ` · ${d}${w!.days ? " 답 없음" : ""}` : ""}`;
}

export function proofMessage(p: Pick<Project, "name">, x: Pick<Proof, "rev" | "note">, company: { name: string; tel: string }, again = false): string {
  return [
    `안녕하세요, ${company.name}입니다.`,
    again ? `앞서 보내 드린 ${p.name} ${x.rev}차 시안을 확인하셨는지 여쭙습니다.` : `${p.name} ${x.rev}차 시안을 보내 드립니다.`,
    ...(!again && x.note?.trim() ? ["", "■ 이번에 바뀐 점", x.note.trim(), ""] : []),
    "이대로 좋으시면 '승인'이라고, 고칠 곳이 있으면 그 내용을 답장으로 알려 주세요.",
    "승인해 주시면 바로 제작에 들어갑니다. 제작이 시작된 뒤에는 바꾸기 어려울 수 있습니다.",
    `문의 ${company.tel}`,
  ].join("\n");
}

export function normalizeProof(raw: unknown): Proof | null {
  if (typeof raw !== "object" || raw === null) return null;
  const x = raw as Record<string, unknown>, s = (v: unknown) => (typeof v === "string" ? v : "");
  const rev = Math.round(Number(x.rev)), time = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : "");
  if (!s(x.id) || !isDate(x.on) || !Number.isFinite(rev) || rev < 1) return null;
  const at = time(x.at) || new Date(0).toISOString(), a = typeof x.answer === "object" && x.answer !== null ? (x.answer as Record<string, unknown>) : null;
  const photos = Array.isArray(x.photos) ? x.photos.filter((v): v is string => typeof v === "string") : [];
  return {
    id: s(x.id), at, made: time(x.made) || at, rev, on: x.on, how: s(x.how) || "카톡·문자",
    ...(s(x.by) ? { by: s(x.by) } : {}), ...(s(x.note) ? { note: s(x.note) } : {}), ...(photos.length ? { photos } : {}),
    ...(a && isDate(a.on) ? { answer: { ok: a.ok === true, on: a.on, at: time(a.at) || at, ...(s(a.who) ? { who: s(a.who) } : {}), ...(s(a.note) ? { note: s(a.note) } : {}), ...(s(a.by) ? { by: s(a.by) } : {}) } } : {}),
  };
}
/** 합치기 — 같은 줄은 나중에 고친 것. 두 기기에서 같은 차수를 같은 날 보냈다고 적었으면 같은 시안이다: 한 줄로 모으고, 받은 답·바뀐 점·그림은 어느 쪽 것이든 살린다.
    날짜가 다르면 다른 시안일 수 있으니 둘 다 둔다 — 승인 기록이 조용히 사라지는 것보다 두 줄이 보이는 편이 낫다 */
export function mergeProofs(a: Proof[] | undefined, b: Proof[] | undefined, dead: string[]): { rows: Proof[] | undefined; dead: string[] } {
  if (!a && !b) return { rows: undefined, dead };
  const m = new Map((a ?? []).map((x) => [x.id, x]));
  for (const x of b ?? []) { const cur = m.get(x.id); if (!cur || x.at > cur.at) m.set(x.id, x); }
  const drop: string[] = [], by = new Map<string, Proof>();
  for (const x of [...m.values()].filter((y) => !dead.includes(y.id)).sort((p, q) => Number(!!q.answer) - Number(!!p.answer) || (p.at !== q.at ? (p.at < q.at ? 1 : -1) : p.id < q.id ? -1 : 1))) {
    const k = `${x.rev}|${x.on}`, base = by.get(k);
    if (!base) { by.set(k, x); continue; }
    const id = base.id < x.id ? base.id : x.id, photos = [...new Set([...(base.photos ?? []), ...(x.photos ?? [])])], note = base.note ?? x.note;
    drop.push(id === base.id ? x.id : base.id);
    // 모은 줄이 원래 어느 줄보다도 나중이어야, 상대 기기가 다시 합칠 때 이 줄로 바뀐다
    by.set(k, { ...base, id, at: new Date(Date.parse(base.at > x.at ? base.at : x.at) + 1).toISOString(), ...(note ? { note } : {}), ...(photos.length ? { photos } : {}) });
  }
  const rows = [...by.values()].sort((x, y) => x.rev - y.rev || (x.on !== y.on ? (x.on < y.on ? -1 : 1) : x.id < y.id ? -1 : 1));
  return { rows: rows.length ? rows : undefined, dead: [...dead, ...drop] };
}
