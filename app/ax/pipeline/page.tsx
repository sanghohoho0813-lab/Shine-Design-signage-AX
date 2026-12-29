"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useApp } from "@/lib/store";
import { STAGES, Stage, fmtKRWshort, type Project } from "@/lib/data";
import { matchProject } from "@/lib/search";
import { useSession } from "@/lib/hooks";
import { dday, isDate } from "@/lib/date";
import { Overlay } from "@/components/Overlay";
import { toast } from "@/components/Toast";
import { PageHeader } from "@/components/ax/PageHeader";
import { AxSkeleton } from "@/components/ax/Skeleton";
import { ProjectForm } from "@/components/ax/ProjectForm";
import { ProjectDrawer } from "@/components/ax/ProjectDrawer";
import { ArchiveSheet } from "@/components/ax/ArchiveSheet";
import { CsvImport } from "@/components/ax/CsvImport";
import { EmptyState } from "@/components/ax/EmptyState";
import { STAGE_COLORS, STAGE_INK } from "@/components/ax/stage";
import { Icons } from "@/components/ax/icons";

export default function PipelinePage() {
  const { projects, archivedProjects, hydrated, dataMode, role, team, me } = useApp();
  const [selId, setSelId] = useState<string | null>(null);
  const [selView, setSelView] = useState<string | null>(null);
  /* v19 — 등록·CSV / v20 — 보관함 */
  const [creating, setCreating] = useState(false);
  const [forClient, setForClient] = useState("");
  const [importing, setImporting] = useState(false);
  const [vault, setVault] = useState(false);
  const canSeeMoney = role !== "staff";
  /* v22 — 건수가 늘어도 찾을 수 있게: 검색 · 담당 필터 · 완료 접기. 다른 화면에 다녀와도 남는다 */
  const [q, setQ] = useSession("pipe-q", "");
  const [who, setWho] = useSession("pipe-owner", "전체");
  const [showDone, setShowDone] = useState(false);
  const [view, setView] = useState<"list" | "board">("list");
  const [stageFilter, setStageFilter] = useState<Stage | "전체">("전체");
  const [sort, setSort] = useState<"deadline" | "budget" | "risk">("deadline");

  const RISK_ORDER = { 높음: 0, 보통: 1, 낮음: 2 } as const;
  const sorted = useMemo(
    () =>
      [...projects].sort((a, b) => {
        if (a.stage === "완료" && b.stage !== "완료") return 1;
        if (b.stage === "완료" && a.stage !== "완료") return -1;
        if (sort === "budget") return b.budget - a.budget;
        if (sort === "risk") {
          const d = RISK_ORDER[a.risk] - RISK_ORDER[b.risk];
          if (d !== 0) return d;
        }
        // 날짜가 없는 건('미정', '2026-11 중')은 뒤로
        return (isDate(a.deadline) ? a.deadline : "9999").localeCompare(isDate(b.deadline) ? b.deadline : "9999");
      }),
    [projects, sort],
  );

  if (!hydrated) return <AxSkeleton variant="list" />;

  const current = selId ? projects.find((p) => p.id === selId) ?? null : null;
  const openById = (id: string, v?: string | null) => {
    if (projects.some((p) => p.id === id)) { setSelView(v ?? null); setSelId(id); return; }
    // 링크가 가리키는 건이 보관됐거나 숨겨졌으면 조용히 목록만 보여 주지 않고 이유를 말한다
    if (archivedProjects.some((p) => p.id === id)) { setVault(true); toast("보관함에 있는 프로젝트입니다", "info"); return; }
    toast("이 프로젝트를 찾을 수 없습니다 — 지워졌거나 시연 데이터가 숨겨져 있습니다", "info");
  };
  const inTeam = (p: Project) => p.owner !== "미배정" && team.includes(p.owner);
  const owners = [...team, ...(projects.some((p) => !inTeam(p)) ? ["미배정"] : [])];
  const owner = who === "전체" || owners.includes(who) ? who : "전체"; // 팀에서 빠진 사람으로 걸린 필터는 푼다
  const hits = new Map(sorted.map((p) => [p.id, matchProject(p, q)]));
  const scoped = sorted.filter((p) => hits.get(p.id) && (owner === "전체" || (owner === "미배정" ? !inTeam(p) : p.owner === owner)));
  const matched = scoped.filter((p) => stageFilter === "전체" || p.stage === stageFilter);
  const narrowed = !!q.trim() || owner !== "전체";
  // 완료가 5건을 넘으면 접는다. 검색하거나 '완료' 단계를 고르면 그대로 보인다
  const doneCount = matched.filter((p) => p.stage === "완료").length;
  const foldDone = !showDone && !narrowed && stageFilter === "전체" && doneCount > 5;
  const filtered = foldDone ? matched.filter((p) => p.stage !== "완료") : matched;
  const clear = () => { setQ(""); setWho("전체"); setStageFilter("전체"); };

  return (
    <div className="space-y-4 p-4 sm:p-6" data-tutorial="pipeline-board">
      <PageHeader
        title="프로젝트 관리"
        purpose="문의부터 완료까지 8단계로 모든 프로젝트를 추적합니다. 행을 클릭하면 상세와 다음 단계 이동이 열립니다."
        stat={`진행 ${projects.filter((p) => p.stage !== "완료").length}건 / 총 ${projects.length}건`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setImporting(true)} className="tap btn btn-ghost btn-sm" aria-label="CSV로 프로젝트 가져오기">⬆ CSV</button>
          <button onClick={() => setCreating(true)} className="tap btn btn-primary btn-sm">＋ 새 프로젝트</button>
          {projects.length > 0 && (
          <div className="flex rounded-lg border border-line p-0.5" role="tablist" aria-label="보기 방식">
            {(["list", "board"] as const).map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`tap rounded-md px-3 py-1.5 text-xs font-semibold ${
                  view === v ? "bg-shell text-white" : "text-muted hover:text-ink"
                }`}
              >
                <span aria-hidden>{v === "list" ? "☰" : "▦"}</span><span className="max-sm:sr-only"> {v === "list" ? "리스트" : "보드"}</span>
              </button>
            ))}
          </div>
          )}
        </div>
      </PageHeader>

      {projects.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 flex-1 basis-56">
            <span className="sr-only">프로젝트 검색</span>
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted [&>svg]:h-4 [&>svg]:w-4" aria-hidden>{Icons.search}</span>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} className="input pl-9" aria-label="프로젝트 검색" placeholder="발주처·사업명·메모 (초성 ㅎㄴㅅ도 됩니다)" enterKeyHint="search" autoComplete="off" />
          </label>
          <div className="flex w-full items-center gap-3 sm:w-auto">
          <label className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted sm:flex-none">
            담당
            <select value={owner} onChange={(e) => setWho(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs font-semibold text-ink-2 outline-none focus-visible:border-accent" aria-label="담당자 필터">
              <option value="전체">전체</option>
              {me && team.includes(me) && <option value={me}>나 ({me})</option>}
              {owners.filter((o) => o !== me).map((o) => <option key={o} value={o}>{o === "미배정" ? "배정 필요" : o}</option>)}
            </select>
          </label>
            <label className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-muted sm:flex-none">
              정렬
              <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-2 text-xs font-semibold text-ink-2 outline-none focus-visible:border-accent" aria-label="정렬 기준">
                <option value="deadline">납기 임박순</option>
                <option value="budget">금액 높은순</option>
                <option value="risk">리스크 높은순</option>
              </select>
            </label>
          </div>
          {narrowed && (
            <p className="w-full text-xs text-ink-2" role="status" data-testid="search-count">
              {matched.length}건 찾음 <button type="button" onClick={clear} className="tap tap-pad ml-1 font-semibold text-ink underline underline-offset-2">조건 지우기</button>
            </p>
          )}
        </div>
      )}

      {/* Stage strip — 클릭하면 해당 단계만 필터 (프로젝트가 없으면 0만 늘어선 칩은 숨긴다) */}
      {projects.length > 0 && (
      <div className="flex flex-wrap gap-1.5 max-sm:-mx-4 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:px-4 max-sm:pb-1 scrollbar-thin" role="tablist" aria-label="단계 필터">
        <button
          role="tab"
          aria-selected={stageFilter === "전체"}
          onClick={() => setStageFilter("전체")}
          className={`tap shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${
            stageFilter === "전체" ? "bg-shell text-white" : "border border-line bg-surface text-ink-2 hover:bg-soft"
          }`}
        >
          전체 <span className="tabular-nums opacity-70">{scoped.length}</span>
        </button>
        {STAGES.map((s) => {
          const n = scoped.filter((p) => p.stage === s).length;
          return (
            <button
              key={s}
              role="tab"
              aria-selected={stageFilter === s}
              onClick={() => setStageFilter(stageFilter === s ? "전체" : s)}
              className={`tap flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold ${
                stageFilter === s ? "bg-shell text-white" : "border border-line bg-surface text-ink-2 hover:bg-soft"
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: STAGE_COLORS[s] }} aria-hidden />
              {s} <span className="tabular-nums opacity-70">{n}</span>
            </button>
          );
        })}
      </div>
      )}

      {projects.length === 0 && (
        <EmptyState
          icon="📋"
          testId="pipeline-empty"
          title="아직 등록된 프로젝트가 없습니다"
          desc={dataMode === "real" ? "PILOT은 실제 진행 프로젝트 5건부터 시작합니다. 한 건씩 등록하거나, 쓰던 엑셀 목록을 CSV로 한 번에 가져오세요." : "새 프로젝트를 등록하거나 CSV로 가져오세요."}
          actions={[
            { label: "＋ 새 프로젝트", onClick: () => setCreating(true), primary: true },
            { label: "⬆ CSV 가져오기", onClick: () => setImporting(true) },
          ]}
        />
      )}

      {/* ------------------------------ LIST VIEW ------------------------------ */}
      {view === "list" && projects.length > 0 && (
        <div className="relative overflow-hidden rounded-2xl border border-line bg-surface shadow-sm">
          <table className="w-full text-sm">
            <thead className="hidden border-b border-line text-left text-[0.6875rem] text-muted md:table-header-group">
              <tr>
                <th className="px-4 py-3 font-medium">프로젝트</th>
                <th className="px-3 py-3 font-medium">단계</th>
                <th className="px-3 py-3 font-medium">납기</th>
                <th className="hidden px-3 py-3 font-medium xl:table-cell">담당</th>
                <th className="px-3 py-3 text-right font-medium">견적금액</th>
                <th className="w-10 px-2 py-3"><span className="sr-only">상세</span></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const d = p.stage === "완료" ? null : dday(p.deadline);
                return (
                  <tr
                    key={p.id}
                    onClick={() => setSelId(p.id)}
                    className="tap cursor-pointer border-b border-line last:border-0 hover:bg-canvas"
                    style={{ boxShadow: `inset 3px 0 0 0 ${p.risk === "높음" ? "var(--ic-risk)" : p.risk === "보통" ? "var(--ic-sales)" : "transparent"}` }}
                  >
                    <td className="px-4 py-3.5">
                      <p className="font-bold leading-snug text-ink">
                        {p.client}
                        {p.fromInquiry && (
                          <span className="ml-2 rounded bg-[var(--ic-overview)]/12 px-1.5 py-0.5 text-[0.625rem] font-bold text-[var(--ink-overview)]">신규문의</span>
                        )}
                      </p>
                      <p className="mt-0.5 text-[0.8125rem] text-ink-2">{p.name}</p>
                      {(() => { const h = hits.get(p.id); return h && h !== "title" ? <p className="mt-1 text-xs text-muted" data-testid="note-hit">메모: {h.snippet}</p> : null; })()}
                      {/* mobile 보조 정보 */}
                      <p className="mt-1 text-[0.6875rem] text-muted md:hidden">
                        {p.stage} · {p.deadline}{p.owner === "미배정" && <span className="ml-1 font-semibold text-[var(--ink-sales)]">· 담당 미배정</span>}
                        {d && <b className={`ml-1 ${d.urgent ? "text-[var(--ink-risk)]" : ""}`}>{d.label}</b>}
                      </p>
                    </td>
                    <td className="hidden px-3 py-3.5 md:table-cell">
                      <span
                        className="whitespace-nowrap rounded-full px-2.5 py-1 text-[0.6875rem] font-bold"
                        style={{ color: STAGE_INK[p.stage], background: `color-mix(in srgb, ${STAGE_COLORS[p.stage]} 12%, transparent)` }}
                      >
                        {p.stage}
                      </span>
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-3.5 tabular-nums text-ink-2 md:table-cell">
                      {p.deadline}
                      {d && (
                        <span className={`ml-1.5 text-[0.6875rem] font-bold ${d.urgent ? "text-[var(--ink-risk)]" : "text-muted"}`}>{d.label}</span>
                      )}
                    </td>
                    <td className="hidden px-3 py-3.5 text-ink-2 xl:table-cell">{p.owner === "미배정" ? <span className="font-semibold text-[var(--ink-sales)]">미배정</span> : p.owner}</td>
                    <td className="hidden whitespace-nowrap px-3 py-3.5 text-right tabular-nums font-medium text-ink md:table-cell">
                      {!canSeeMoney ? <span className="text-muted">—</span> : p.budget ? fmtKRWshort(p.budget) : <span className="text-muted">견적 전</span>}
                    </td>
                    <td className="px-2 py-3.5 text-center text-muted" aria-hidden>›</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filtered.length === 0 && !foldDone && (
            <div className="px-4 py-14 text-center" data-testid="pipeline-none">
              <p className="t-h3 text-ink">
                {q.trim() ? <>&lsquo;{q.trim()}&rsquo; — 찾는 프로젝트가 없습니다</> : <>&lsquo;{stageFilter}&rsquo; 단계에 프로젝트가 없습니다</>}
              </p>
              <p className="mt-2 t-body">{narrowed ? "검색어를 줄이거나 담당자·단계 조건을 지워 보세요." : "다른 단계를 선택하거나 전체 목록에서 확인하세요."}</p>
              <button onClick={clear} className="tap btn btn-ghost btn-sm mt-5">
                전체 보기
              </button>
            </div>
          )}
          {doneCount > 5 && !narrowed && stageFilter === "전체" && (
            <button type="button" onClick={() => setShowDone((v) => !v)} aria-expanded={showDone} className="tap w-full border-t border-line py-3 text-center text-xs font-semibold text-muted hover:bg-canvas hover:text-ink" data-testid="done-fold">
              {showDone ? "완료 접기" : `완료 ${doneCount}건 펼치기`}
            </button>
          )}
        </div>
      )}

      {/* ------------------------------ BOARD VIEW ----------------------------- */}
      {view === "board" && projects.length > 0 && (
        <div className="grid min-w-0 gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(8.5rem, 1fr))" }}>
          {STAGES.map((s) => {
            const list = matched.filter((p) => p.stage === s); // 접기는 목록에서만 — 보드 칸이 비어 보이면 안 된다
            return (
              <div key={s} className="min-w-0 rounded-xl bg-soft/60 p-2">
                <div className="flex items-center justify-between px-1 py-1">
                  <p className="flex min-w-0 items-center gap-1.5 text-[0.6875rem] font-bold text-ink-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: STAGE_COLORS[s] }} aria-hidden />
                    <span className="truncate">{s}</span>
                  </p>
                  <span className="text-[0.6875rem] font-bold tabular-nums text-muted">{list.length}</span>
                </div>
                <div className="mt-1 space-y-2">
                  {list.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setSelId(p.id)}
                      className="tap hover-lift block w-full rounded-lg border border-line bg-surface p-2.5 text-left shadow-sm"
                      style={{ borderLeftWidth: 3, borderLeftColor: p.risk === "높음" ? "var(--ic-risk)" : p.risk === "보통" ? "var(--ic-sales)" : "var(--line)" }}
                    >
                      <p className="line-clamp-2 text-[0.75rem] font-bold leading-snug text-ink">{p.client}</p>
                      <p className="mt-0.5 line-clamp-1 text-[0.6875rem] text-ink-2">{p.name}</p>
                      <p className="mt-1 text-[0.625rem] tabular-nums text-muted">{p.deadline.slice(5)}</p>
                    </button>
                  ))}
                  {list.length === 0 && <p className="py-2 text-center text-[0.625rem] text-muted">없음</p>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {archivedProjects.length > 0 && (
        <button type="button" onClick={() => setVault(true)} className="tap flex w-full items-center justify-between rounded-xl border border-dashed border-line px-4 py-2.5 text-xs font-semibold text-muted hover:bg-soft hover:text-ink" data-testid="vault-open">
          <span>🗄 보관함 <span className="tabular-nums">{archivedProjects.length}건</span></span>
          <span aria-hidden>열기 →</span>
        </button>
      )}

      <p className="text-[0.6875rem] text-muted">
        ※ 공공입찰 트랙(발굴→검토→준비→제출→결과)은 <b>입찰·제안 관리</b>에서 별도로 관리합니다.
      </p>

      {creating && (
        <Overlay onClose={() => { setCreating(false); setForClient(""); }} align="right" labelledBy="new-proj-title">
          <div className="anim-drawer-r flex h-dvh w-[min(94vw,520px)] flex-col overflow-y-auto bg-surface shadow-2xl">
            <div className="sheet-head flex items-start justify-between gap-3 border-b border-line p-5">
              <div>
                <h3 id="new-proj-title" className="text-lg font-black text-ink">새 프로젝트 등록</h3>
                <p className="mt-0.5 text-xs text-muted">필수는 발주처·사업명뿐입니다. 나머지는 나중에 채워도 됩니다.</p>
              </div>
              <button onClick={() => { setCreating(false); setForClient(""); }} className="tap rounded-lg p-2 text-muted hover:bg-soft" aria-label="닫기">✕</button>
            </div>
            <div className="p-5">
              <ProjectForm client={forClient} onDone={() => { setCreating(false); setForClient(""); }} onCreated={(p) => { clear(); setTimeout(() => setSelId(p.id), 50); }} />
            </div>
          </div>
        </Overlay>
      )}
      {importing && (
        <Overlay onClose={() => setImporting(false)} align="right" labelledBy="csv-title">
          <div className="anim-drawer-r flex h-dvh w-[min(94vw,560px)] flex-col overflow-y-auto bg-surface shadow-2xl">
            <div className="sheet-head flex items-start justify-between gap-3 border-b border-line p-5">
              <div>
                <h3 id="csv-title" className="text-lg font-black text-ink">CSV로 프로젝트 가져오기</h3>
                <p className="mt-0.5 text-xs text-muted">엑셀에서 &lsquo;CSV UTF-8&rsquo;로 저장한 파일이나 복사한 표를 그대로 넣으세요.</p>
              </div>
              <button onClick={() => setImporting(false)} className="tap rounded-lg p-2 text-muted hover:bg-soft" aria-label="닫기">✕</button>
            </div>
            <div className="p-5">
              <CsvImport onDone={() => setImporting(false)} />
            </div>
          </div>
        </Overlay>
      )}

      {current && <ProjectDrawer project={current} view={selView} onViewed={() => setSelView(null)} onClose={() => { setSelId(null); setSelView(null); }} />}
      {vault && <ArchiveSheet onClose={() => setVault(false)} />}
      <Suspense fallback={null}>
        <OpenFromLink onNew={(c) => { setForClient(c); setCreating(true); }} onOpen={openById} onFind={(v) => { setQ(v); setWho("전체"); setStageFilter("전체"); }} />
      </Suspense>
    </div>
  );
}

/** ?new=1 · ?open=<id> · ?q=<검색어> — 할 일·알림·검색에서 그 프로젝트로 바로 온다. 처리한 뒤 주소에서 지운다 */
function OpenFromLink({ onNew, onOpen, onFind }: { onNew: (client: string) => void; onOpen: (id: string, view?: string | null) => void; onFind: (q: string) => void }) {
  const q = useSearchParams();
  const isNew = q.get("new") === "1";
  const id = q.get("open");
  const find = q.get("q");
  useEffect(() => {
    if (!isNew && !id && !find) return;
    if (find) onFind(find);
    if (isNew) onNew(q.get("client") ?? "");
    if (id) onOpen(id, q.get("view"));
    // router.replace는 서버에 다녀온다 — 신호가 없으면 화면이 통째로 다시 열려 방금 연 창이 닫힌다 (v32). 주소만 바꾼다
    window.history.replaceState(null, "", "/ax/pipeline");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, id, find]);
  return null;
}
