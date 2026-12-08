"use client";

import { useState } from "react";
import { STAGES, PROJECT_CATEGORIES, type Project, type Stage, type Risk } from "@/lib/data";
import { useApp, type NewProject } from "@/lib/store";
import { toast } from "@/components/Toast";

/* ---------------------------------------------------------------------------
   프로젝트 등록 · 정보 수정 (v19) — PILOT 첫 관문 "실제 프로젝트 5건 입력"을 위한 폼.
   폰에서는 한 열, 넓은 화면에서는 두 열. 필수는 발주처·사업명 둘뿐이고 나머지는
   나중에 채워도 된다(견적금액·원가는 견적·원가 관리에서).
--------------------------------------------------------------------------- */

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

export function ProjectForm({
  project,
  onDone,
  onCreated,
}: {
  /** 있으면 수정, 없으면 새로 등록 */
  project?: Project;
  onDone: () => void;
  onCreated?: (p: Project) => void;
}) {
  const { addProject, updateProject, team } = useApp();
  const editing = !!project;
  const [f, setF] = useState({
    client: project?.client ?? "",
    name: project?.name ?? "",
    category: project?.category ?? "",
    stage: (project?.stage ?? "문의") as Stage,
    deadline: project && isDate(project.deadline) ? project.deadline : "",
    budget: project?.budget ? String(project.budget) : "",
    owner: project?.owner ?? (team[0] ?? "미배정"),
    risk: (project?.risk ?? "낮음") as Risk,
    riskNote: project?.riskNote ?? "",
  });
  const [tried, setTried] = useState(false);
  const owners = Array.from(new Set([...team, ...(project && !team.includes(project.owner) ? [project.owner] : []), "미배정"]));
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));
  const missing = { client: !f.client.trim(), name: !f.name.trim() };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (missing.client || missing.name) {
      toast("발주처와 사업명을 입력하세요", "info");
      return;
    }
    const budget = Math.max(0, Number(f.budget.replace(/[^\d]/g, "")) || 0);
    if (editing && project) {
      updateProject(project.id, {
        client: f.client.trim(),
        name: f.name.trim(),
        category: f.category.trim() || "미분류",
        owner: f.owner,
        risk: f.risk,
        riskNote: f.riskNote.trim() || undefined,
        budget,
      });
      toast("프로젝트 정보를 저장했습니다");
      onDone();
      return;
    }
    const np: NewProject = {
      client: f.client.trim(),
      name: f.name.trim(),
      category: f.category.trim() || "미분류",
      stage: f.stage,
      deadline: isDate(f.deadline) ? f.deadline : "미정",
      budget,
      owner: f.owner,
      risk: f.risk,
      riskNote: f.riskNote.trim() || undefined,
    };
    const created = addProject(np);
    toast(`${np.client} 프로젝트를 등록했습니다`);
    onCreated?.(created);
    onDone();
  };

  const err = (bad: boolean) => (tried && bad ? "border-[var(--ic-risk)]" : "");

  return (
    <form onSubmit={submit} aria-label={editing ? "프로젝트 정보 수정" : "새 프로젝트 등록"} className="space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-ink-2">
          발주처 <span className="text-[var(--ic-risk)]">*</span>
          <input
            value={f.client}
            onChange={(e) => set("client", e.target.value)}
            className={`input mt-1 ${err(missing.client)}`}
            aria-label="발주처"
            aria-invalid={tried && missing.client}
            placeholder="예: 남양주시청"
            autoComplete="organization"
            enterKeyHint="next"
          />
        </label>
        <label className="text-xs font-semibold text-ink-2">
          사업명 <span className="text-[var(--ic-risk)]">*</span>
          <input
            value={f.name}
            onChange={(e) => set("name", e.target.value)}
            className={`input mt-1 ${err(missing.name)}`}
            aria-label="사업명"
            aria-invalid={tried && missing.name}
            placeholder="예: 청사 안내사인 정비"
            enterKeyHint="next"
          />
        </label>
        <label className="text-xs font-semibold text-ink-2">
          분야
          <input value={f.category} onChange={(e) => set("category", e.target.value)} className="input mt-1" aria-label="분야" list="project-categories" placeholder="예: 공공·행정" />
          <datalist id="project-categories">
            {PROJECT_CATEGORIES.map((c) => <option key={c} value={c} />)}
          </datalist>
        </label>
        <label className="text-xs font-semibold text-ink-2">
          담당자
          <select value={f.owner} onChange={(e) => set("owner", e.target.value)} className="input mt-1" aria-label="담당자">
            {owners.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
        {!editing && (
          <>
            <label className="text-xs font-semibold text-ink-2">
              지금 단계
              <select value={f.stage} onChange={(e) => set("stage", e.target.value as Stage)} className="input mt-1" aria-label="지금 단계">
                {STAGES.filter((s) => s !== "완료").map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-ink-2">
              납기 <span className="font-normal text-muted">(모르면 비워 두기)</span>
              <input type="date" value={f.deadline} onChange={(e) => set("deadline", e.target.value)} className="input mt-1" aria-label="납기" />
            </label>
          </>
        )}
        <label className="text-xs font-semibold text-ink-2">
          견적금액 (원) <span className="font-normal text-muted">(선택)</span>
          <input value={f.budget} onChange={(e) => set("budget", e.target.value)} inputMode="numeric" pattern="[0-9,]*" className="input mt-1 tabular-nums" aria-label="견적금액" placeholder="0" />
        </label>
        <fieldset className="text-xs font-semibold text-ink-2">
          <legend>리스크</legend>
          <div className="mt-1 flex gap-1.5" role="radiogroup" aria-label="리스크">
            {(["낮음", "보통", "높음"] as Risk[]).map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={f.risk === r}
                onClick={() => set("risk", r)}
                className={`tap flex-1 rounded-lg border px-2 py-2 text-xs font-bold ${f.risk === r ? "border-accent bg-accent/10 text-ink" : "border-line text-ink-2 hover:bg-soft"}`}
              >
                {r}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      {f.risk !== "낮음" && (
        <label className="block text-xs font-semibold text-ink-2">
          리스크 메모 <span className="font-normal text-muted">(왜 위험한지 — 오늘 할 일·알림에 그대로 보입니다)</span>
          <input value={f.riskNote} onChange={(e) => set("riskNote", e.target.value)} className="input mt-1" aria-label="리스크 메모" placeholder="예: 발주처 CI 승인 지연" />
        </label>
      )}
      {editing && (
        <p className="text-[0.6875rem] text-muted">단계는 '다음 단계로 이동', 납기는 '납기 변경(사유)', 원가는 견적·원가 관리에서 바꿉니다 — 각자 이력이 남습니다.</p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onDone} className="tap btn btn-ghost btn-sm">취소</button>
        <button type="submit" className="tap btn btn-primary btn-sm">{editing ? "저장" : "등록"}</button>
      </div>
    </form>
  );
}
