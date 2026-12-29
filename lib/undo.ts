/* ---------------------------------------------------------------------------
   되돌리기 (v22) — '방금 한 일'만 없던 일로 한다.
   예전에는 그 순간의 프로젝트를 통째로 되살려서, 단계를 옮기고 7초 안에 메모를 남긴 뒤
   되돌리기를 누르면 메모까지 사라졌다. 이제 세 시점(하기 전·한 직후·지금)을 비교해
   그 행동이 바꾼 필드와 그 행동이 더한 이력 줄만 걷어낸다.
--------------------------------------------------------------------------- */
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
    받을 돈과 시안처럼 '같은 id는 나중 것'으로 합치는 목록에 쓴다. 사라진 줄은 '지운 것'으로 남기고,
    지웠다가 되살린 줄은 새 id를 준다 — 옛 id는 다른 기기에 '지운 것'으로 가 있을 수 있다 */
type Row = { id: string; at: string };
const LISTS = [["bills", "deletedBills"], ["proofs", "deletedProofs"]] as const;
export function settleUndo<T extends object>(next: T, was: T, at: string): T {
  let out = next as Record<string, unknown>;
  const before = was as Record<string, unknown>;
  for (const [key, deadKey] of LISTS) {
    const rows = out[key] as Row[] | undefined, old = new Map(((before[key] ?? []) as Row[]).map((r) => [r.id, r]));
    const kept = new Set((rows ?? []).map((r) => r.id)), gone = [...old.keys()].filter((id) => !kept.has(id));
    const changed = (r: Row) => !same(old.get(r.id), r);
    if (!gone.length && !(rows ?? []).some(changed)) continue;
    const dead = new Set([...((before[deadKey] ?? []) as string[]), ...((out[deadKey] ?? []) as string[]), ...gone]), used = new Set([...kept, ...old.keys(), ...dead]);
    const fresh = (id: string) => { let k = id; while (used.has(k)) k += "r"; used.add(k); return k; };
    const list = rows?.map((r) => {
      if (!changed(r)) return r;
      // 받을 돈은 입금과 계산서를 따로 견준다(mergeBill) — 되돌린 쪽의 시각을 새로 적는다
      const o = (old.get(r.id) ?? {}) as Record<string, unknown>, n = r as unknown as Record<string, unknown>;
      const money = key === "bills" && ["amount", "paid", "received"].some((k) => !same(o[k], n[k])), paper = key === "bills" && !same(o.issued, n.issued);
      return { ...r, at, ...(money ? { moneyAt: at } : {}), ...(paper ? { issuedAt: at } : {}), ...(dead.has(r.id) ? { id: fresh(r.id) } : {}) };
    });
    out = { ...out, ...(list ? { [key]: list } : {}), ...(dead.size ? { [deadKey]: [...dead] } : {}) };
  }
  return out as T;
}
