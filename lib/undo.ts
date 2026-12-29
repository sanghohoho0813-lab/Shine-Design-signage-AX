/* ---------------------------------------------------------------------------
   되돌리기 (v22) — '방금 한 일'만 없던 일로 한다.
   예전에는 그 순간의 프로젝트를 통째로 되살려서, 단계를 옮기고 7초 안에 메모를 남긴 뒤
   되돌리기를 누르면 메모까지 사라졌다. 이제 세 시점(하기 전·한 직후·지금)을 비교해
   그 행동이 바꾼 필드와 그 행동이 더한 이력 줄만 걷어낸다.
--------------------------------------------------------------------------- */
import { mergeTombs, tomb, type Row } from "./tomb";

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function revertChange<T extends object>(before: T, after: T, current: T): T {
  const out = { ...current } as Record<string, unknown>;
  const b = before as Record<string, unknown>, a = after as Record<string, unknown>, c = current as Record<string, unknown>;
  for (const k of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (k === "updatedAt" || same(b[k], a[k])) continue; // 이 행동이 건드리지 않은 필드는 지금 값 그대로
    if (same(c[k], a[k])) {
      if (b[k] === undefined) delete out[k];
      else out[k] = b[k];
      continue;
    }
    // 그 뒤에 또 바뀐 이력 — 이 행동이 더한 줄만 빼고, 지운 줄은 되살린다
    if (Array.isArray(a[k]) || Array.isArray(b[k])) {
      const bs = (b[k] ?? []) as unknown[], as = (a[k] ?? []) as unknown[];
      const added = as.filter((x) => !bs.some((y) => same(x, y)));
      const removed = bs.filter((x) => !as.some((y) => same(x, y)));
      const next = [...((c[k] ?? []) as unknown[]).filter((x) => !added.some((y) => same(x, y))), ...removed];
      next.sort((x, y) => { const p = (x as { at?: string }).at ?? "", q = (y as { at?: string }).at ?? ""; return p < q ? -1 : p > q ? 1 : 0; });
      if (next.length || b[k] !== undefined) out[k] = next;
      else delete out[k];
    }
    // 그 뒤에 다른 값으로 바뀐 필드는 나중 것이 맞다 — 건드리지 않는다
  }
  return out as T;
}

/** 되돌린 것도 '지금 고친 것'이다(v30) — 그 사이 다른 기기와 합쳤다면, 옛 시각 그대로는 되돌리기 전 모습이 다시 이긴다.
    받을 돈과 시안에 쓴다. 되돌려 없어진 줄은 '지운 표시'를 남기고(lib/tomb.ts), 되살아난 줄은 지금 시각을 얻어 그 표시보다 나중이 된다 */
const LISTS = [["bills", "deletedBills", "paid"], ["proofs", "deletedProofs", "answer"]] as const;
const CLOCKS = [["amount", "amountAt"], ["paid", "paidAt"], ["received", "paidAt"], ["issued", "issuedAt"]] as const;
type Loose = Row & Record<string, unknown>;
export function settleUndo<T extends object>(next: T, was: T, at: string): T {
  let out = next as Record<string, unknown>;
  const before = was as Record<string, unknown>;
  for (const [key, deadKey, mark] of LISTS) {
    const rows = out[key] as Loose[] | undefined, old = new Map(((before[key] ?? []) as Loose[]).map((r) => [r.id, r]));
    const kept = new Set((rows ?? []).map((r) => r.id)), gone = [...old.values()].filter((r) => !kept.has(r.id));
    const changed = (r: Loose) => !same(old.get(r.id), r);
    if (!gone.length && !(rows ?? []).some(changed)) continue;
    const list = rows?.map((r) => {
      if (!changed(r)) return r;
      const o = old.get(r.id) ?? ({} as Loose);
      return { ...r, at, ...(key === "bills" ? Object.fromEntries(CLOCKS.filter(([f]) => !same(o[f], r[f])).map(([, k]) => [k, at])) : {}) };
    });
    const dead = mergeTombs(before[deadKey] as string[] | undefined, out[deadKey] as string[] | undefined, gone.map((r) => tomb(r, !!r[mark])));
    out = { ...out, ...(list ? { [key]: list } : {}), ...(dead.length ? { [deadKey]: dead } : {}) };
  }
  return out as T;
}
