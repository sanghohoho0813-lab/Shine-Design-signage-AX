"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useApp } from "@/lib/store";
import { useActivity, useKpiNow, todayIso } from "@/lib/hooks";
import { COMPANY } from "@/lib/company";
import { MONEY_KPIS } from "@/lib/kpi";
import { dayOf, shortDate } from "@/lib/date";
import { buildReport, type PilotReport } from "@/lib/report";
import { useDraft } from "@/lib/useDraft";
import { track } from "@/lib/events";
import { toast } from "@/components/Toast";
import { PageHeader } from "@/components/ax/PageHeader";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { EmptyState } from "@/components/ax/EmptyState";
import { PaperPreview } from "@/components/ax/quote/PaperPreview";

/* ---------------------------------------------------------------------------
   PILOT 결과 보고서 (v28) — 4주를 쓴 뒤 '그래서 어땠나'에 답하는 한 장.
   숫자는 전부 기록에서 세고, 사람은 세 칸만 적는다(좋아진 것 · 불편한 것 · 다음). 한계는 지울 수 없다.
--------------------------------------------------------------------------- */
const dot = (d: string) => d.replace(/-/g, ".");
const FIELDS = [["good", "좋아진 것", "예: 견적 답변을 챙기는 사람이 정해졌다"], ["bad", "불편한 것", "예: 현장에서 사진 설명을 적을 시간이 없다"], ["next", "다음에 할 것", "예: 10월부터 이팀장도 자기 폰으로 기록"]] as const;

export default function PilotReportPage() {
  const app = useApp();
  const { hydrated, projects, archivedProjects, weeklyReviews, baselines, pilotStartedAt, deliveryStage, dataMode, role, reportNote, setReportNote } = app;
  const activity = useActivity();
  const now = useKpiNow();
  const today = todayIso();
  const { f, edit, flush, pending } = useDraft({ good: reportNote.good, bad: reportNote.bad, next: reportNote.next }, setReportNote);
  const r = useMemo(() => (pilotStartedAt ? buildReport({ projects: [...projects, ...archivedProjects], activity, reviews: weeklyReviews, baselines, since: pilotStartedAt, today }) : null), [projects, archivedProjects, activity, weeklyReviews, baselines, pilotStartedAt, today]);
  if (!hydrated) return <AxSkeleton variant="cards" />;
  if (!r || dataMode !== "real")
    return <div className="p-4 sm:p-6"><EmptyState icon="📈" testId="report-none" title="아직 PILOT을 시작하지 않았습니다" desc="보고서는 PILOT을 시작한 뒤의 실제 기록만 셉니다. 시연 값으로는 만들지 않습니다." actions={[{ label: "PILOT 시작하기", href: "/ax/settings#pilot", primary: true }]} /></div>;

  const kpis = MONEY_KPIS.filter((k) => role !== "staff" || k.id !== "margin-miss");
  const print = () => {
    if (/KAKAOTALK/i.test(navigator.userAgent)) { toast("카카오톡 안에서는 인쇄가 열리지 않습니다 — 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요", "info"); return; }
    flush();
    const old = document.title; document.title = `PILOT보고서_샤인디자인_${today}`;
    const back = () => { document.title = old; window.removeEventListener("afterprint", back); };
    window.addEventListener("afterprint", back);
    track("ax_report_print", { days: r.days });
    window.print();
  };
  const paper = <Paper r={r} kpis={kpis} now={now} note={f} stage={deliveryStage} today={today} />;
  return (
    <>
      <div className="no-print space-y-4 p-4 sm:p-6">
        <Link href="/ax/evidence" className="tap tap-pad text-xs font-semibold text-muted hover:text-ink">← 증빙·리포트</Link>
        <PageHeader title="PILOT 결과 보고서" purpose="PILOT을 시작한 뒤 남은 기록에서 센 숫자로 만든 한 장입니다. 개선율은 계산하지 않고, 처음 값과 지금 값을 나란히 놓습니다." stat={r.enough ? "4주 채움" : `${r.days}일째 · 중간 확인용`}>
          <button type="button" onClick={print} className="tap btn btn-primary btn-sm">🖨 인쇄 · PDF</button>
        </PageHeader>
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <section className="space-y-3 rounded-2xl border border-line bg-surface p-4 shadow-sm" aria-labelledby="rp-note">
            <h3 id="rp-note" className="font-bold text-ink">사람이 적을 것 <span className="text-xs font-normal text-muted">— 숫자가 말하지 못하는 것 세 줄 · <span role="status">{pending ? "저장 중…" : "자동 저장"}</span></span></h3>
            {FIELDS.map(([k, label, ph]) => (
              <label key={k} className="block text-xs font-semibold text-ink-2">{label}
                <textarea value={f[k]} onChange={(e) => edit({ [k]: e.target.value })} onBlur={flush} rows={2} maxLength={400} className="input mt-1 font-normal" aria-label={label} placeholder={ph} />
              </label>
            ))}
            <div className="rounded-xl bg-canvas p-3.5" data-testid="cautions">
              <p className="text-xs font-bold text-ink-2">읽을 때 주의할 점 <span className="font-normal text-muted">(보고서에 함께 인쇄됩니다)</span></p>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs leading-relaxed text-ink-2">{r.cautions.map((c) => <li key={c}>{c}</li>)}</ul>
            </div>
          </section>
          <div className="min-w-0"><PaperPreview label="보고서 미리보기">{paper}</PaperPreview></div>
        </div>
      </div>
      <div className="hidden print-area">{paper}</div>
    </>
  );
}

