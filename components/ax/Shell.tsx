"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Overlay } from "../Overlay";
import { DevicePreviewButton } from "../DevicePreview";
import { MenuIcon, Icons, menuToneColor } from "./icons";
import { AX_MENU_GROUPS, AX_MENU_FLAT, menuOf } from "./menu";
import { AX_FUTURE } from "./future";
import { FutureRow, FutureSheet, type FutureMenu } from "../FutureSheet";
import { useApp, useClock, ROLE_LABELS } from "@/lib/store";
import { useBids, useInquiries, useOrders } from "@/lib/hooks";
import { openProject } from "@/lib/todo";
import { SaveGuard } from "./SaveGuard";
import { sweepPhotos } from "@/lib/photoStore";
import { canOffline, isInstalled, prepareOffline, shouldPrepare, useOnline } from "@/lib/offline";
import { QuickAdd, openQuick } from "./QuickAdd";
import { dateLabel, gist, openDues } from "@/lib/note";
import { Tutorial } from "./Tutorial";
import { PaletteButton } from "../CommandPalette";
import { PageTransition } from "../PageTransition";

function NavList({ onNavigate, onFuture }: { onNavigate?: () => void; onFuture: (m: FutureMenu) => void }) {
  const here = menuOf(usePathname())?.href;
  const { role } = useApp();
  /* 향후 확장은 기본으로 접어 둔다 — 실제 메뉴가 스크롤 밖으로 밀리지 않게 */
  const [openFuture, setOpenFuture] = useState(false);
  const nextCount = AX_FUTURE.filter((m) => m.tier === "NEXT").length;
  /* 메뉴가 열세 개로 늘어 낮은 화면에서는 아래가 잘린다 — 지금 화면의 메뉴는 늘 보이게 옮겨 둔다 (v33) */
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = box.current, on = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !on) return;
    const n = nav.getBoundingClientRect(), r = on.getBoundingClientRect();
    if (r.bottom > n.bottom - 8) nav.scrollTop += r.bottom - n.bottom + 24;
    else if (r.top < n.top + 36) nav.scrollTop -= n.top + 48 - r.top; // 위에 붙은 목차 이름에 가리지 않게
  }, [here]);

  return (
    /* min-h-0 + overflow: 메뉴가 길어져도 하단의 시연 모드·고객 사이트 링크가 밀려나지 않는다 */
    <nav ref={box} className="ax-menu min-h-0 flex-1 overflow-y-auto px-3 py-2 scrollbar-thin" aria-label="AX 메뉴">
      {AX_MENU_GROUPS.map((group) => {
        const items = group.items.filter((m) => !m.ceoOnly || role !== "staff");
        if (items.length === 0) return null;
        return (
          <div key={group.label} className="mb-1 last:mb-0">
            {/* 그룹 머리 — 목차를 업무 흐름대로 나눈다 */}
            {/* 메뉴가 길어 스크롤될 때 지금 보는 목차가 위에 남는다 */}
            <p className="sticky top-0 z-10 flex items-baseline gap-2 bg-shell px-2.5 pb-1 pt-3 text-[0.6875rem] font-bold tracking-wide text-nav-label">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: group.items[0].color }} aria-hidden />
              {group.label}
              <span className="text-[0.625rem] font-normal text-nav-muted">{group.hint}</span>
            </p>
            <div className="space-y-0.5">
              {items.map((m) => {
                const active = here === m.href;
                return (
                  <Link
                    key={m.href}
                    href={m.href}
                    onClick={onNavigate}
                    data-tutorial={`menu-${m.href.replace(/\//g, "-")}`}
                    className={`tap flex items-center gap-3 rounded-xl px-2.5 py-1 text-[0.875rem] ${
                      active
                        ? "bg-white/12 font-semibold text-nav-active shadow-[inset_2px_0_0_0_var(--accent)]"
                        : "font-medium text-nav-inactive hover:bg-white/7 hover:text-nav-active"
                    }`}
                    aria-current={active ? "page" : undefined}
                  >
                    <MenuIcon name={m.icon} color={m.color} tone={m.tone} active={active} />
                    {m.label}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}

      {/* 향후 확장 — 지금 없는 모듈. 접힌 상태가 기본이다 */}
      <div className="mt-3 border-t border-white/10 pt-2">
        <button
          onClick={() => setOpenFuture((v) => !v)}
          aria-expanded={openFuture}
          className="tap flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[0.6875rem] font-bold tracking-wide text-nav-label hover:bg-white/7"
        >
          <svg
            viewBox="0 0 24 24"
            className={`h-3 w-3 shrink-0 transition-transform duration-200 ${openFuture ? "rotate-90" : ""}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="m9 6 6 6-6 6" />
          </svg>
          향후 확장
          <span className="text-[0.625rem] font-normal text-nav-muted">
            {openFuture ? "아직 없는 기능" : `${AX_FUTURE.length}개 · NEXT ${nextCount}`}
          </span>
        </button>
        {openFuture && (
          <div className="mt-0.5 space-y-0.5">
            {AX_FUTURE.map((m) => (
              <FutureRow
                key={m.id}
                menu={m}
                dark
                onOpen={(x) => {
                  onNavigate?.();
                  onFuture(x);
                }}
              />
            ))}
          </div>
        )}
      </div>
    </nav>
  );
}

function SidebarFooter({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="border-t border-white/10 p-3">
      <button
        onClick={() => {
          onNavigate?.();
          window.dispatchEvent(new Event("shine-presentation"));
        }}
        className="tap flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-[0.875rem] font-medium text-nav-inactive hover:bg-white/7 hover:text-nav-active"
      >
        <span
          className="flex h-8 w-8 items-center justify-center rounded-lg [&>svg]:h-[17px] [&>svg]:w-[17px]"
          style={{ color: "var(--accent)", background: "color-mix(in srgb, var(--accent) 14%, transparent)" }}
          aria-hidden
        >
          {Icons.play}
        </span>
        시연 모드
      </button>
      <Link
        href="/"
        onClick={onNavigate}
        data-tutorial="customer-view"
        className="tap flex items-center gap-3 rounded-xl px-2.5 py-2 text-[0.875rem] font-medium text-nav-inactive hover:bg-white/7 hover:text-nav-active"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-nav-primary [&>svg]:h-[17px] [&>svg]:w-[17px]" aria-hidden>
          {Icons.globe}
        </span>
        고객 사이트 보기
      </Link>
    </div>
  );
}

export default function AxShell({ children }: { children: React.ReactNode }) {
  const inquiries = useInquiries();
  const { role, hydrated, projects, deliveryStage, readAlerts: readKeys, markAlertsRead, dataMode, loadBroken, isEmbedded } = useApp();
  const bidsAll = useBids();
  const ordersAll = useOrders();
  const clock = useClock();
  const [drawer, setDrawer] = useState(false);
  const [notif, setNotif] = useState(false);
  const [future, setFuture] = useState<FutureMenu | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  const topbarRef = useRef<HTMLElement>(null);

  /* 지운 지 하루가 지난 사진 파일 치우기 — 화면이 다 뜬 뒤에. 저장값을 못 읽은 날에는 건드리지 않는다 */
  useEffect(() => {
    if (!hydrated || loadBroken || isEmbedded) return;
    const t = setTimeout(() => { try { void sweepPhotos(localStorage.getItem("shine-ax-state-v1")); } catch {} }, 8000);
    return () => clearTimeout(t);
  }, [hydrated, loadBroken, isEmbedded]);

  /* 신호가 없는 현장에서도 열리게 — 실데이터로 쓰거나 설치한 기기에서만, 화면이 다 뜬 뒤에 조용히 (v27) */
  const online = useOnline();
  useEffect(() => {
    if (!hydrated || isEmbedded || !canOffline() || !(dataMode === "real" || isInstalled())) return;
    // 신호가 없어 못 담았으면 신호가 돌아올 때(online), 앱을 다시 볼 때, 5분 뒤에 다시 해 본다
    let t: ReturnType<typeof setTimeout>;
    const later = (ms: number) => { clearTimeout(t); t = setTimeout(async () => { if (navigator.onLine && shouldPrepare() && !(await prepareOffline())) later(300000); }, ms); };
    const seen = () => { if (document.visibilityState === "visible" && shouldPrepare()) later(3000); };
    later(6000);
    document.addEventListener("visibilitychange", seen);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", seen); };
  }, [hydrated, isEmbedded, dataMode, online]);

  /* 상단바 실제 높이를 CSS 변수로 — 하위의 sticky 요소가 가려지지 않게 */
  useEffect(() => {
    const el = topbarRef.current;
    if (!el) return;
    const apply = () =>
      document.documentElement.style.setProperty("--ax-topbar-h", `${Math.round(el.getBoundingClientRect().height)}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* 알림 규칙 (v18 확장) — 리스크 · 지난 납기 · 검수 대기 · 입찰 마감 D-3 · 제작 납기 지남 · 신규 문의.
     전부 규칙이고 키가 고정이라 읽음 처리가 유지된다. */
  const alerts = useMemo(() => {
    const a: { key: string; title: string; desc: string; href: string; tone: string }[] = [];
    const d = new Date(); d.setHours(0, 0, 0, 0);
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const daysTo = (iso: string) => Math.round((new Date(iso + "T00:00:00").getTime() - d.getTime()) / 86400000);
    const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
    projects
      .filter((p) => p.risk === "높음" && p.stage !== "완료")
      .forEach((p) => a.push({ key: "r" + p.id, title: `${p.client} · 리스크 높음`, desc: p.riskNote || p.name, href: openProject(p.id), tone: "var(--ic-risk)" }));
    projects
      .filter((p) => p.stage !== "완료" && isDate(p.deadline) && p.deadline < today)
      .forEach((p) => a.push({ key: "late" + p.id, title: `${p.client} · 납기 지남`, desc: `${p.deadline} · 현재 ${p.stage} — 납기 조정 또는 완료 처리`, href: openProject(p.id), tone: "var(--ic-risk)" }));
    // 오늘 다시 보기로 한 일 (v29)
    projects.forEach((p) => openDues(p).filter((n) => n.due <= today).forEach((n) => a.push({ key: "do" + n.id, title: `${p.client} · 다시 볼 날`, desc: `${dateLabel(n.due)} — ${gist(n.text, 40)}`, href: openProject(p.id), tone: "var(--ic-ai)" })));
    const orders = ordersAll;
    orders
      .filter((o) => o.status === "검수대기")
      .forEach((o) => a.push({ key: "qc" + o.id, title: `${o.partner} · 검수 대기`, desc: `${o.item} · 납기 ${o.due}`, href: "/ax/production", tone: "var(--ic-sales)" }));
    orders
      .filter((o) => o.status !== "완료" && o.status !== "설치대기" && isDate(o.due) && o.due < today)
      .forEach((o) => a.push({ key: "od" + o.id, title: `${o.partner} · 제작 납기 지남`, desc: `${o.item} · ${o.due}`, href: "/ax/production", tone: "var(--ic-partner)" }));
    bidsAll
      .filter((b) => !b.record?.result && isDate(b.deadline) && daysTo(b.deadline) <= 3)
      .forEach((b) => {
        const n = daysTo(b.deadline);
        a.push({ key: "bid" + b.id, title: `${b.institution} · 입찰 마감 ${n < 0 ? "지남" : n === 0 ? "오늘" : `D-${n}`}`, desc: `${b.project} · 준비도 ${b.readiness}%`, href: "/ax/bids", tone: "var(--ic-crm)" });
      });
    inquiries
      .filter((q) => q.axStatus === "접수")
      .forEach((q) => a.push({ key: "q" + q.id, title: "신규 고객 문의", desc: `${q.clientType} · ${q.projectType}`, href: openProject("pi-" + q.id), tone: "var(--ic-overview)" }));
    return a;
  }, [projects, inquiries, bidsAll, ordersAll]);

  const unread = alerts.filter((a) => !readKeys.includes(a.key));

  // Customer role must not see the Business AX surface
  if (hydrated && role === "customer") {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-6 text-center">
        <span className="text-4xl" aria-hidden>🔒</span>
        <h1 className="mt-4 text-xl font-bold text-ink">Business AX는 관리자 전용 화면입니다</h1>
        <p className="mt-2 text-sm text-muted">현재 역할이 &lsquo;고객&rsquo;으로 설정되어 있습니다. 데모를 계속 보시려면 역할을 변경하세요.</p>
        <div className="mt-6 flex gap-3">
          <Link href="/" className="tap rounded-lg border border-line bg-surface px-5 py-2.5 text-sm font-medium text-ink-2 hover:bg-soft">
            고객 사이트로
          </Link>
          <RoleUnlockButton />
        </div>
      </div>
    );
  }

  const current = menuOf(pathname);

  return (
    <div className="flex min-h-dvh bg-canvas">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[var(--sidebar-w)] flex-col bg-shell lg:flex" data-tutorial="sidebar">
        <div className="flex items-center gap-2.5 border-b border-white/10 px-5 py-4">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-lg font-black text-on-accent">S</span>
          <div className="leading-tight">
            <p className="text-[0.9375rem] font-black tracking-wide text-nav-active">SHINE DESIGN</p>
            <p className="text-[0.625rem] font-medium tracking-[0.2em] text-nav-muted">사인디자인 AX</p>
          </div>
        </div>
        <NavList onFuture={setFuture} />
        <SidebarFooter />
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-1 flex-col lg:pl-[var(--sidebar-w)]">
        {/* Topbar */}
        <header ref={topbarRef} className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
          {/* 글자 확대 시 잘리지 않도록 가변 높이 + 줄바꿈 허용 */}
          <div className="top-row flex min-h-14 flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-1.5 sm:px-5">
            <div className="flex min-w-[6rem] flex-1 items-center gap-1 sm:min-w-[8rem] sm:gap-1.5">
              <button onClick={() => setDrawer(true)} className="tap rounded-lg p-2 text-ink-2 hover:bg-soft lg:hidden" aria-label="AX 메뉴 열기">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
              </button>
              <h1 className="truncate text-[0.9375rem] font-bold text-ink">{(current?.label ?? "Business AX").replace(/ 관리$/, "")}{/ 관리$/.test(current?.label ?? "") && <span className="hidden sm:inline"> 관리</span>}</h1>
              <span className="stage-badge ml-1 hidden whitespace-nowrap rounded bg-accent/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-accent sm:block" title="현재 단계 — 설정 > 데모에서 변경">{deliveryStage}{dataMode === "real" ? " · 실데이터" : ""}</span>
            </div>

            <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 sm:gap-2">
              <div className="top-clock whitespace-nowrap text-right leading-tight" data-tutorial="clock" aria-label="현재 날짜와 시각">
                <span className="clock-full hidden text-[0.8125rem] font-medium tabular-nums text-ink-2 md:block">{clock.full}</span>
                {/* 폰에서는 날짜·시각을 두 줄로 쌓아 상단바가 한 줄에 들어간다 (v20) */}
                <span className="clock-short block pr-1 text-[0.6875rem] font-medium leading-[1.25] text-muted md:hidden">
                  <span className="block">{clock.compact}</span>
                  <span className="block tabular-nums text-ink-2">{clock.time.slice(0, 5)}</span>
                </span>
              </div>
              <button
                onClick={() => setNotif(true)}
                className="tap relative rounded-lg p-2 text-ink-2 hover:bg-soft [&>svg]:h-[18px] [&>svg]:w-[18px]"
                aria-label={`알림 ${unread.length}건`}
              >
                {Icons.bell}
                {unread.length > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--ic-risk)] px-1 text-[0.625rem] font-bold text-white">
                    {unread.length}
                  </span>
                )}
              </button>
              <button type="button" onClick={() => openQuick()} className="tap hidden items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft lg:flex"><span aria-hidden>＋</span> 기록</button>
              <PaletteButton compact />
              <span className="top-preview hidden sm:block">
                <DevicePreviewButton />
              </span>
              <Link
                href="/ax/settings"
                className="tap flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-line p-1 hover:bg-soft sm:pr-3"
                aria-label={`역할 및 설정 — 지금 ${hydrated ? ROLE_LABELS[role] : "대표"}`}
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-shell text-[0.625rem] font-bold text-accent">
                  {hydrated ? ROLE_LABELS[role][0] : "대"}
                </span>
                <span className="hidden text-xs font-semibold text-ink-2 sm:inline">{hydrated ? ROLE_LABELS[role] : "대표"}</span>
              </Link>
            </div>
          </div>
        </header>

        {hydrated && !online && (
          <p role="status" className="no-print border-b border-line bg-soft px-4 py-2 text-center text-xs font-semibold text-ink-2" data-testid="offline-bar">신호가 없습니다 · 적은 내용은 이 기기에 그대로 저장됩니다</p>
        )}
        <SaveGuard />
        <main className="flex-1 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] lg:pb-8">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>

      {/* Mobile bottom nav */}
      <nav className="tabbar fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-shell pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="AX 하단 메뉴">
        <div className="grid grid-cols-5">
          {["/ax", "/ax/pipeline", "quick", "/ax/briefing"].map((href) => AX_MENU_FLAT.find((m) => m.href === href) ?? null).map((m) => m === null ? (
            /* 가운데 — 엄지가 가장 편한 자리에 가장 자주 할 일 (v29) */
            <button key="quick" type="button" onClick={() => openQuick()} className="tap flex flex-col items-center gap-0.5 whitespace-nowrap py-2 text-[0.625rem] font-semibold leading-tight text-nav-active" aria-label="빠른 기록 남기기">
              <span className="flex h-5 w-9 items-center justify-center rounded-full bg-accent text-on-accent" aria-hidden><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg></span>
              기록
            </button>
          ) : (
            <Link
              key={m.href}
              href={m.href}
              className={`tap flex flex-col items-center gap-0.5 whitespace-nowrap py-2 text-[0.625rem] leading-tight ${pathname === m.href ? "font-semibold text-nav-active" : "text-nav-muted"}`}
            >
              <span className="[&>svg]:h-5 [&>svg]:w-5" style={{ color: pathname === m.href ? menuToneColor(m.color, m.tone, true) : undefined }} aria-hidden>
                {Icons[m.icon]}
              </span>
              {m.label.split("·")[0].replace(" 관리", "")}
            </Link>
          ))}
          <button onClick={() => setDrawer(true)} className="tap flex flex-col items-center gap-0.5 whitespace-nowrap py-2 text-[0.625rem] leading-tight text-nav-muted" aria-label="전체 메뉴">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            메뉴
          </button>
        </div>
      </nav>

      {/* Mobile drawer */}
      {drawer && (
        <Overlay onClose={() => setDrawer(false)} align="left" label="AX 전체 메뉴">
          <div className="anim-drawer-l flex h-dvh w-[min(88vw,var(--sidebar-w))] flex-col overflow-y-auto bg-shell">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-lg font-black text-on-accent">S</span>
                <div className="leading-tight">
                  <p className="text-[0.9375rem] font-black tracking-wide text-nav-active">SHINE DESIGN</p>
                  <p className="text-[0.625rem] font-medium tracking-[0.2em] text-nav-muted">사인디자인 AX</p>
                </div>
              </div>
              <button onClick={() => setDrawer(false)} className="tap rounded-lg p-2 text-nav-inactive hover:bg-white/10" aria-label="메뉴 닫기">✕</button>
            </div>
            <NavList onNavigate={() => setDrawer(false)} onFuture={setFuture} />
            <div className="px-5 py-2"><DevicePreviewButton dark /></div>
            <SidebarFooter onNavigate={() => setDrawer(false)} />
          </div>
        </Overlay>
      )}

      {/* Notifications */}
      {notif && (
        <Overlay onClose={() => setNotif(false)} align="right" label="알림">
          <div className="anim-drawer-r flex h-dvh w-[320px] flex-col bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line p-4">
              <h2 className="font-bold text-ink">
                알림 {unread.length > 0 && <span className="ml-1 text-xs font-semibold text-[var(--ink-risk)]">{unread.length}건</span>}
              </h2>
              <div className="flex items-center gap-1">
                {unread.length > 0 && (
                  <button
                    onClick={() => markAlertsRead(alerts.map((a) => a.key))}
                    className="tap rounded-lg px-2.5 py-1.5 text-xs font-semibold text-muted hover:bg-soft hover:text-ink"
                  >
                    모두 읽음
                  </button>
                )}
                <button onClick={() => setNotif(false)} className="tap rounded-lg p-2 text-muted hover:bg-soft" aria-label="알림 닫기">✕</button>
              </div>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {alerts.length === 0 && (
                <div className="p-6 text-center">
                  <p className="text-sm font-semibold text-ink">확인할 알림이 없습니다</p>
                  <p className="mt-1.5 t-meta">리스크·지난 납기·검수 대기·입찰 마감·신규 문의가 생기면 여기에 표시됩니다.</p>
                </div>
              )}
              {alerts.map((a) => {
                const isRead = readKeys.includes(a.key);
                return (
                  <button
                    key={a.key}
                    onClick={() => {
                      markAlertsRead([a.key]);
                      setNotif(false);
                      router.push(a.href);
                    }}
                    className={`tap block w-full rounded-xl border p-3.5 text-left hover:bg-soft ${
                      isRead ? "border-line bg-surface opacity-60" : "border-line bg-canvas"
                    }`}
                  >
                    <p className="flex items-center gap-2 text-sm font-semibold text-ink">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${isRead ? "opacity-30" : ""}`} style={{ background: a.tone }} aria-hidden />
                      {a.title}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">{a.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </Overlay>
      )}

      {future && <FutureSheet menu={future} onClose={() => setFuture(null)} />}

      <QuickAdd />
      <Tutorial />
    </div>
  );
}

function RoleUnlockButton() {
  const { setRole } = useApp();
  return (
    <button onClick={() => setRole("ceo")} className="tap hover-lift rounded-lg bg-shell px-5 py-2.5 text-sm font-semibold text-white hover:bg-shell-2">
      대표 역할로 전환
    </button>
  );
}
