"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useApp, Inquiry } from "@/lib/store";
import { IMG } from "@/lib/data";
import { toast } from "@/components/Toast";
import Faq from "@/components/customer/Faq";
import { COMPANY } from "@/lib/company";
import { track } from "@/lib/events";

const CLIENT_TYPES = ["공공기관", "공기업", "병원", "학교", "일반기업", "상업시설", "기타"];
const PROJECT_TYPES = ["외부 간판", "실내사인", "안내·유도사인", "종합 사인시스템", "환경그래픽", "제작·시공", "디자인만", "기타"];
const STATUSES = ["초기 기획", "예산 검토", "설계 진행 중", "발주 예정", "입찰 예정", "빠른 견적 필요"];
const BUDGETS = ["1천만원 미만", "1천~3천만원", "3천~5천만원", "5천만원~1억", "1억 이상", "미정"];

const STEP_TITLES = ["의뢰 기관 유형", "프로젝트 유형", "진행 단계", "프로젝트 개요", "연락처"];

const EMPTY = {
  clientType: "",
  projectType: "",
  status: "",
  location: "",
  schedule: "",
  budget: "",
  sites: "1",
  name: "",
  org: "",
  phone: "",
};
const DRAFT_KEY = "shine-inquiry-draft";

export default function InquiryPage() {
  const { submitInquiry } = useApp();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<Inquiry | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [restored, setRestored] = useState(false);
  const loaded = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  const firstStep = useRef(true);

  /* 단계를 옮기면 폼 상단이 보이도록 — 아래쪽에 머무르지 않게 */
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    const el = cardRef.current;
    if (!el) return;
    const y = el.getBoundingClientRect().top + window.scrollY - 96;
    const reduced = document.documentElement.dataset.motion === "reduced";
    window.scrollTo({ top: y, behavior: reduced ? "auto" : "smooth" });
  }, [step]);

  /* 작성 중이던 내용 복원 — 새로고침해도 잃지 않는다 */
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d.form && Object.values(d.form).some((v) => v && v !== "1")) {
          setForm({ ...EMPTY, ...d.form });
          setStep(Math.min(d.step ?? 0, 4));
          setRestored(true);
        }
      }
    } catch {}
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current || done) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ form, step }));
    } catch {}
  }, [form, step, done]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {}
  };

  const started = useRef(false);
  const set = (k: keyof typeof form, v: string) => {
    if (!started.current) {
      started.current = true;
      track("start_inquiry");
    }
    setForm((f) => ({ ...f, [k]: v }));
  };

  const canNext =
    step === 0 ? !!form.clientType
    : step === 1 ? !!form.projectType
    : step === 2 ? !!form.status
    : step === 3 ? true
    : !!form.name && !!form.phone;

  const submit = () => {
    const q = submitInquiry({
      clientType: form.clientType,
      projectType: form.projectType,
      status: form.status,
      location: form.location,
      schedule: form.schedule,
      budget: form.budget,
      sites: form.sites,
      name: form.name,
      org: form.org,
      phone: form.phone,
    });
    setDone(q);
    clearDraft();
    toast("문의가 접수되어 Business AX 파이프라인에 등록되었습니다");
  };

  if (done) {
    return (
      <section className="relative isolate flex min-h-[70vh] items-center overflow-hidden bg-shell">
        <img src={IMG.bookingScene} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
        <div className="scrim-hero" aria-hidden />
        <div className="container-page relative py-20">
          <div className="mx-auto max-w-xl text-center">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-accent text-2xl text-on-accent" aria-hidden>
              ✓
            </span>
            <h1 className="t-h1 mt-6 text-white">문의가 접수되었습니다</h1>
            <p className="mt-4 t-body text-nav-inactive">
              영업일 기준 1일 이내에 담당자가 연락드립니다. 현장조사가 필요한 경우 일정을 함께
              조율합니다.
            </p>
            <p className="mt-4 inline-block rounded-full bg-white/10 px-4 py-1.5 text-sm text-nav-primary">
              접수번호 <b className="text-accent">{done.id.toUpperCase()}</b>
            </p>
            <dl className="mt-8 space-y-2 rounded-xl bg-white/10 p-5 text-left text-sm text-nav-primary backdrop-blur">
              {[
                ["기관 유형", done.clientType],
                ["프로젝트", done.projectType],
                ["진행 단계", done.status],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="text-nav-muted">{k}</dt>
                  <dd className="font-semibold text-white">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link href="/inquiry/status" className="tap hover-lift btn btn-accent">
                내 문의 현황 보기
              </Link>
              <Link href="/portfolio" className="tap hover-lift btn btn-on-dark">
                포트폴리오 더 보기
              </Link>
              <Link href="/" className="tap hover-lift btn btn-on-dark">
                홈으로
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="section-sm bg-canvas">
      <div className="mx-auto max-w-3xl px-5 sm:px-6">
      <p className="t-eyebrow">Project Inquiry</p>
      <h1 className="t-h1 mt-3 text-ink">프로젝트 문의</h1>
      <p className="measure-wide mt-3 t-lead">
        5단계로 프로젝트 조건을 알려주시면, 조건에 맞는 진행 방식을 제안드립니다. 3분이면 충분합니다.
      </p>

      {restored && (
        <div className="anim-fade mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/35 bg-accent/8 px-4 py-3">
          <p className="text-sm font-medium text-ink-2">
            작성하던 내용을 불러왔습니다. 이어서 작성하시겠어요?
          </p>
          <button
            onClick={() => {
              setForm(EMPTY);
              setStep(0);
              setRestored(false);
              clearDraft();
            }}
            className="tap btn btn-ghost btn-sm"
          >
            새로 작성
          </button>
        </div>
      )}

      {/* Progress — 지나온 단계는 눌러서 바로 수정 */}
      <div className="mt-8 flex items-start gap-1.5" role="group" aria-label={`5단계 중 ${step + 1}단계`}>
        {STEP_TITLES.map((t, i) => {
          const reachable = i <= step;
          return (
            <button
              key={t}
              onClick={() => reachable && setStep(i)}
              disabled={!reachable}
              aria-current={i === step ? "step" : undefined}
              aria-label={`${i + 1}단계 ${t}`}
              className={`flex flex-1 flex-col justify-start text-left ${reachable ? "tap cursor-pointer" : "cursor-default"}`}
            >
              <span className={`block h-1.5 rounded-full ${i <= step ? "bg-accent" : "bg-line"}`} />
              <span
                className={`mt-2 hidden text-[0.6875rem] leading-tight sm:block ${
                  i === step ? "font-bold text-ink" : reachable ? "text-ink-2" : "text-muted"
                }`}
              >
                {t}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 text-xs font-semibold text-muted sm:hidden">
        STEP {step + 1}/5 · {STEP_TITLES[step]}
      </p>

      <div ref={cardRef} className="anim-reveal mt-6 rounded-2xl border border-line bg-surface p-6 shadow-sm sm:p-8" key={step}>
        {step === 0 && <ChipGrid options={CLIENT_TYPES} value={form.clientType} onChange={(v) => set("clientType", v)} label="어떤 기관·회사의 프로젝트인가요?" />}
        {step === 1 && <ChipGrid options={PROJECT_TYPES} value={form.projectType} onChange={(v) => set("projectType", v)} label="어떤 유형의 프로젝트인가요?" />}
        {step === 2 && <ChipGrid options={STATUSES} value={form.status} onChange={(v) => set("status", v)} label="프로젝트는 어느 단계에 있나요?" />}
        {step === 3 && (
          <div className="space-y-4">
            <p className="font-bold text-ink">프로젝트 개요를 알려주세요 <span className="text-xs font-normal text-muted">(선택)</span></p>
            <Field label="위치 / 지역">
              <input value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="예: 성남시 분당구" className="input" autoComplete="address-level2" enterKeyHint="next" />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="예상 일정">
                <input value={form.schedule} onChange={(e) => set("schedule", e.target.value)} placeholder="예: 2026년 11월 설치 희망" className="input" enterKeyHint="next" />
              </Field>
              <Field label="현장 수">
                <input value={form.sites} onChange={(e) => set("sites", e.target.value)} inputMode="numeric" pattern="[0-9]*" className="input" enterKeyHint="done" />
              </Field>
            </div>
            <Field label="예산 범위">
              <div className="flex flex-wrap gap-2">
                {BUDGETS.map((b) => (
                  <button key={b} onClick={() => set("budget", b)} className={`tap rounded-full px-3.5 py-1.5 text-sm ${form.budget === b ? "bg-shell font-semibold text-white" : "border border-line text-ink-2 hover:bg-soft"}`}>
                    {b}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="참고 자료">
              <div className="flex cursor-not-allowed items-center gap-3 rounded-lg border border-dashed border-line bg-canvas px-4 py-5 text-sm text-muted">
                📎 도면·현장사진 첨부 <span className="rounded bg-soft px-1.5 py-0.5 text-[0.625rem] font-semibold">데모에서는 비활성</span>
              </div>
            </Field>
          </div>
        )}
        {step === 4 && (
          <div className="space-y-4">
            {/* 입력 요약 확인 */}
            <div className="rounded-xl bg-canvas p-4">
              <p className="text-xs font-bold tracking-wide text-muted">
                문의 내용 확인 <span className="font-normal">— 항목을 누르면 해당 단계로 돌아갑니다</span>
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {(
                  [
                    [form.clientType, 0],
                    [form.projectType, 1],
                    [form.status, 2],
                    [form.location, 3],
                    [form.schedule, 3],
                    [form.budget, 3],
                    [form.sites && form.sites !== "1" ? `현장 ${form.sites}곳` : "", 3],
                  ] as [string, number][]
                )
                  .filter(([v]) => Boolean(v))
                  .map(([v, s]) => (
                    <button
                      key={v}
                      onClick={() => setStep(s)}
                      className="tap rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-2 hover:border-accent hover:text-ink"
                    >
                      {v}
                      <span className="ml-1.5 text-muted" aria-hidden>
                        ✎
                      </span>
                    </button>
                  ))}
              </div>
            </div>
            <p className="font-bold text-ink">연락받으실 정보를 입력해 주세요</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="담당자 성함 *">
                <input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="홍길동" className="input" autoComplete="name" enterKeyHint="next" />
              </Field>
              <Field label="기관 / 회사명">
                <input value={form.org} onChange={(e) => set("org", e.target.value)} placeholder="○○기관 / ○○주식회사" className="input" autoComplete="organization" enterKeyHint="next" />
              </Field>
            </div>
            <Field label="연락처 *">
              <input value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="010-0000-0000" type="tel" inputMode="tel" autoComplete="tel" className="input" enterKeyHint="done" />
            </Field>
            <p className="text-xs leading-relaxed text-muted">
              입력하신 정보는 프로젝트 상담 목적에만 사용됩니다. (데모 환경 — 실제 발송되지 않습니다)
            </p>
          </div>
        )}

        <div className="mt-8 flex items-center justify-between">
          <button
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            className="tap rounded-lg px-4 py-2.5 text-sm font-medium text-muted enabled:hover:bg-soft enabled:hover:text-ink disabled:opacity-0"
          >
            ← 이전
          </button>
          {step < 4 ? (
            <button
              onClick={() => setStep((s) => s + 1)}
              disabled={!canNext}
              className="tap hover-lift rounded-lg bg-shell px-6 py-2.5 text-sm font-semibold text-white enabled:hover:bg-shell-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              다음 →
            </button>
          ) : (
            <button
              onClick={submit}
              disabled={!canNext}
              className="tap hover-lift rounded-lg bg-accent px-6 py-2.5 text-sm font-bold text-on-accent enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              문의 접수하기
            </button>
          )}
        </div>
      </div>

      <style jsx global>{`
        .input {
          width: 100%;
          border: 1px solid var(--line);
          border-radius: 0.5rem;
          background: var(--surface);
          padding: 0.625rem 0.875rem;
          font-size: 0.875rem;
          color: var(--ink);
          transition: border-color 160ms ease-out, box-shadow 160ms ease-out;
        }
        .input:focus {
          outline: none;
          border-color: var(--accent);
          box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
        }
      `}</style>
      </div>

      {/* 문의 전에 자주 묻는 질문 */}
      <div className="mx-auto mt-14 max-w-3xl px-5 sm:px-6">
        <p className="t-eyebrow">FAQ</p>
        <h2 className="t-h2 mt-2 text-ink">문의 전에 자주 묻는 질문</h2>
        <p className="mt-3 t-body">아래에서 답을 찾지 못하셨다면 위 양식으로 남겨 주세요.</p>
        <div className="mt-6">
          <Faq />
        </div>

        {/* 바로 연락 */}
        <div className="mt-10 rounded-2xl border border-line bg-canvas p-6 sm:p-7">
          <h2 className="t-h3 text-ink">바로 연락이 필요하시면</h2>
          <p className="mt-2 t-body">
            양식이 번거로우시거나 급한 건이라면 전화·이메일로 바로 연락 주셔도 됩니다.
          </p>
          <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
            <a href={`tel:${COMPANY.tel.replace(/-/g, "")}`} className="tap hover-lift flex min-w-0 items-center gap-3 overflow-hidden rounded-xl border border-line bg-surface px-4 py-3.5">
              <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <path d="M6.5 3h3l1.5 4-2 1.5a12 12 0 0 0 5.5 5.5L16 12l4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 3.5 5.2 2 2 0 0 1 5.5 3Z" strokeLinejoin="round" />
              </svg>
              <span className="min-w-0">
                <span className="block text-[0.6875rem] font-semibold tracking-wider text-muted">전화</span>
                <span className="block text-sm font-bold tabular-nums text-ink">{COMPANY.tel}</span>
              </span>
            </a>
            <a href={`mailto:${COMPANY.email}`} className="tap hover-lift flex min-w-0 items-center gap-3 overflow-hidden rounded-xl border border-line bg-surface px-4 py-3.5">
              <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-accent" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <rect x="3" y="5" width="18" height="14" rx="2" />
                <path d="m3.5 6.5 8.5 6 8.5-6" strokeLinecap="round" />
              </svg>
              <span className="min-w-0">
                <span className="block text-[0.6875rem] font-semibold tracking-wider text-muted">이메일</span>
                <span className="block truncate text-sm font-bold text-ink">{COMPANY.email}</span>
              </span>
            </a>
          </div>
          <p className="mt-3 t-meta">팩스 {COMPANY.fax} · 본사 {COMPANY.address}</p>
        </div>
      </div>
    </section>
  );
}

function ChipGrid({ options, value, onChange, label }: { options: string[]; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <div>
      <p className="font-bold text-ink">{label}</p>
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {options.map((o) => (
          <button
            key={o}
            onClick={() => onChange(o)}
            aria-pressed={value === o}
            className={`tap rounded-xl border px-4 py-3.5 text-sm font-medium ${
              value === o
                ? "border-shell bg-shell text-white shadow"
                : "border-line bg-surface text-ink-2 hover:border-secondary hover:bg-soft"
            }`}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-ink-2">{label}</span>
      {children}
    </label>
  );
}
