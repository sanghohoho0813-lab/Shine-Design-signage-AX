"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Overlay } from "../Overlay";
import { FUTURE_MENUS, FuturePreviewSheet, FutureRow, type FutureMenu } from "./FuturePreview";
import { DevicePreviewButton } from "../DevicePreview";
import { PaletteButton } from "../CommandPalette";
import { useApp } from "@/lib/store";

const NAV = [
  { href: "/", label: "홈" },
  { href: "/about", label: "회사소개" },
  { href: "/services", label: "사업분야" },
  { href: "/portfolio", label: "포트폴리오" },
  { href: "/process", label: "프로젝트 프로세스" },
  { href: "/inquiry", label: "프로젝트 문의" },
  /* 상단 인라인 메뉴에는 넣지 않고 Drawer의 '문의' 그룹에서만 보여준다 */
  { href: "/inquiry/status", label: "내 문의 현황", drawerOnly: true },
] as { href: string; label: string; drawerOnly?: boolean }[];

/* Drawer에서는 목적별로 묶어 보여준다 */
const NAV_GROUPS = [
  { label: "회사", hint: "누구인가", hrefs: ["/", "/about", "/services"] },
  { label: "실적·과정", hint: "무엇을 해왔나", hrefs: ["/portfolio", "/process"] },
  { label: "문의", hint: "시작하기 · 확인하기", hrefs: ["/inquiry", "/inquiry/status"] },
];

export function Logo({ dark = false }: { dark?: boolean }) {
  return (
    <Link href="/" className="tap flex min-w-0 items-center gap-2.5" aria-label="샤인디자인 홈">
      <span className="logo-mark flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-shell text-lg font-black text-accent">
        S
      </span>
      <span className="leading-tight">
        <span className={`logo-text block whitespace-nowrap text-[0.9375rem] font-black tracking-wide ${dark ? "text-nav-active" : "text-ink"}`}>
          SHINE DESIGN
        </span>
        <span className={`logo-sub block text-[0.625rem] font-medium tracking-[0.2em] ${dark ? "text-nav-muted" : "text-muted"}`}>
          샤인디자인
        </span>
      </span>
    </Link>
  );
}

export default function CustomerHeader() {
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const [future, setFuture] = useState<FutureMenu | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const featuredFuture = FUTURE_MENUS[0];

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const close = () => setDrawer(false);

  return (
    <header
      className={`sticky top-0 z-50 border-b bg-surface/95 backdrop-blur transition-shadow ${
        scrolled ? "border-transparent shadow-[0_2px_16px_rgba(0,0,0,0.08)]" : "border-line"
      }`}
    >
      <div className="top-row mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 py-2 sm:px-6">
        <Logo />

        {/* Desktop nav */}
        <nav className="nav-inline hidden items-center gap-1 xl:flex" aria-label="주 메뉴">
          {NAV.filter((n) => !n.drawerOnly).map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`tap whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${
                pathname === n.href ? "bg-soft text-ink" : "text-ink-2 hover:bg-soft hover:text-ink"
              }`}
              aria-current={pathname === n.href ? "page" : undefined}
            >
              {n.label}
            </Link>
          ))}
          <button
            onClick={() => setFuture(featuredFuture)}
            className="tap flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-ink-2 hover:bg-soft hover:text-ink"
          >
            {featuredFuture.label}
            <sup className="rounded bg-accent/15 px-1 py-px text-[0.625rem] font-bold text-accent">{featuredFuture.tier}</sup>
          </button>
        </nav>

        <div className="flex shrink-0 items-center gap-1">
          <PaletteButton compact />
          <span className="nav-inline hidden md:block">
            <DevicePreviewButton />
          </span>
          <Link
            href="/inquiry"
            className="tap hover-lift hidden whitespace-nowrap rounded-lg bg-shell px-4 py-2 text-sm font-semibold text-white hover:bg-shell-2 sm:block"
          >
            문의하기
          </Link>
          <button
            onClick={() => setDrawer(true)}
            className="tap rounded-lg p-2 text-ink-2 hover:bg-soft"
            aria-label="더보기 메뉴 열기"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>
        </div>
      </div>

      {/* Drawer — full nav + future expansion group */}
      {drawer && (
        <Overlay onClose={close} align="left" label="전체 메뉴">
          <div className="anim-drawer-l flex h-dvh w-[min(88vw,var(--sidebar-w))] flex-col overflow-y-auto bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line p-4">
              <Logo />
              <button onClick={close} className="tap rounded-lg p-2 text-muted hover:bg-soft" aria-label="메뉴 닫기">
                ✕
              </button>
            </div>
            <nav className="flex-1 p-3" aria-label="전체 메뉴">
              {NAV_GROUPS.map((g) => (
                <div key={g.label}>
                  <p className="flex items-baseline gap-2 px-3 pb-1 pt-3 text-[0.6875rem] font-bold tracking-wide text-muted first:pt-1">
                    {g.label}
                    <span className="text-[0.625rem] font-normal">{g.hint}</span>
                  </p>
                  {g.hrefs.map((href) => {
                    const n = NAV.find((x) => x.href === href)!;
                    return (
                      <Link
                        key={n.href}
                        href={n.href}
                        onClick={close}
                        className={`tap block rounded-lg px-3 py-2.5 text-[0.9375rem] font-medium ${
                          pathname === n.href ? "bg-soft text-ink" : "text-ink-2 hover:bg-soft"
                        }`}
                      >
                        {n.label}
                      </Link>
                    );
                  })}
                </div>
              ))}
              <p className="flex items-baseline gap-2 px-3 pb-1 pt-4 text-[0.6875rem] font-bold tracking-wide text-muted">
                향후 확장
                <span className="text-[0.625rem] font-normal">아직 없는 서비스 · {FUTURE_MENUS.length}개</span>
              </p>
              <div className="space-y-0.5">
                {FUTURE_MENUS.map((m) => (
                  <FutureRow
                    key={m.id}
                    menu={m}
                    onOpen={(x) => {
                      close();
                      setFuture(x);
                    }}
                  />
                ))}
              </div>
              <div className="mt-4 border-t border-line pt-4">
                <div className="px-3">
                  <DevicePreviewButton />
                </div>
              </div>
            </nav>
            <div className="border-t border-line p-4">
              <Link
                href="/inquiry"
                onClick={close}
                className="tap block rounded-lg bg-shell px-4 py-3 text-center text-sm font-semibold text-white hover:bg-shell-2"
              >
                프로젝트 문의하기
              </Link>
            </div>
          </div>
        </Overlay>
      )}

      {future && <FuturePreviewSheet menu={future} onClose={() => setFuture(null)} />}
    </header>
  );
}
