/* ---------------------------------------------------------------------------
   PILOT 결과 보고서 (v28) — 이미 남은 기록에서 센 것만 싣는다. 순수 함수.
   원칙: 개선율을 만들지 않는다. Baseline과 지금을 나란히 놓고, 그 숫자가 몇 건에서 나왔는지와 한계를 함께 적는다.
--------------------------------------------------------------------------- */
import type { Activity } from "./activity";
import { isVoid, type Project } from "./data";
import type { BaselineSnapshot, WeeklyReview } from "./state";
import { addDays, dayOf, daysBetween, mondayOf } from "./date";
import { firstSentAt, sentAt } from "./quote";
import { activeWeeks, weekStats, type WeekStats } from "./weekly";

export interface ReportWeek { monday: string; stats: WeekStats; rate: number | null; reviewed: boolean }
export interface PilotReport {
  since: string;
  days: number;
  weeks: ReportWeek[];
  activeWeeks: number;
  usedDays: number;
  people: { name: string; count: number }[];
  counts: { created: number; done: number; moved: number; quotes: number; notes: number; photos: number; handled: number; orders: number };
  /** 문의에서 첫 견적까지 — 이 기간에 보낸 건만, 건수와 함께 */
  lead: { avg: number | null; n: number; min: number | null; max: number | null };
  baseline: BaselineSnapshot | null;
  /** 할 일 확인률 평균 — 점검을 저장한 주만 */
  rate: number | null;
  /** 사람이 읽고 판단할 것. 숫자가 좋아 보여도 빠뜨리지 않는다 */
  cautions: string[];
  /** 4주를 채웠는지 */
  enough: boolean;
}

export function buildReport(input: { projects: Project[]; activity: Activity[]; reviews: WeeklyReview[]; baselines: BaselineSnapshot[]; since: string; today: string; lastBackupAt?: string | null }): PilotReport {
  const { today } = input;
  const since = dayOf(input.since), from = mondayOf(since);
  // 날짜가 아니라 시작한 시각부터 센다 — 그날 아침에 시연한 기록이 섞이지 않게 (증빙 화면과 같은 기준)
  const within = (at: string | undefined): at is string => !!at && at >= input.since && dayOf(at) <= today;
  // 스팸·중복·잘못 입력은 일이 아니다. 목록에서도, 그 건에서 나온 기록에서도 뺀다 (지금 값 KPI와 같은 기준)
  const drop = new Set(input.projects.filter(isVoid).map((p) => p.id)), projects = input.projects.filter((p) => !drop.has(p.id));
  const all = input.activity.filter((a) => !a.projectId || !drop.has(a.projectId));
  const inside = all.filter((a) => within(a.at) && a.kind !== "baseline");
  const ours = inside.filter((a) => !a.external);
  const weeks: ReportWeek[] = [];
  for (let m = from; m <= today && weeks.length < 1000; m = addDays(m, 7)) {
    const r = input.reviews.find((x) => x.week === m);
    weeks.push({ monday: m, stats: weekStats(inside, m), rate: r?.use.rate ?? null, reviewed: !!r });
  }
  const n = (k: Activity["kind"]) => inside.filter((a) => a.kind === k).length;
  const people = new Map<string, number>();
  ours.forEach((a) => { if (a.by) people.set(a.by, (people.get(a.by) ?? 0) + 1); });
  const leads = projects.map((p) => {
    const a = p.stageLog?.find((l) => l.stage === "문의")?.at, b = firstSentAt(p);
    // 보낸 날이 이 기간 안이고, 적은 것도 PILOT을 시작한 뒤인 건만
    return a && b && dayOf(b) >= since && (p.quotes ?? []).some((q) => sentAt(q) === b && within(q.sent!.at)) ? Math.max(0, (Date.parse(b) - Date.parse(a)) / 86400000) : null;
  }).filter((x): x is number => x !== null);
  const rates = weeks.map((w) => w.rate).filter((x): x is number => x !== null);
  const days = daysBetween(since, today) + 1, active = activeWeeks(inside, input.since);
  // PILOT을 시작하기 전에 찍은 스냅샷에는 시연 값이 들어 있을 수 있다
  const baseline = [...input.baselines].filter((b) => b.stage !== "DEMO" && b.at >= input.since).sort((a, b) => (a.at < b.at ? -1 : 1))[0] ?? null;
  const rate = rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null;
  const enough = days >= 28 && active >= 4;
  const live = projects.filter((p) => p.stage !== "완료" || (p.stageLog ?? []).some((l) => l.stage === "완료" && within(l.at)));
  const costed = live.filter((p) => p.costs).length;

  const cautions: string[] = [];
  if (!enough) cautions.push(`아직 4주를 채우지 못했습니다(${days}일 · 기록이 있는 주 ${active}주). 아래 값은 중간 확인용입니다.`);
  if (!baseline) cautions.push("비교할 Baseline이 없습니다. 증빙·리포트에서 지금 값을 스냅샷으로 남겨 두어야 다음에 견줄 수 있습니다.");
  if (leads.length < 5) cautions.push(`문의에서 견적까지 잰 건이 ${leads.length}건입니다. 다섯 건이 되기 전에는 한 건의 사정에 평균이 크게 흔들립니다.`);
  if (live.length && costed < live.length) cautions.push(`원가를 넣은 프로젝트는 ${live.length}건 중 ${costed}건입니다. Margin은 넣은 건만으로 계산됩니다.`);
  if (rate !== null && rate < 30) cautions.push(`할 일 확인률 평균이 ${rate}%로 30%에 못 미칩니다. 사람이 아니라 화면을 다시 설계할 기준에 해당합니다.`);
  if (people.size <= 1 && ours.length > 0) cautions.push(people.size ? "이름이 남은 기록이 한 사람 것뿐입니다. 팀 전체의 사용으로 보기 어렵습니다." : "기록에 이름이 남아 있지 않습니다. 누가 썼는지는 알 수 없습니다.");
  cautions.push("데이터는 이 기기에 저장된 것입니다. 다른 기기의 기록은 합친 것만 들어 있습니다.");

  return {
    since, days, weeks, activeWeeks: active,
    usedDays: new Set(ours.map((a) => dayOf(a.at))).size,
    people: [...people].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    counts: {
      created: n("create"), done: n("done"), moved: n("stage"), quotes: n("quote"), notes: n("note"), orders: n("order"),
      photos: projects.flatMap((p) => p.photos ?? []).filter((x) => within(x.at)).length,
      handled: weeks.reduce((s, w) => s + w.stats.handled, 0),
    },
    lead: { avg: leads.length ? leads.reduce((a, b) => a + b, 0) / leads.length : null, n: leads.length, min: leads.length ? Math.min(...leads) : null, max: leads.length ? Math.max(...leads) : null },
    baseline, rate, cautions, enough,
  };
}
