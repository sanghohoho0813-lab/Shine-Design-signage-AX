"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

/* 새로 생긴 것 (v28) — 기능이 늘어도 아무도 모르면 없는 것과 같다. 대시보드 아래쪽에 한 번만 보여주고,
   닫으면 이 기기에서 다시 나오지 않는다. 기존에 쓰던 사람에게만(처음 온 사람은 튜토리얼이 안내한다). */
const KEY = "shine-ui-news", VERSION = "28";
const NEWS: { href: string; title: string; desc: string; owner?: boolean }[] = [
  { href: "/ax/quotes", title: "견적서 쓰기", desc: "지난 단가를 불러와 A4·PDF로. 보내면 단계와 금액이 함께 바뀝니다", owner: true },
  { href: "/ax/pipeline", title: "현장 사진", desc: "프로젝트에서 바로 찍어 올리고, 준공 사진대지로 인쇄합니다" },
  { href: "/ax/production", title: "발주서", desc: "견적 품목을 단가 없이 가져와 카톡으로 보냅니다" },
  { href: "/ax/clients", title: "거래처", desc: "발주처별로 모아 보고, 다시 연락할 때를 알려줍니다" },
];

export function WhatsNew({ staff, returning }: { staff: boolean; returning: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => { try { setShow(returning && localStorage.getItem(KEY) !== VERSION); } catch {} }, [returning]);
  if (!show) return null;
  const close = () => { setShow(false); try { localStorage.setItem(KEY, VERSION); } catch {} };
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm sm:p-5" aria-labelledby="news-title" data-testid="whats-new">
      <div className="flex items-center justify-between gap-2">
        <h2 id="news-title" className="font-bold text-ink">새로 생긴 것</h2>
        <button type="button" onClick={close} className="tap rounded-lg px-2.5 py-1 text-xs font-semibold text-muted hover:bg-soft">확인했어요</button>
      </div>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {NEWS.filter((n) => !(staff && n.owner)).map((n) => (
          <li key={n.title}><Link href={n.href} className="tap block h-full rounded-xl border border-line px-3.5 py-2.5 hover:bg-soft"><span className="block text-sm font-bold text-ink">{n.title} →</span><span className="mt-0.5 block text-xs leading-relaxed text-muted">{n.desc}</span></Link></li>
        ))}
      </ul>
    </section>
  );
}
