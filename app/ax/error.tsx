"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useApp } from "@/lib/store";
import { saveJson } from "@/lib/file";
import { localDate } from "@/lib/date";

/* 한 화면이 깨져도 메뉴와 다른 화면은 살아 있게 (v25). 가장 먼저 할 말은 '데이터는 그대로 있다'이다 */
export default function AxError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { exportState } = useApp();
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="p-4 sm:p-6">
      <div role="alert" className="mx-auto mt-6 max-w-lg rounded-2xl border border-[var(--ic-risk)]/35 bg-surface p-6 text-center shadow-sm" data-testid="ax-error">
        <h2 className="text-lg font-black text-ink">이 화면을 그리지 못했습니다</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">입력한 데이터는 그대로 있습니다. 다른 메뉴는 계속 쓸 수 있습니다. 같은 일이 되풀이되면 백업 파일을 받아 담당자에게 보내 주세요.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={reset} className="tap btn btn-primary btn-sm">다시 시도</button>
          <button type="button" onClick={() => saveJson(`shine-ax-backup-${localDate()}.json`, exportState())} className="tap btn btn-ghost btn-sm">⬇ 데이터 백업 받기</button>
          <Link href="/ax" className="tap btn btn-ghost btn-sm">대시보드로</Link>
        </div>
      </div>
    </div>
  );
}
