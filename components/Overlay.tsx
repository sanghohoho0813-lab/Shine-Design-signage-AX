"use client";

import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

/* ---------------------------------------------------------------------------
   Overlay base — backdrop + ESC + scroll lock, with guaranteed cleanup
   (v1.1 Overlay Lifecycle: no ghost backdrop / pointer-events / scroll lock)

   v18:
   - 폰(≤640px)에서 오른쪽 서랍은 아래에서 올라오는 바텀시트가 된다(.ov-sheet CSS).
     손잡이를 잡고 아래로 쓸어내리면 닫힌다.
   - 포커스 트랩: Tab이 다이얼로그 밖으로 나가지 않고, 열리면 첫 버튼으로 포커스가 들어간다.
--------------------------------------------------------------------------- */

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** 겹쳐 열린 창 — ESC와 Tab은 맨 위 창에만 듣는다. 서랍 위에 사진을 띄웠을 때 ESC 한 번에 둘 다 닫히지 않게 (v24) */
const stack: object[] = [];
/** 스크롤 잠금은 몇 겹이든 한 번만 — 두 창이 한꺼번에 닫히면 안쪽이 기억한 hidden이 남아 화면이 굳었다 */
let unlocked = "";

export function Overlay({
  onClose,
  children,
  align = "center",
  labelledBy,
  label,
  sheetOnMobile,
}: {
  onClose: () => void;
  children: React.ReactNode;
  align?: "center" | "top" | "bottom" | "left" | "right";
  labelledBy?: string;
  /** 제목 요소가 없을 때의 이름 — 낭독기가 '대화상자'라고만 읽지 않게 */
  label?: string;
  /** 폰에서 바텀시트로 바꿀지 — 기본값은 오른쪽 서랍만 */
  sheetOnMobile?: boolean;
}) {
  const sheet = sheetOnMobile ?? align === "right";
  // onClose는 ref로 — 부모가 재렌더되어 함수 참조가 바뀌어도 effect가 다시 돌지 않게 한다.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const panelRef = useRef<HTMLDivElement>(null);
  const touch = useRef<{ y: number; atTop: boolean } | null>(null);
  const self = useRef<object>({});

  useEffect(() => {
    // 열기 전 포커스를 기억했다가 닫힐 때 되돌린다 (v3.0 Q-4 Focus restoration)
    const opener = document.activeElement as HTMLElement | null;
    const focusables = () =>
      panelRef.current ? [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null) : [];
    const me = self.current;
    if (!stack.length) { unlocked = document.body.style.overflow; document.body.style.overflow = "hidden"; }
    stack.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      if (e.key === "Escape") return onCloseRef.current();
      if (e.key !== "Tab") return;
      const f = focusables();
      if (!f.length) return;
      const first = f[0];
      const last = f[f.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !panelRef.current?.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !panelRef.current?.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    /* Browser Back safety — 히스토리에 항목을 쌓지 않는다(Next 라우터와 충돌).
       대신 뒤로가기(popstate)가 오면 즉시 닫아 백드롭·스크롤 잠금이 남지 않게 한다. */
    const onPop = () => onCloseRef.current();
    window.addEventListener("popstate", onPop);
    window.addEventListener("keydown", onKey);
    // 첫 포커스 — 입력칸은 피한다(폰 키보드가 튀어나오지 않게). 버튼·링크가 없으면 패널 자체.
    const t = setTimeout(() => {
      const el = panelRef.current;
      if (!el || el.contains(document.activeElement)) return;
      const first = el.querySelector<HTMLElement>("button:not([disabled]), a[href]") ?? el;
      first.focus({ preventScroll: true });
    }, 30);
    return () => {
      stack.splice(stack.indexOf(me), 1);
      if (!stack.length) document.body.style.overflow = unlocked;
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("popstate", onPop);
      if (opener && typeof opener.focus === "function") setTimeout(() => opener.focus(), 0);
    };
  }, []);

  const alignCls =
    align === "bottom"
      ? "items-end justify-center"
      : align === "top"
        ? "items-start justify-center sm:pt-[10vh]"
      : align === "left"
        ? "items-stretch justify-start"
        : align === "right"
          ? "items-stretch justify-end"
          : "items-center justify-center";

  /* 쓸어내려 닫기 — 시트 모드에서, 스크롤이 맨 위일 때 90px 이상 아래로 */
  const onTouchStart = (e: React.TouchEvent) => {
    // 포털 안의 창에서 난 손짓도 React에서는 부모까지 올라온다 — 맨 위 창일 때만 듣는다
    if (!sheet || window.innerWidth > 640 || stack[stack.length - 1] !== self.current) return;
    const scroller = (e.target as HTMLElement).closest("[data-ov-scroll], .overflow-y-auto, .overflow-auto") as HTMLElement | null;
    touch.current = { y: e.touches[0].clientY, atTop: !scroller || scroller.scrollTop <= 0 };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = touch.current;
    touch.current = null;
    if (!t || !t.atTop) return;
    if (e.changedTouches[0].clientY - t.y > 90) onCloseRef.current();
  };

  return createPortal(
    <div
      className={`fixed inset-0 z-[100] flex ${alignCls} anim-fade ${sheet ? "ov-sheet" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
    >
      <div className="absolute inset-0 bg-black/55" onClick={onClose} aria-hidden />
      <div ref={panelRef} tabIndex={-1} data-align={align} className="ov-panel relative max-h-full overflow-auto outline-none" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {children}
      </div>
    </div>,
    document.body,
  );
}
