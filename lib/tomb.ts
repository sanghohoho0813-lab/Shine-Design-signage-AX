/* ---------------------------------------------------------------------------
   지운 표시 (v32) — 두 기기를 합칠 때 '지웠다'가 '그 뒤에 적은 것'까지 지우지 않게.
   받을 돈과 시안처럼 사라지면 안 되는 기록에 쓴다. 표시 한 줄: 'id|마지막으로 본 시각|입금·답이 적힌 채로 마지막으로 본 시각'

   · 지우는 사람이 본 모습까지만 지운다. 다른 기기에서 그 뒤에 고쳤거나, 그 사람은 못 본 입금·승인이 적혀 있으면 살아남는다
   · 두 사람이 서로 반대쪽 벌을 지웠으면 둘 다 되살린다 — 다시 겹쳤다고 알리고 사람이 고르게
   · 옛 표시(id만)는 그대로 '지움'으로 본다
--------------------------------------------------------------------------- */
export interface Row { id: string; at: string }
interface Tomb { seen: string; marked: string }
const FOREVER = "9999";
const parse = (t: string): [string, Tomb] => { const [id, seen, m] = t.split("|"); return [id, seen ? { seen, marked: m ?? "" } : { seen: FOREVER, marked: FOREVER }]; };
const write = (id: string, t: Tomb) => (t.seen === FOREVER ? id : `${id}|${t.seen}|${t.marked}`);
const max = (a: string, b: string) => (a > b ? a : b);
export const tomb = <T extends Row>(x: T, marked: boolean) => write(x.id, { seen: x.at, marked: marked ? x.at : "" });

export function mergeTombs(...lists: (string[] | undefined)[]): string[] {
  const m = new Map<string, Tomb>();
  for (const t of lists.flatMap((l) => l ?? [])) { const [id, v] = parse(t), o = m.get(id); m.set(id, o ? { seen: max(o.seen, v.seen), marked: max(o.marked, v.marked) } : v); }
  return [...m].map(([id, t]) => write(id, t));
}

/** group: 함께 하나도 안 남으면 안 되는 묶음 · set: 서로 대신할 수 있는 벌(없으면 null) */
export function mergeRows<T extends Row>(a: T[] | undefined, b: T[] | undefined, dead: string[], how: { same: (x: T, y: T) => T; marked: (x: T) => boolean; group: (x: T) => string; set: (x: T) => string | null }): T[] | undefined {
  if (!a && !b) return undefined;
  const m = new Map((a ?? []).map((x) => [x.id, x]));
  for (const x of b ?? []) { const cur = m.get(x.id); m.set(x.id, cur ? how.same(cur, x) : x); }
  const tombs = new Map(dead.map(parse)), rows = [...m.values()];
  const killed = (x: T) => { const t = tombs.get(x.id); return !!t && x.at <= t.seen && (!how.marked(x) || x.at <= t.marked); };
  const left = new Set(rows.filter((x) => !killed(x)).map(how.group)), ids = (xs: T[] | undefined) => new Set((xs ?? []).map((x) => x.id)), A = ids(a), B = ids(b);
  /* 이쪽에만 살아 있고 저쪽이 지운 줄 — 두 방향에 모두 있고 벌이 다르면, 서로 반대쪽 벌을 지운 것이다 */
  const gone = rows.filter(killed), mine = gone.filter((x) => A.has(x.id) && !B.has(x.id)), theirs = gone.filter((x) => B.has(x.id) && !A.has(x.id));
  const crossed = (x: T) => { const other = mine.includes(x) ? theirs : theirs.includes(x) ? mine : []; return other.some((y) => how.group(y) === how.group(x) && (!left.has(how.group(x)) || (how.set(x) !== null && how.set(y) !== null && how.set(x) !== how.set(y)))); };
  const out = rows.flatMap((x) => {
    if (!killed(x)) return [x];
    const seen = tombs.get(x.id)!.seen;
    // 표시보다 나중 것으로 적어, 아직 옛 표시를 가진 기기와 다시 합쳐도 살아 있게
    return seen !== FOREVER && crossed(x) ? [{ ...x, at: new Date(Date.parse(seen) + 1).toISOString() }] : [];
  });
  return out.length ? out : undefined;
}
