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
