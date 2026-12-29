"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/Toast";

/* ---------------------------------------------------------------------------
   앱으로 설치 (v18) — 현장에서 폰 홈 화면에 올려 바로 여는 안내.
   Chrome/Edge는 beforeinstallprompt를 잡아 버튼 하나로, iOS Safari는 공유 메뉴 안내.
   이미 설치된 창(standalone)에서는 상태만 보여준다. 오프라인 캐시는 없다 — 그렇게 말하지 않는다.
--------------------------------------------------------------------------- */

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

export function InstallCard() {
  const [standalone, setStandalone] = useState(false);
  const [bip, setBip] = useState<BIP | null>(null);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    try {
      setStandalone(window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);
      setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    } catch {}
    const onBip = (e: Event) => { e.preventDefault(); setBip(e as BIP); };
    window.addEventListener("beforeinstallprompt", onBip);
    const onInstalled = () => { setStandalone(true); setBip(null); toast("홈 화면에 추가됐습니다"); };
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onBip); window.removeEventListener("appinstalled", onInstalled); };
  }, []);

  return (
    <div className="rounded-xl border border-line bg-canvas p-4" data-testid="install-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-ink">홈 화면에 추가 (앱처럼 열기)</p>
          <p className="mt-0.5 text-xs text-muted">
            {standalone ? "지금 앱 창으로 열려 있습니다." : "현장에서 주소를 치지 않고 아이콘으로 바로 엽니다. 데이터는 이 기기 브라우저에 저장됩니다."}
          </p>
        </div>
        {standalone ? (
          <span className="rounded-full bg-[var(--ic-evidence)]/12 px-2.5 py-1 text-[0.6875rem] font-bold text-[var(--ink-evidence)]">설치됨</span>
        ) : bip ? (
          <button
            onClick={async () => { await bip.prompt(); const r = await bip.userChoice; if (r.outcome !== "accepted") toast("설치를 취소했습니다", "info"); }}
            className="tap btn btn-primary btn-sm"
          >
            ⬇ 설치
          </button>
        ) : null}
      </div>
      {!standalone && !bip && (
        <ol className="mt-3 space-y-1 text-xs text-ink-2">
          {ios ? (
            <>
              <li>1. Safari 하단 <b>공유</b> 버튼을 누릅니다.</li>
              <li>2. <b>홈 화면에 추가</b>를 고르고 추가를 누릅니다.</li>
            </>
          ) : (
            <>
              <li>1. 브라우저 메뉴(⋮)에서 <b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 고릅니다.</li>
              <li>2. 주소창 오른쪽에 설치 아이콘이 보이면 그걸 눌러도 됩니다.</li>
            </>
          )}
        </ol>
      )}
      <p className="mt-2 text-[0.6875rem] text-muted">오프라인 저장(캐시)은 넣지 않았습니다 — 네트워크가 끊기면 새 화면은 열리지 않습니다.</p>
    </div>
  );
}
