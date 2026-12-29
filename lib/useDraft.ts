"use client";

/* ---------------------------------------------------------------------------
   적는 중인 글 (v28) — 발주서·보고서처럼 칸 몇 개를 적으면 저절로 저장되는 화면이 함께 쓴다.
   · 0.5초 멈추면 저장하고, 화면을 떠나거나 앱을 바꾸면 그 자리에서 저장한다(폰은 다시 안 돌아올 수 있다)
   · 바꾼 칸만 저장한다 — 다른 탭에서 적은 칸을 옛 값으로 덮지 않게
   · 다른 탭이 바꾼 칸은 따라가고, 내가 지금 고치는 칸은 그대로 둔다
--------------------------------------------------------------------------- */
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

export function useDraft<T extends Record<string, string>>(value: T, save: (patch: Partial<T>) => void, wait = 500) {
  const [f, setF] = useState(value);
  const [pending, setPending] = useState(false);
  const dirty = useRef<Partial<T>>({}), fn = useRef(save);
  fn.current = save;
  const flush = useRef(() => {
    const patch = dirty.current;
    if (!Object.keys(patch).length) return;
    dirty.current = {}; setPending(false); fn.current(patch);
  }).current;
  const edit = (patch: Partial<T>) => { dirty.current = { ...dirty.current, ...patch }; setPending(true); setF((x) => ({ ...x, ...patch })); };
  useEffect(() => { if (!pending) return; const t = setTimeout(flush, wait); return () => clearTimeout(t); }, [f, pending, flush, wait]);
  useEffect(() => {
    const now = () => flushSync(flush);
    const hidden = () => { if (document.visibilityState === "hidden") now(); };
    window.addEventListener("pagehide", now); document.addEventListener("visibilitychange", hidden);
    return () => { window.removeEventListener("pagehide", now); document.removeEventListener("visibilitychange", hidden); flush(); };
  }, [flush]);
  // 글이 그대로면 객체가 새로 만들어졌어도 아무것도 하지 않는다(다른 탭의 저장은 늘 새 객체로 온다)
  const sig = JSON.stringify(value), latest = useRef(value);
  latest.current = value;
  useEffect(() => { setF((x) => ({ ...latest.current, ...Object.fromEntries(Object.keys(dirty.current).map((k) => [k, x[k]])) })); }, [sig]);
  return { f, edit, flush, pending };
}
