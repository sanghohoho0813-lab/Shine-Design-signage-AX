"use client";

import { useState } from "react";
import Link from "next/link";
import { useApp } from "@/lib/store";
import { STAGES, isSeedProjectId } from "@/lib/data";
import { Overlay } from "@/components/Overlay";
import { toast } from "@/components/Toast";
import { useRouter } from "next/navigation";
import { useBackup } from "./SaveGuard";
import { useActivity } from "@/lib/hooks";
import { activeWeeks } from "@/lib/weekly";
import { dayOf, daysBetween, localDate } from "@/lib/date";

/* ---------------------------------------------------------------------------
   PILOT 착수 (v19) — PROJECT_SPEC의 전환 조건
   "실제 진행 프로젝트 5건 이상을 파이프라인에 입력하고 4주 운영"을 화면에서 따라가게 한다.
   · TeamEditor: 1인당 KPI의 분모이자 담당자 선택지
   · PilotReadiness: 관문 7개를 데이터로 계산(지어낸 숫자 없음), 각 줄이 고칠 곳으로 연결
   · PilotWizard: 백업 → 시연 데이터 정리 → 팀 확인 → 시작
--------------------------------------------------------------------------- */

export function TeamEditor() {
  const { team, setTeam, projects } = useApp();
  const [name, setName] = useState("");
  const load = (n: string) => projects.filter((p) => p.owner === n && p.stage !== "완료").length;
  const add = () => {
    const v = name.trim();
    if (!v) return;
    if (team.includes(v)) { toast("이미 팀에 있습니다", "info"); return; }
    setTeam([...team, v]);
    setName("");
    toast(`${v}님을 팀에 추가했습니다`);
  };
  return (
    <div data-testid="team-editor">
      <ul className="flex flex-wrap gap-2" aria-label="팀 목록">
        {team.map((n) => (
          <li key={n} className="flex items-center gap-1 rounded-full border border-line bg-surface py-1 pl-3 pr-1 text-sm">
            <span className="font-semibold text-ink">{n}</span>
            <span className="text-[0.6875rem] tabular-nums text-muted">진행 {load(n)}</span>
            <button
              type="button"
              onClick={() => {
                if (team.length <= 1) { toast("팀에는 최소 1명이 있어야 합니다", "info"); return; }
                if (load(n) > 0 && !window.confirm(`${n}님이 맡은 진행 프로젝트 ${load(n)}건은 그대로 두고 팀 목록에서만 뺍니다. 계속할까요?`)) return;
                setTeam(team.filter((x) => x !== n));
              }}
              className="tap flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-soft hover:text-ink"
              aria-label={`${n} 팀에서 빼기`}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          className="input min-w-0 flex-1"
          aria-label="팀원 이름"
          placeholder="이름 또는 직함 (예: 김디자이너)"
          enterKeyHint="done"
        />
        <button type="button" onClick={add} className="tap btn btn-primary btn-sm">추가</button>
      </div>
      <p className="mt-1.5 text-[0.6875rem] text-muted">
        &lsquo;담당자 1인당 동시 관리 프로젝트 수&rsquo; KPI는 진행 프로젝트 ÷ 이 인원({team.length}명)으로 계산합니다.
      </p>
    </div>
  );
}

/** 시작한 날부터 며칠째 — 시각이 아니라 날짜로 센다(저녁에 시작해도 다음 날이면 1일) */
const dayDiff = (iso: string) => daysBetween(dayOf(iso), localDate());

export function usePilotGates() {
  const { projects, dataMode, deliveryStage, baselines, pilotStartedAt, team } = useApp();
  const real = projects.filter((p) => !isSeedProjectId(p.id));
  const assigned = real.filter((p) => p.owner && p.owner !== "미배정" && team.includes(p.owner)).length;
  const pastQuote = real.filter((p) => STAGES.indexOf(p.stage) >= STAGES.indexOf("견적"));
  const costed = pastQuote.filter((p) => p.costs).length;
  const pilotSnap = baselines.filter((b) => b.stage !== "DEMO").length;
  const days = pilotStartedAt ? dayDiff(pilotStartedAt) : 0;
  /* 날짜만 지나면 채워지던 조건을 '쓴 주'로 바꿨다 — EVIDENCE_PLAN의 "4주 연속 사용" (v21) */
  const activity = useActivity();
  const used = Math.min(4, activeWeeks(activity, pilotStartedAt));
  const gates = [
    { id: "mode", label: "시연 데이터 숨기기 (실데이터만)", done: dataMode === "real", detail: dataMode === "real" ? "실데이터 모드" : "지금은 시연 시드가 섞여 보입니다", href: "/ax/settings#pilot" },
    { id: "five", label: "실제 프로젝트 5건 이상 입력", done: real.length >= 5, detail: real.length >= 5 ? `${real.length}건 입력` : `${real.length} / 5건`, progress: Math.min(1, real.length / 5), href: "/ax/pipeline" },
    { id: "owner", label: "모든 프로젝트에 담당자 배정", done: real.length > 0 && assigned === real.length, detail: real.length ? `${assigned} / ${real.length}건 배정` : "프로젝트가 없습니다", href: "/ax/pipeline" },
    { id: "cost", label: "견적 단계 이후 프로젝트에 원가 입력", done: pastQuote.length > 0 && costed === pastQuote.length, detail: pastQuote.length ? `${costed} / ${pastQuote.length}건` : "견적 단계에 들어간 프로젝트가 아직 없습니다", href: "/ax/quotes" },
    { id: "stage", label: "PILOT 단계 선언", done: deliveryStage !== "DEMO", detail: deliveryStage, href: "/ax/settings#pilot" },
    { id: "snap", label: "PILOT Baseline 스냅샷 1회", done: pilotSnap > 0, detail: `${pilotSnap}회`, href: "/ax/evidence" },
    { id: "weeks", label: "4주 운영", done: days >= 28 && used >= 4, detail: pilotStartedAt ? `${Math.min(days, 28)} / 28일 · 기록이 있는 주 ${used} / 4` : "PILOT 시작 전", progress: Math.min(1, Math.min(days / 28, used / 4)), href: "/ax/weekly" },
  ];
  return { gates, done: gates.filter((g) => g.done).length, total: gates.length, realCount: real.length };
}

export function PilotReadiness({ compact = false }: { compact?: boolean }) {
  const { gates, done, total } = usePilotGates();
  const next = gates.find((g) => !g.done);
  const H = compact ? "h2" : "h3"; // 대시보드에서는 첫 구획, 설정에서는 카드 안
  const [open, setOpen] = useState(!compact);
  return (
    <div className={`rounded-2xl border border-line bg-surface shadow-sm sm:p-5 ${compact && !open ? "px-4 py-2.5" : "p-4"}`} data-testid="pilot-readiness">
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <H className="font-bold text-ink">
          PILOT 준비도 <span className="ml-1 text-sm tabular-nums text-accent">{done}/{total}</span>
        </H>
        {compact && (
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="tap rounded-lg px-2.5 py-1 text-xs font-semibold text-muted hover:bg-soft">
            {open ? "접기" : "자세히"}
          </button>
        )}
      </div>
      <div className={`h-1.5 overflow-hidden rounded-full bg-soft ${compact ? "mt-1 sm:mt-2" : "mt-2"}`} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label="PILOT 준비도">
        <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${(done / total) * 100}%` }} />
      </div>
      {next ? (
        <p className={`text-ink-2 ${compact ? "mt-1.5 text-xs sm:mt-2 sm:text-sm" : "mt-2 text-sm"}`} data-testid="pilot-next">
          다음 할 일: <Link href={next.href} className="tap tap-pad font-semibold text-ink underline-offset-2 hover:underline">{next.label}</Link> <span className="text-xs text-muted">({next.detail.replace(/ \/ /g, "\u00a0/\u00a0")})</span>
        </p>
      ) : (
        <p className="mt-2 text-sm font-semibold text-[var(--ink-evidence)]">PILOT 조건을 모두 채웠습니다. <Link href="/ax/evidence/report" className="tap tap-pad underline underline-offset-2">결과 보고서 만들기 →</Link></p>
      )}
      {open && (
        <ul className="mt-3 divide-y divide-line">
          {gates.map((g) => (
            <li key={g.id} className="flex items-center gap-3 py-2">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black ${g.done ? "bg-[var(--ic-evidence)] text-white" : "border-2 border-line text-muted"}`}
                role="img"
                aria-label={g.done ? "완료" : "남음"}
              >
                {g.done ? "✓" : ""}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block text-sm font-semibold ${g.done ? "text-ink-2" : "text-ink"}`}>{g.label}</span>
                <span className="block text-xs text-muted">{g.detail}</span>
                {"progress" in g && g.progress !== undefined && !g.done && (
                  <span className="mt-1 block h-1 w-32 overflow-hidden rounded-full bg-soft" aria-hidden>
                    <span className="block h-full rounded-full bg-[var(--ic-sales)]" style={{ width: `${g.progress * 100}%` }} />
                  </span>
                )}
              </span>
              {!g.done && (
                <Link href={g.href} className="tap tap-pad shrink-0 text-xs font-semibold text-muted hover:text-ink">
                  하러 가기 →
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PilotWizard({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [backedUp, setBackedUp] = useState(false);
  const [clear, setClear] = useState(false);
  const STEPS = ["백업", "시연 데이터", "팀", "시작"];

  const download = useBackup();
  const backup = () => {
    download("shine-ax-before-pilot");
    setBackedUp(true);
    toast("지금 상태를 JSON으로 내려받았습니다");
  };

  const start = () => {
    if (clear && !window.confirm("시연 중 입력한 프로젝트·문의·입찰·발주·Action 기록을 지웁니다. 직전 상태는 설정 > 데이터의 '되돌리기 사본'에 남습니다. 계속할까요?")) return;
    if (!app.startPilot({ clearDemoRecords: clear })) return;
    toast("PILOT을 시작했습니다 — 실제 프로젝트부터 입력하세요");
    onClose();
    router.push("/ax/pipeline?new=1");
  };

  return (
    <Overlay onClose={onClose} align="right" labelledBy="pilot-title">
      <div className="anim-drawer-r flex h-dvh w-[min(94vw,480px)] flex-col overflow-y-auto bg-surface shadow-2xl" data-testid="pilot-wizard">
        <div className="sheet-head border-b border-line p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[0.6875rem] font-bold text-accent">STEP {step + 1} / {STEPS.length}</p>
              <h3 id="pilot-title" className="mt-1 text-lg font-black text-ink">PILOT 시작하기</h3>
              <p className="mt-0.5 text-xs text-muted">실제 프로젝트로 4주 운영해 Baseline을 잡는 단계입니다.</p>
            </div>
            <button onClick={onClose} className="tap rounded-lg p-2 text-muted hover:bg-soft" aria-label="닫기">✕</button>
          </div>
          <ol className="mt-3 flex gap-1" aria-label="진행 단계">
            {STEPS.map((s, i) => (
              <li key={s} className="flex-1">
                <span className={`block h-1.5 rounded-full ${i <= step ? "bg-accent" : "bg-soft"}`} />
                <span className={`mt-1 block text-[0.6875rem] ${i === step ? "font-bold text-ink" : "text-muted"}`}>{s}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="flex-1 space-y-3 p-5">
          {step === 0 && (
            <>
              <p className="text-sm text-ink-2">시작 전에 지금 브라우저에 있는 데이터를 파일로 받아 두세요. 나중에 설정 &gt; 데이터 &gt; 가져오기로 그대로 되돌릴 수 있습니다.</p>
              <button onClick={backup} className="tap btn btn-primary btn-sm">⬇ 지금 상태 백업 (JSON)</button>
              {backedUp && <p className="text-xs font-semibold text-[var(--ink-evidence)]">✓ 백업 파일을 내려받았습니다</p>}
              <p className="text-[0.6875rem] text-muted">권장 단계입니다. 건너뛰어도 시작할 수 있습니다.</p>
            </>
          )}
          {step === 1 && (
            <>
              <p className="text-sm text-ink-2">PILOT 화면에는 시연용 시드(프로젝트 9건·발주 6건·입찰 4건)가 보이지 않게 합니다. 시드는 지우지 않으므로 설정에서 언제든 다시 볼 수 있습니다.</p>
              <div className="space-y-2" role="radiogroup" aria-label="시연 데이터 정리 방식">
                <button type="button" role="radio" aria-checked={!clear} onClick={() => setClear(false)} className={`tap block w-full rounded-xl border-2 p-3 text-left ${!clear ? "border-accent bg-accent/5" : "border-line"}`}>
                  <span className="block text-sm font-bold text-ink">시드만 숨기기 <span className="text-xs font-semibold text-[var(--ink-evidence)]">권장 · 되돌릴 수 있음</span></span>
                  <span className="mt-0.5 block text-xs text-muted">시연 중 직접 넣은 문의·입찰·발주·프로젝트는 그대로 둡니다.</span>
                </button>
                <button type="button" role="radio" aria-checked={clear} onClick={() => setClear(true)} className={`tap block w-full rounded-xl border-2 p-3 text-left ${clear ? "border-[var(--ic-risk)] bg-[var(--ic-risk)]/5" : "border-line"}`}>
                  <span className="block text-sm font-bold text-ink">시드 숨기기 + 시연 기록 지우기 <span className="text-xs font-semibold text-[var(--ink-risk)]">지웁니다</span></span>
                  <span className="mt-0.5 block text-xs text-muted">시연 중 넣은 프로젝트·문의·입찰·발주·Action·스냅샷 기록을 비우고 깨끗하게 시작합니다. 팀·테마·AX Owner는 남습니다.</span>
                </button>
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <p className="text-sm text-ink-2">프로젝트를 맡을 사람을 확인하세요. 담당자 선택지와 1인당 KPI의 분모가 됩니다.</p>
              <TeamEditor />
            </>
          )}
          {step === 3 && (
            <>
              <ul className="space-y-1.5 rounded-xl bg-canvas p-4 text-sm text-ink-2">
                <li>• 데이터: <b className="text-ink">실데이터만</b>{clear ? " (시연 기록 삭제)" : " (시연 기록 유지)"}</li>
                <li>• 단계: <b className="text-ink">PILOT</b> 선언 · 시작일 오늘</li>
                <li>• 팀: <b className="text-ink">{app.team.join(", ")}</b></li>
                <li>• 다음: 프로젝트 관리에서 실제 프로젝트 5건 입력(직접 또는 CSV)</li>
              </ul>
              <p className="text-[0.6875rem] text-muted">KPI 개선율은 4주 운영 후 Baseline이 잡힌 다음에만 표시됩니다.</p>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-line p-5">
          <button type="button" onClick={() => (step === 0 ? onClose() : setStep(step - 1))} className="tap btn btn-ghost btn-sm">
            {step === 0 ? "취소" : "← 이전"}
          </button>
          {step < STEPS.length - 1 ? (
            <button type="button" onClick={() => setStep(step + 1)} className="tap btn btn-primary btn-sm">다음 →</button>
          ) : (
            <button type="button" onClick={start} className="tap btn btn-primary btn-sm">PILOT 시작</button>
          )}
        </div>
      </div>
    </Overlay>
  );
}
