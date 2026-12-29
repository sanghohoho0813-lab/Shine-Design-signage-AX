"use client";

import { useApp, fmtTime } from "@/lib/store";
import { isSeedProjectId } from "@/lib/data";
import { Overlay } from "@/components/Overlay";
import { toast } from "@/components/Toast";

/* 보관함 (v20) — 치운 프로젝트를 되돌리거나, 개인정보 삭제 요청처럼 정말 필요할 때만 완전히 지운다 */
export function ArchiveSheet({ onClose }: { onClose: () => void }) {
  const { archivedProjects, unarchiveProject, deleteProject } = useApp();
  return (
    <Overlay onClose={onClose} align="right" labelledBy="vault-title">
      <div className="anim-drawer-r flex h-dvh w-[min(94vw,460px)] flex-col overflow-y-auto bg-surface shadow-2xl" data-testid="vault">
        <div className="sheet-head flex items-start justify-between gap-3 border-b border-line p-5">
          <div>
            <h3 id="vault-title" className="text-lg font-black text-ink">보관함</h3>
            <p className="mt-0.5 text-xs text-muted">목록과 KPI에서 뺀 프로젝트입니다. 되돌리면 이력까지 그대로 돌아옵니다.</p>
          </div>
          <button onClick={onClose} className="tap rounded-lg p-2 text-muted hover:bg-soft" aria-label="닫기">✕</button>
        </div>
        {archivedProjects.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">보관함이 비었습니다.</p>
        ) : (
          <ul className="divide-y divide-line px-5" aria-label="보관한 프로젝트">
            {archivedProjects.map((p) => (
              <li key={p.id} className="py-4">
                <p className="break-words font-bold text-ink">{p.client}</p>
                <p className="break-words text-sm text-ink-2">{p.name}</p>
                <p className="mt-1 text-xs text-muted">{p.archived?.reason} · {fmtTime(p.archived?.at ?? null)}{p.archived?.by ? ` · ${p.archived.by}` : ""} · {p.stage}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => { unarchiveProject(p.id); toast(`${p.client} — 목록으로 되돌렸습니다`); }} className="tap btn btn-primary btn-sm">↩ 되돌리기</button>
                  {!isSeedProjectId(p.id) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!window.confirm(`'${p.client} · ${p.name}'의 기록·연락처·이력·사진·견적서와 고객 문의 원본, 딸린 발주를 완전히 지웁니다.\n사진 파일은 되돌릴 수 없습니다. 나머지 직전 상태는 설정 > 데이터의 '되돌리기 사본'에 남습니다. 개인정보 삭제 요청이라면 거기서 사본도 지워 주세요. 계속할까요?`)) return;
                        if (deleteProject(p.id)) toast("완전히 지웠습니다");
                      }}
                      className="tap btn btn-ghost btn-sm text-[var(--ink-risk)]"
                    >
                      완전 삭제
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Overlay>
  );
}
