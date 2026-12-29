"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { COMPANY } from "@/lib/company";

/* ---------------------------------------------------------------------------
   폰 하단 연락 막대 (v31) — 실적을 보다가 '물어볼까' 싶은 순간은 화면 한가운데에서 온다.
   그때마다 맨 아래로 내려가거나 메뉴를 열어야 했다. 첫 화면에는 이미 같은 버튼이 있으니, 내려가기 시작하면 나타난다.
   문의 화면에서는 띄우지 않는다(v19 — 선택 버튼을 가렸다). 넓은 화면은 상단 메뉴에 문의가 늘 보인다.
--------------------------------------------------------------------------- */
export default function ContactBar() {
  const path = usePathname();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const f = () => setShow(window.scrollY > 500);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, [path]);
  if (!show || path?.startsWith("/inquiry")) return null;
  return (
    <div className="contact-bar anim-fade fixed inset-x-0 bottom-0 z-40 flex gap-2 border-t border-line bg-surface/95 px-3 pt-2 backdrop-blur sm:hidden" role="region" aria-label="바로 연락" data-testid="contact-bar">
      <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="맨 위로" className="tap flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line text-ink-2 hover:bg-soft">↑</button>
      <a href={`tel:${COMPANY.tel.replace(/-/g, "")}`} className="tap flex h-11 flex-1 items-center justify-center rounded-xl border border-line text-sm font-bold text-ink hover:bg-soft">전화하기</a>
      <Link href="/inquiry" className="tap flex h-11 flex-[1.4] items-center justify-center rounded-xl bg-shell text-sm font-bold text-white hover:bg-shell-2">프로젝트 문의</Link>
    </div>
  );
}
