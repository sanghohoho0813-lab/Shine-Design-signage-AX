"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";

/* 이벤트 기반 토스트. 사용: toast("문의가 접수되었습니다")
   v20 — toastUndo("설치 단계로 이동", () => …): '되돌리기' 버튼이 붙고 7초 머문다.
   실수는 확인창으로 막기보다 바로 되돌릴 수 있게 한다(확인창은 매번 눌러 넘기게 된다).
   키보드로는 Ctrl/⌘+Z — 입력칸 안에서는 브라우저의 글자 되돌리기를 그대로 둔다. */
export function toast(message: string, tone: "ok" | "info" = "ok") {
  window.dispatchEvent(new CustomEvent("shine-toast", { detail: { message, tone } }));
}
export function toastUndo(message: string, undo: () => void, label = "되돌리기") {
  window.dispatchEvent(new CustomEvent("shine-toast", { detail: { message, tone: "ok", action: { label, run: undo } } }));
}

interface ToastItem {
  id: number;
  message: string;
  tone: "ok" | "info";
  action?: { label: string; run: () => void };
}

const TYPING = "input, textarea, select, [contenteditable='true']";

export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [mounted, setMounted] = useState(false);
  const latest = useRef<ToastItem[]>([]);
  latest.current = items;

  const drop = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const act = useCallback((t: ToastItem) => {
    drop(t.id);
    t.action?.run();
  }, [drop]);

  useEffect(() => {
    setMounted(true);
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail as Omit<ToastItem, "id">;
      const id = Date.now() + Math.random();
      // 되돌리기는 마지막 것 하나만 — 두 개가 쌓이면 무엇을 되돌리는지 헷갈린다
      setItems((xs) => [...(d.action ? xs.filter((x) => !x.action) : xs).slice(-2), { ...d, id }]);
      setTimeout(() => drop(id), d.action ? 7000 : 2800);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== "z") return;
      if ((e.target as HTMLElement | null)?.closest?.(TYPING)) return;
      const t = [...latest.current].reverse().find((x) => x.action);
      if (!t) return;
      e.preventDefault();
      act(t);
    };
    window.addEventListener("shine-toast", on);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("shine-toast", on);
      window.removeEventListener("keydown", onKey);
    };
  }, [act, drop]);

  const ax = usePathname().startsWith("/ax");
  if (!mounted || items.length === 0) return null;
  return createPortal(
    <div className={`toaster no-print pointer-events-none fixed inset-x-0 z-[130] flex flex-col items-center gap-2 px-4 ${ax ? "toaster-ax" : ""}`} role="status" aria-live="polite">
      {items.map((t) => (
        <div
          key={t.id}
          className={`anim-toast pointer-events-auto flex max-w-full items-center gap-2 bg-shell/95 py-2 pl-3 text-[0.8125rem] font-medium text-nav-primary shadow-xl backdrop-blur ${t.action ? "rounded-2xl pr-2" : "rounded-full pr-4"}`}
          data-testid={t.action ? "toast-undo" : undefined}
        >
          <span
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-black"
            style={{ background: t.tone === "ok" ? "var(--ic-evidence)" : "var(--accent)", color: "#fff" }}
            aria-hidden
          >
            {t.tone === "ok" ? "✓" : "i"}
          </span>
          {/* 누르면 바로 치운다 — 아래 버튼을 가리고 있을 때 */}
          <span className="min-w-0" onClick={() => drop(t.id)}>{t.message}</span>
          {t.action && (
            <button type="button" onClick={() => act(t)} className="tap shrink-0 rounded-xl bg-white/12 px-3 py-1.5 text-xs font-bold text-nav-active hover:bg-white/20">
              ↩ {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>,
    document.body,
  );
}
