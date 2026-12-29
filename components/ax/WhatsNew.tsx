"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { openQuick } from "./QuickAdd";

/* 새로 생긴 것 (v28) — 기능이 늘어도 아무도 모르면 없는 것과 같다. 대시보드 아래쪽에 한 번만 보여주고,
   닫으면 이 기기에서 다시 나오지 않는다. 기존에 쓰던 사람에게만(처음 온 사람은 튜토리얼이 안내한다). */
const KEY = "shine-ui-news", VERSION = "30";
const NEWS: { href: string; title: string; desc: string; owner?: boolean; quick?: boolean }[] = [
  { href: "/ax", quick: true, title: "빠른 기록", desc: "아래 가운데 '기록'. 프로젝트를 고르고 한 줄이면 됩니다. '다시 볼 날'을 붙이면 그날 알려 줍니다" },
  { href: "/ax/money", title: "받을 돈", desc: "계약금·잔금을 나눠 적고, 지난 입금과 이번 달 예정을 봅니다", owner: true },
  { href: "/ax/quotes", title: "견적서 쓰기", desc: "지난 단가를 불러와 A4·PDF로. 보내면 단계와 금액이 함께 바뀝니다", owner: true },
  { href: "/ax/schedule", title: "폰 캘린더에 넣기", desc: "납기와 마감을 폰 캘린더에 담으면 앱을 안 열어도 알려 줍니다" },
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
          <li key={n.title}><Link href={n.href} onClick={(e) => { if (n.quick) { e.preventDefault(); openQuick(); } }} className="tap block h-full rounded-xl border border-line px-3.5 py-2.5 hover:bg-soft"><span className="block text-sm font-bold text-ink">{n.title} →</span><span className="mt-0.5 block text-xs leading-relaxed text-muted">{n.desc}</span></Link></li>
        ))}
      </ul>
    </section>
  );
}
