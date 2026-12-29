"use client";

import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/lib/store";
import { saveJson } from "@/lib/file";
import { localDate } from "@/lib/date";
import { toast } from "@/components/Toast";

/* 저장 지킴이 (v20) — 브라우저가 저장을 거부하면 그 자리에서 알린다.
   예전에는 실패해도 화면은 멀쩡했고, 새로고침하는 순간 그날 입력이 사라졌다. */
export function useBackup() {
  const { exportState, markBackup } = useApp();
  return (prefix = "shine-ax-backup") => {
    saveJson(`${prefix}-${localDate()}.json`, exportState());
    markBackup();
  };
}

export function SaveGuard() {
  const { saveError, loadBroken } = useApp();
  const backup = useBackup();
  const [seen, setSeen] = useState(false);
  if (saveError)
    return (
      <div role="alert" className="no-print border-b border-[var(--ic-risk)]/40 bg-[var(--ic-risk)]/10 px-4 py-3 sm:px-6" data-testid="save-error">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-sm text-ink">
            <b className="text-[var(--ink-risk)]">방금 바꾼 내용이 저장되지 않았습니다.</b>{" "}
            {saveError === "quota" ? "이 브라우저의 저장 공간이 가득 찼습니다." : "이 브라우저가 저장을 막고 있습니다(비공개 창 등)."} 창을 닫기 전에 백업 파일을 받아 두세요.
          </p>
          <button type="button" onClick={() => { backup(); toast("백업 파일을 내려받았습니다 — 다른 브라우저에서 가져올 수 있습니다"); }} className="tap btn btn-primary btn-sm shrink-0">⬇ 지금 백업</button>
        </div>
      </div>
    );
  if (loadBroken && !seen)
    return (
      <div role="alert" className="no-print border-b border-[var(--ic-sales)]/40 bg-[var(--ic-sales)]/10 px-4 py-3 sm:px-6" data-testid="load-broken">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 text-sm text-ink">
            <b className="text-[var(--ink-sales)]">저장된 데이터를 읽지 못해 처음 상태로 열었습니다.</b>{" "}
            {loadBroken === "kept" ? <>원래 내용은 지우지 않고 설정 &gt; 데이터의 &lsquo;되돌리기 사본&rsquo;에 남겨 두었습니다. 최근 백업 파일이 있으면 가져오세요.</> : "공간이 모자라 원래 내용을 사본으로 남기지 못했습니다. 최근 백업 파일을 가져오세요."}
          </p>
          <span className="flex shrink-0 gap-2">
            <Link href="/ax/settings#backup" className="tap btn btn-primary btn-sm">복구하러 가기</Link>
            <button type="button" onClick={() => setSeen(true)} className="tap btn btn-ghost btn-sm">닫기</button>
          </span>
        </div>
      </div>
    );
  return null;
}
