/* ---------------------------------------------------------------------------
   지운 표시 (v32) — 두 기기를 합칠 때 '지웠다'가 '그 뒤에 적은 것'까지 지우지 않게.
   받을 돈과 시안처럼 사라지면 안 되는 기록에 쓴다. 표시 한 줄: 'id|지울 때 본 시각|1(입금·답이 적혀 있었으면)'

   · 지우는 사람이 본 모습까지만 지운다. 다른 기기에서 그 뒤에 고쳤거나, 그 사람은 못 본 입금·승인이 적혀 있으면 살아남는다
   · 두 사람이 서로 반대쪽을 지워 아무것도 안 남으면 둘 다 되살린다 — 다시 겹쳤다고 알리고 사람이 고르게
   · 옛 표시(id만)는 그대로 '지움'으로 본다
--------------------------------------------------------------------------- */
export interface Row { id: string; at: string }
interface Tomb { seen: string; marked: boolean }
const parse = (t: string): [string, Tomb] => { const [id, seen, m] = t.split("|"); return [id, seen ? { seen, marked: m === "1" } : { seen: "9999", marked: true }]; };
const write = (id: string, t: Tomb) => (t.seen === "9999" ? id : `${id}|${t.seen}|${t.marked ? 1 : 0}`);
export const tomb = <T extends Row>(x: T, marked: boolean) => write(x.id, { seen: x.at, marked });

export function mergeTombs(...lists: (string[] | undefined)[]): string[] {
  const m = new Map<string, Tomb>();
  for (const t of lists.flatMap((l) => l ?? [])) { const [id, v] = parse(t), o = m.get(id); m.set(id, o ? { seen: o.seen > v.seen ? o.seen : v.seen, marked: o.marked || v.marked } : v); }
  return [...m].map(([id, t]) => write(id, t));
}

export function mergeRows<T extends Row>(a: T[] | undefined, b: T[] | undefined, dead: string[], how: { same: (x: T, y: T) => T; marked: (x: T) => boolean; group: (x: T) => string }): T[] | undefined {
  if (!a && !b) return undefined;
  const m = new Map((a ?? []).map((x) => [x.id, x]));
  for (const x of b ?? []) { const cur = m.get(x.id); m.set(x.id, cur ? how.same(cur, x) : x); }
  const tombs = new Map(dead.map(parse)), rows = [...m.values()];
  const killed = (x: T) => { const t = tombs.get(x.id); return !!t && x.at <= t.seen && (t.marked || !how.marked(x)); };
  const left = new Set(rows.filter((x) => !killed(x)).map(how.group)), had = (xs: T[] | undefined) => new Set((xs ?? []).map(how.group)), A = had(a), B = had(b);
  const out = rows.flatMap((x) => {
    if (!killed(x)) return [x];
    const g = how.group(x), t = tombs.get(x.id)!;
    // 양쪽 모두 이 묶음에 남긴 것이 있었는데 하나도 안 남았다 = 서로 반대쪽을 지웠다. 표시보다 나중 것으로 적어 다음 합치기에서도 살아 있게
    return !left.has(g) && A.has(g) && B.has(g) && t.seen !== "9999" ? [{ ...x, at: new Date(Date.parse(t.seen) + 1).toISOString() }] : [];
  });
  return out.length ? out : undefined;
}