function Paper({ r, kpis, now, note, stage, today }: { r: PilotReport; kpis: typeof MONEY_KPIS; now: Record<string, string>; note: { good: string; bad: string; next: string }; stage: string; today: string }) {
  const c = r.counts;
  const done: [string, string][] = [["새 프로젝트", `${c.created}건`], ["단계 이동", `${c.moved}회`], ["완료", `${c.done}건`], ["보낸 견적서", `${c.quotes}건`], ["남긴 기록", `${c.notes}건`], ["올린 사진", `${c.photos}장`], ["발주 처리", `${c.orders}회`], ["처리한 할 일", `${c.handled}건`]];
  // 한 장을 넘지 않게 최근 8주만
  const weeks = r.weeks.slice(-8);
  return (
    <div className="paper paper-report" data-testid="report-paper">
      <p className="paper-title">PILOT 결과 보고서</p>
      <p className="paper-meta">{COMPANY.name} · {dot(r.since)} ~ {dot(today)} ({r.days}일) · {stage} · 작성 {dot(today)}</p>

      {/* 맨 앞에 — 뒤에 두면 둘째 장으로 밀려 떨어져 나간다 */}
      <div className="paper-note"><b>읽을 때 주의할 점</b><ul className="paper-caution">{r.cautions.map((x) => <li key={x}>{x}</li>)}</ul></div>

      <p className="paper-h">1. 얼마나 썼나</p>
      <table className="paper-grid"><tbody>
        <tr><th>쓴 날</th><td><b>{r.usedDays}일</b> / {r.days}일</td><th>기록이 있는 주</th><td><b>{r.activeWeeks}주</b> / {r.weeks.length}주</td></tr>
        <tr><th>기록한 사람</th><td>{r.people.length ? r.people.map((p) => `${p.name} ${p.count}`).join(" · ") : "이름 없음"}</td><th>할 일 확인률</th><td>{r.rate === null ? "점검 기록 없음" : `평균 ${r.rate}%`}</td></tr>
      </tbody></table>

      <p className="paper-h">2. 무엇을 했나</p>
      <table className="paper-grid"><tbody>
        {[0, 4].map((i) => <tr key={i}>{done.slice(i, i + 4).map(([k, v]) => <td key={k} className="stat"><span>{k}</span><b>{v}</b></td>)}</tr>)}
      </tbody></table>
      <p className="paper-lead">문의에서 첫 견적서까지: {r.lead.avg === null ? "이 기간에 잰 건이 없습니다." : <><b>평균 {r.lead.avg.toFixed(1)}일</b> ({r.lead.n}건, 가장 빠른 {r.lead.min!.toFixed(1)}일 · 가장 늦은 {r.lead.max!.toFixed(1)}일)</>}</p>

      <p className="paper-h">3. 핵심 숫자 — 처음과 지금</p>
      <table className="paper-items"><thead><tr><th>지표</th><th style={{ width: "24%" }}>처음 {r.baseline ? `(${shortDate(dayOf(r.baseline.at))})` : ""}</th><th style={{ width: "20%" }}>지금 ({shortDate(today)})</th></tr></thead>
        <tbody>{kpis.map((k) => <tr key={k.id}><td>{k.name}</td><td className="c">{r.baseline?.values[k.id] ?? "기록 없음"}</td><td className="c"><b>{now[k.id] ?? "—"}</b></td></tr>)}</tbody></table>
      <p className="paper-vat">두 값을 나란히 놓았을 뿐 개선율을 계산하지 않았습니다.</p>

      <p className="paper-h">4. 주마다{r.weeks.length > weeks.length ? ` (전체 ${r.weeks.length}주 중 최근 ${weeks.length}주)` : ""}</p>
      <table className="paper-items"><thead><tr><th>주</th><th>쓴 날</th><th>단계 이동</th><th>견적서</th><th>기록</th><th>할 일</th><th>점검</th></tr></thead>
        <tbody>{weeks.map((w) => <tr key={w.monday}><td className="c">{shortDate(w.monday)}</td><td className="c">{w.stats.days}일</td><td className="c">{w.stats.moved}</td><td className="c">{w.stats.quotes}</td><td className="c">{w.stats.notes}</td><td className="c">{w.stats.handled}{w.rate !== null ? ` (${w.rate}%)` : ""}</td><td className="c">{w.reviewed ? "함" : "—"}</td></tr>)}</tbody></table>

      {(note.good.trim() || note.bad.trim() || note.next.trim()) && (
        <><p className="paper-h">5. 써 본 사람의 말</p>
          <dl className="paper-terms" style={{ marginTop: "0.4em" }}>{([["좋아진 것", note.good], ["불편한 것", note.bad], ["다음", note.next]] as const).filter(([, v]) => v.trim()).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v.trim()}</dd></div>)}</dl></>
      )}
    </div>
  );
}
