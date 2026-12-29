"use client";

import { useEffect, useState } from "react";
import { useApp, fmtTime } from "@/lib/store";
import type { MergeSummary } from "@/lib/merge";
import { clearRecovery, readRecovery, type RecoveryCopy } from "@/lib/recovery";
import { dayOf, daysBetween, localDate } from "@/lib/date";
import { saveJson } from "@/lib/file";
import { BACKUP_DAYS } from "@/lib/todo";
import { toast } from "@/components/Toast";
import { useBackup } from "./SaveGuard";

/* ---------------------------------------------------------------------------
   데이터 지키기 (v20) — 서버가 없는 동안 데이터는 이 브라우저에만 있다.
   · 백업: 마지막으로 언제 받았는지 보여주고, 7일이 지나면 오늘 할 일로 올린다
   · 가져오기(통째로 바꾸기) / 팀 데이터 합치기(양쪽 기록을 모두 남기기) — 다른 일이라 나눠 둔다
   · 되돌리기 사본: 큰 변경 직전 상태 최대 3개
--------------------------------------------------------------------------- */

const readFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
  const input = e.target;
  const f = input.files?.[0];
  if (!f) return null;
  const text = await f.text();
  input.value = "";
  return { name: f.name, text };
};

export function DataSafety() {
  const app = useApp();
  const backup = useBackup();
  const [copies, setCopies] = useState<RecoveryCopy[]>([]);
  const [merge, setMerge] = useState<{ name: string; text: string; by?: string; at?: string; sum: MergeSummary } | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [size, setSize] = useState(0);

  useEffect(() => {
    const load = () => setCopies(readRecovery());
    load();
    window.addEventListener("shine-recovery", load);
    try {
      setCanShare(typeof navigator.canShare === "function" && navigator.canShare({ files: [new File(["{}"], "a.json", { type: "application/json" })] }));
    } catch {}
    return () => window.removeEventListener("shine-recovery", load);
  }, []);
  useEffect(() => { try { setSize((localStorage.getItem("shine-ax-state-v1") ?? "").length); } catch {} }, [app.updatedAt]);

  const days = app.lastBackupAt ? daysBetween(dayOf(app.lastBackupAt), localDate()) : null;
  const stale = app.dataMode === "real" && (days === null || days >= BACKUP_DAYS);

  const share = async () => {
    const name = `shine-ax-${app.me ? app.me + "-" : ""}${localDate()}.json`;
    try {
      await navigator.share({ files: [new File([app.exportState()], name, { type: "application/json" })], title: "샤인디자인 AX 데이터" });
      app.markBackup();
    } catch (e) {
      if ((e as DOMException)?.name !== "AbortError") { saveJson(name, app.exportState()); app.markBackup(); toast("공유할 수 없어 파일로 내려받았습니다", "info"); }
    }
  };

  const pickMerge = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = await readFile(e);
    if (!f) return;
    const sum = app.previewMerge(f.text);
    if (!sum) { toast("이 앱의 백업 파일이 아닙니다 — 아무것도 바꾸지 않았습니다", "info"); return; }
    let meta: { exportedBy?: string; exportedAt?: string } = {};
    try { meta = JSON.parse(f.text); } catch {}
    setMerge({ ...f, sum, by: typeof meta.exportedBy === "string" ? meta.exportedBy : undefined, at: typeof meta.exportedAt === "string" ? meta.exportedAt : undefined });
  };

  return (
    <div id="backup" className="scroll-mt-24 space-y-3" data-testid="data-safety">
      {/* 백업 */}
      <div className={`rounded-xl border p-3.5 ${stale ? "border-[var(--ic-sales)]/50 bg-[var(--ic-sales)]/6" : "border-line"}`}>
        <p className="text-sm font-bold text-ink">백업</p>
        <p className="mt-0.5 text-xs text-ink-2" data-testid="backup-status">
          {days === null ? "아직 백업한 적이 없습니다." : days === 0 ? "오늘 백업했습니다." : `마지막 백업 ${days}일 전 (${fmtTime(app.lastBackupAt)})`}{" "}
          <span className="text-muted">데이터는 이 브라우저에만 있습니다{size ? ` · 저장량 ${size < 102400 ? `${Math.max(1, Math.round(size / 1024))}KB` : `${(size / 1048576).toFixed(1)}MB`} / 약 5MB` : ""}</span>
        </p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" onClick={() => { backup(); toast("전체 데이터를 JSON으로 내려받았습니다"); }} className="tap btn btn-primary btn-sm">⬇ 전체 데이터 내보내기 (JSON)</button>
          {canShare && <button type="button" onClick={share} className="tap btn btn-ghost btn-sm">↗ 카톡·메일로 보내기</button>}
        </div>
        <p className="mt-2 text-[0.6875rem] text-muted">파일에는 발주처 연락처와 금액이 들어 있습니다. 회사 사람에게만 보내세요.</p>
      </div>

      {/* 합치기 */}
      <div className="rounded-xl border border-line p-3.5" data-testid="merge-box">
        <p className="text-sm font-bold text-ink">팀 데이터 합치기</p>
        <p className="mt-0.5 text-xs text-ink-2">다른 사람이 자기 폰이나 PC에서 내보낸 파일을 고르면 양쪽 기록을 하나로 모읍니다. 내 기록은 사라지지 않습니다.</p>
        <label className="tap btn btn-ghost btn-sm mt-2.5 cursor-pointer">
          ⇄ 합칠 파일 고르기
          <input type="file" accept="application/json,.json" className="sr-only" aria-label="합칠 팀 데이터 JSON" onChange={pickMerge} />
        </label>
        {merge && (
          <div className="mt-3 rounded-lg bg-canvas p-3.5" data-testid="merge-preview" aria-live="polite">
            <p className="text-xs text-muted">{merge.name}{merge.by ? ` · ${merge.by}` : ""}{merge.at ? ` · ${fmtTime(merge.at)}에 내보냄` : ""}</p>
            {!merge.sum.any ? (
              <p className="mt-1 text-sm font-semibold text-ink">새로 들어올 기록이 없습니다. 이미 같은 내용입니다.</p>
            ) : (
              <>
                <ul className="mt-1.5 space-y-1 text-sm text-ink-2">
                  {merge.sum.added.length > 0 && <li>새 프로젝트 <b className="text-ink">{merge.sum.added.length}건</b> <span className="text-xs text-muted">{merge.sum.added.slice(0, 3).map((p) => p.client).join(", ")}{merge.sum.added.length > 3 ? " 외" : ""}</span></li>}
                  {merge.sum.updated.length > 0 && <li>바뀌는 프로젝트 <b className="text-ink">{merge.sum.updated.length}건</b> <span className="text-xs text-muted">{merge.sum.updated.slice(0, 3).map((p) => p.client).join(", ")}{merge.sum.updated.length > 3 ? " 외" : ""}</span></li>}
                  {merge.sum.notes > 0 && <li>기록(메모·통화·현장) <b className="text-ink">{merge.sum.notes}건</b></li>}
                  {merge.sum.inquiries + merge.sum.bids + merge.sum.orders > 0 && <li>문의 {merge.sum.inquiries} · 입찰 {merge.sum.bids} · 발주 {merge.sum.orders}건</li>}
                  {merge.sum.other && <li>입찰 서류 체크 · 팀 목록 · Baseline 등</li>}
                </ul>
                {merge.sum.twins.length > 0 && (
                  <p className="mt-2 rounded-lg border border-[var(--ic-sales)]/40 bg-[var(--ic-sales)]/8 p-2.5 text-xs text-ink-2">
                    <b className="text-[var(--ink-sales)]">같은 이름으로 따로 등록된 건 {merge.sum.twins.length}건:</b> {merge.sum.twins.map((p) => `${p.client} · ${p.name}`).join(" / ")}. 합친 뒤 한쪽을 &lsquo;중복 등록&rsquo;으로 보관하세요.
                  </p>
                )}
                <p className="mt-2 text-[0.6875rem] text-muted">같은 프로젝트를 둘이 고쳤으면 단계·금액·담당은 나중에 고친 쪽을 쓰고, 이력과 메모는 양쪽을 모두 남깁니다.</p>
              </>
            )}
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={() => setMerge(null)} className="tap btn btn-ghost btn-sm">{merge.sum.any ? "취소" : "닫기"}</button>
              {merge.sum.any && (
                <button type="button" onClick={() => { if (app.applyMerge(merge.text)) { setMerge(null); toast("합쳤습니다 — 되돌리려면 아래 '되돌리기 사본'에서"); } }} className="tap btn btn-primary btn-sm">합치기</button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 통째로 바꾸기 */}
      <div className="rounded-xl border border-line p-3.5">
        <p className="text-sm font-bold text-ink">백업에서 되살리기</p>
        <p className="mt-0.5 text-xs text-ink-2">지금 내용을 백업 파일 내용으로 <b>통째로 바꿉니다</b>. 새 기기로 옮기거나 되돌아갈 때 쓰세요.</p>
        <label className="tap btn btn-ghost btn-sm mt-2.5 cursor-pointer">
          ⬆ 가져오기
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            aria-label="백업 JSON 가져오기"
            onChange={async (e) => {
              const f = await readFile(e);
              if (!f) return;
              if (!window.confirm("현재 브라우저의 데이터를 이 파일 내용으로 바꿉니다. 지금 상태는 '되돌리기 사본'에 남습니다. 계속할까요?")) return;
              const r = app.importState(f.text);
              toast(r === "ok" ? "가져오기 완료 — 화면을 새로고침해도 유지됩니다" : r === "bad" ? "가져오기 실패 — 형식이 맞지 않습니다. 기존 데이터는 그대로입니다" : "가져오지 않았습니다 — 기존 데이터는 그대로입니다", r === "ok" ? "ok" : "info");
            }}
          />
        </label>
      </div>

      {/* 되돌리기 사본 */}
      {copies.length > 0 && (
        <div className="rounded-xl border border-line p-3.5" data-testid="recovery">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-ink">되돌리기 사본 <span className="text-xs font-normal text-muted">— 큰 변경 직전 상태, 최근 3개</span></p>
            <button type="button" onClick={() => { if (window.confirm("되돌리기 사본을 모두 지웁니다. 개인정보 삭제 요청을 처리했거나 저장 공간이 모자랄 때 쓰세요. 계속할까요?")) { clearRecovery(); toast("되돌리기 사본을 지웠습니다"); } }} className="tap tap-pad text-xs font-semibold text-muted hover:text-ink">사본 지우기</button>
          </div>
          <ul className="mt-1 divide-y divide-line">
            {copies.map((c) => {
              const readable = c.raw.trim().startsWith("{") && c.reason !== "저장값을 읽지 못함";
              return (
                <li key={c.at} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="min-w-0 text-sm text-ink-2">{c.reason} <span className="text-xs tabular-nums text-muted">{fmtTime(c.at)}</span></span>
                  <span className="flex gap-2">
                    <button type="button" onClick={() => saveJson(`shine-ax-recovery-${dayOf(c.at)}.json`, c.raw)} className="tap btn btn-ghost btn-sm">⬇ 파일로</button>
                    {readable && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!window.confirm(`'${c.reason}' 상태로 되돌립니다. 그 뒤에 넣은 내용은 새 사본에 남습니다. 계속할까요?`)) return;
                          const r = app.importState(c.raw);
                          if (r !== "cancel") toast(r === "ok" ? "되돌렸습니다" : "이 사본은 읽을 수 없습니다", "info");
                        }}
                        className="tap btn btn-ghost btn-sm"
                      >
                        ↩ 이 상태로
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
