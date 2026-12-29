"use client";

import { useMemo, useState } from "react";
import { STAGES, PROJECT_CATEGORIES, type Project, type Stage, type Risk } from "@/lib/data";
import { useApp, type NewProject } from "@/lib/store";
import { toast } from "@/components/Toast";
import { isDate, localDate } from "@/lib/date";
import { buildClients, findClient } from "@/lib/client";
import { amountHint, parseAmount } from "@/lib/amount";

/* ---------------------------------------------------------------------------
   프로젝트 등록 · 정보 수정 (v19) — PILOT 첫 관문 "실제 프로젝트 5건 입력"을 위한 폼.
   폰에서는 한 열, 넓은 화면에서는 두 열. 필수는 발주처·사업명 둘뿐이고 나머지는
   나중에 채워도 된다(견적금액·원가는 견적·원가 관리에서).
--------------------------------------------------------------------------- */

export function ProjectForm({
  project,
  client = "",
  onDone,
  onCreated,
}: {
  /** 거래처 화면에서 왔을 때 — 발주처와 그쪽 연락처를 채워 둔다 (v26) */
  client?: string;
  /** 있으면 수정, 없으면 새로 등록 */
  project?: Project;
  onDone: () => void;
  onCreated?: (p: Project) => void;
}) {
  const { addProject, updateProject, team, me, role, projects, archivedProjects } = useApp();
  const editing = !!project;
  const clients = useMemo(() => buildClients(projects, archivedProjects, localDate()), [projects, archivedProjects]);
  const from = client ? findClient(clients, client) : null;
  const [f, setF] = useState({
    client: project?.client ?? client,
    name: project?.name ?? "",
    category: project?.category ?? "",
    stage: (project?.stage ?? "문의") as Stage,
    deadline: project && isDate(project.deadline) ? project.deadline : "",
    budget: project?.budget ? project.budget.toLocaleString("ko-KR") : "",
    // 등록하는 사람이 맡는 경우가 가장 많다 — 모르면 팀 첫 사람
    owner: project?.owner ?? (me && team.includes(me) ? me : (team[0] ?? "미배정")),
    risk: (project?.risk ?? "낮음") as Risk,
    riskNote: project?.riskNote ?? "",
    contactName: project?.contact?.name ?? from?.contact?.name ?? "",
    contactPhone: project?.contact?.phone ?? from?.contact?.phone ?? "",
    contactEmail: project?.contact?.email ?? from?.contact?.email ?? "",
  });
  const hint = amountHint(f.budget);
  const known = findClient(clients, f.client);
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
    const budget = parseAmount(f.budget);
    if (Number.isNaN(budget)) {
      toast("견적금액을 읽지 못했습니다 — 예: 45,000,000 또는 4,500만", "info");
      return;
    }
    const c = { name: f.contactName.trim() || undefined, phone: f.contactPhone.trim() || undefined, email: f.contactEmail.trim() || undefined };
    const contact = c.name || c.phone || c.email ? c : undefined;
    if (editing && project) {
      updateProject(project.id, {
        client: f.client.trim(),
        name: f.name.trim(),
        category: f.category.trim() || "미분류",
        owner: f.owner,
        risk: f.risk,
        riskNote: f.riskNote.trim() || undefined,
        budget,
        contact,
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
      ...(contact ? { contact } : {}),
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
          발주처 <span className="text-[var(--ink-risk)]">*</span>
          <input
            value={f.client}
            onChange={(e) => set("client", e.target.value)}
            className={`input mt-1 ${err(missing.client)}`}
            aria-label="발주처"
            aria-invalid={tried && missing.client}
            placeholder="예: 남양주시청"
            autoComplete="off"
            list="project-clients"
            enterKeyHint="next"
          />
          <datalist id="project-clients">{clients.map((c) => <option key={c.key} value={c.name} />)}</datalist>
          {!editing && known && (
            <span className="mt-1 flex flex-wrap items-center gap-x-2 font-normal text-muted" data-testid="known-client">
              거래처 · 지금까지 {known.projects.length}건
              {known.contact && !f.contactName && !f.contactPhone && <button type="button" onClick={() => setF((x) => ({ ...x, contactName: known.contact?.name ?? "", contactPhone: known.contact?.phone ?? "", contactEmail: known.contact?.email ?? "" }))} className="tap tap-pad font-semibold text-accent underline underline-offset-2">연락처 가져오기</button>}
            </span>
          )}
        </label>
        <label className="text-xs font-semibold text-ink-2">
          사업명 <span className="text-[var(--ink-risk)]">*</span>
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
        {role !== "staff" && (
          <label className="text-xs font-semibold text-ink-2">
            견적금액 (원) <span className="font-normal text-muted">(선택)</span>
            <input value={f.budget} onChange={(e) => set("budget", e.target.value)} inputMode="text" className={`input mt-1 tabular-nums ${hint?.bad ? "border-[var(--ic-risk)]" : ""}`} aria-label="견적금액" aria-invalid={!!hint?.bad} placeholder="예: 45,000,000 또는 4,500만" />
            {hint && <span className={`mt-1 block font-normal ${hint.bad ? "text-[var(--ink-risk)]" : "text-muted"}`} data-testid="budget-hint">{hint.text}</span>}
          </label>
        )}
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
      <details className="rounded-xl border border-line px-3.5 py-2.5" open={!!(f.contactName || f.contactPhone || f.contactEmail) || undefined}>
        <summary className="tap cursor-pointer text-xs font-semibold text-ink-2">발주처 담당자 연락처 <span className="font-normal text-muted">(선택 — 넣어 두면 폰에서 바로 전화)</span></summary>
        <div className="mt-2 grid gap-3 pb-1 sm:grid-cols-2">
          <label className="text-xs font-semibold text-ink-2">
            이름 · 직함
            <input value={f.contactName} onChange={(e) => set("contactName", e.target.value)} className="input mt-1" aria-label="발주처 담당자 이름" placeholder="예: 김주무관" enterKeyHint="next" />
          </label>
          <label className="text-xs font-semibold text-ink-2">
            전화
            <input type="tel" value={f.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} className="input mt-1 tabular-nums" aria-label="발주처 담당자 전화" placeholder="031-000-0000" enterKeyHint="next" />
          </label>
          <label className="text-xs font-semibold text-ink-2 sm:col-span-2">
            이메일
            <input type="email" value={f.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} className="input mt-1" aria-label="발주처 담당자 이메일" placeholder="name@example.go.kr" enterKeyHint="done" />
          </label>
        </div>
      </details>
      {editing && (
        <p className="text-[0.6875rem] text-muted">단계는 '단계', 납기는 '납기', 원가는 견적·원가 관리에서 바꿉니다. 금액·담당·리스크 변경은 진행 기록에 남습니다.</p>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" onClick={onDone} className="tap btn btn-ghost btn-sm">취소</button>
        <button type="submit" className="tap btn btn-primary btn-sm">{editing ? "저장" : "등록"}</button>
      </div>
    </form>
  );
}
