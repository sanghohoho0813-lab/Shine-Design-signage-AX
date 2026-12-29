"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useApp, THEMES } from "@/lib/store";
import { portfolio } from "@/lib/data";
import { openProject } from "@/lib/todo";
import { matchText } from "@/lib/search";
import { findAx, type Hit } from "@/lib/find";
import { buildClients } from "@/lib/client";
import { localDate } from "@/lib/date";
import { useBids, useOrders } from "@/lib/hooks";
import { readRecent, recentProjects } from "@/lib/recent";
import { Overlay } from "./Overlay";
import { openQuick } from "./ax/QuickAdd";
import { AX_MENU_GROUPS } from "./ax/menu";
import { AX_FUTURE } from "./ax/future";
import { FUTURE_MENUS } from "./customer/FuturePreview";
import { FutureSheet, type FutureMenu } from "./FutureSheet";

/* ---------------------------------------------------------------------------
   ⌘K 전역 검색 — 어느 화면에서든 메뉴·프로젝트·포트폴리오·기능을 바로 찾는다.
   v29: AX 안에서는 업무 자료(견적·발주·거래처·입찰·메모·보관함)까지, 비어 있을 때는 최근 프로젝트부터.
   열기: Cmd/Ctrl + K, 또는 window.dispatchEvent(new Event("shine-palette"))
--------------------------------------------------------------------------- */

type Item = {
  id: string;
  group: string;
  title: string;
  sub?: string;
  keywords?: string;
  /** 바로 걸 전화번호 */
  tel?: string;
  more?: boolean;
  run: () => void;
};

const CUSTOMER_NAV = [
  ["/", "홈", "회사 첫 화면"],
  ["/about", "회사소개", "연혁 · 자격 · 사업장"],
  ["/services", "사업분야", "사인·환경디자인·웨이파인딩 5개 영역"],
  ["/portfolio", "포트폴리오", "실제 수행 프로젝트 21건"],
  ["/process", "프로젝트 프로세스", "문의부터 준공 증빙까지 9단계"],
  ["/inquiry", "프로젝트 문의", "5단계 문의 양식 · FAQ"],
  ["/inquiry/status", "내 문의 현황", "접수번호로 응대 상태 확인"],
] as const;


export function CommandPalette() {
  const [open, setOpen] = useState(false);
  /* 검색 결과에서 향후 확장을 고르면 팔레트가 닫힌 뒤 이 시트가 열린다 */
  const [future, setFuture] = useState<FutureMenu | null>(null);

  // 열기 단축키
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onEvt = () => setOpen(true);
    const onFuture = (e: Event) => setFuture((e as CustomEvent<FutureMenu>).detail);
    window.addEventListener("keydown", onKey);
    window.addEventListener("shine-palette", onEvt);
    window.addEventListener("shine-future", onFuture);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("shine-palette", onEvt);
      window.removeEventListener("shine-future", onFuture);
    };
  }, []);

  // 목록을 만드는 일은 열었을 때만 한다 — 프로젝트가 200건이면 화면을 바꿀 때마다 셀 일이 아니다
  if (open) return <Palette onClose={() => setOpen(false)} />;
  // 팔레트가 닫혀 있어도 향후 확장 시트는 떠 있어야 한다
  return future ? <FutureSheet menu={future} onClose={() => setFuture(null)} /> : null;
}

function Palette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const inAx = usePathname().startsWith("/ax");
  const { projects, archivedProjects, role, setTheme, theme, hydrated } = useApp();
  const orders = useOrders();
  const bids = useBids();
  const [recent] = useState(readRecent);
  const canSeeAx = !hydrated || role !== "customer";
  const staff = role === "staff";

  /* 찾는 말과 상관없이 늘 있는 것 — 메뉴 · 실행 · 포트폴리오 · 테마 */
  const fixed = useMemo<Item[]>(() => {
    const go = (href: string) => () => router.push(href);
    const site: Item[] = CUSTOMER_NAV.map(([href, label, desc]) => ({ id: "c" + href, group: "고객 사이트", title: label, sub: desc, run: go(href) }));
    // 사이드바와 같은 분류를 그대로 사용한다
    const menus: Item[] = !canSeeAx ? [] : AX_MENU_GROUPS.flatMap((g) => g.items.filter((m) => !m.ceoOnly || !staff).map((m) => ({ id: "a" + m.href, group: `AX · ${g.label}`, title: m.label, sub: m.desc, run: go(m.href) })));
    const works: Item[] = portfolio.map((w) => ({ id: "w" + w.id, group: "포트폴리오", title: w.title, sub: `${w.client} · ${w.year}`, keywords: w.category + w.scope.join(""), run: go(`/portfolio/${w.id}`) }));
    // 향후 확장 — 클릭하면 미리보기 시트가 열린다 (404로 보내지 않는다)
    const soon = (m: FutureMenu, id: string, group: string): Item => ({ id: id + m.id, group, title: m.label, sub: `${m.tier} · ${m.desc}`, keywords: "future 확장 " + m.features.join(""), run: () => window.dispatchEvent(new CustomEvent("shine-future", { detail: m })) });
    const futures: Item[] = [...FUTURE_MENUS.map((m) => soon(m, "f", "향후 확장 · 고객")), ...(canSeeAx ? AX_FUTURE.map((m) => soon(m, "af", "향후 확장 · AX")) : [])];
    const acts: Item[] = [
      { id: "act-demo", group: "실행", title: "시연 모드 시작", sub: "13단계 Guided Product Demo", keywords: "presentation demo 발표", run: () => window.dispatchEvent(new Event("shine-presentation")) },
      ...(canSeeAx ? [{ id: "act-tutorial", group: "실행", title: "튜토리얼 다시 보기", sub: "AX 5단계 가이드", keywords: "tutorial 가이드", run: () => { router.push("/ax"); setTimeout(() => window.dispatchEvent(new Event("shine-tutorial")), 350); } }] : []),
    ];
    const themes: Item[] = !canSeeAx ? [] : THEMES.map((t) => ({ id: "theme-" + t.id, group: "테마 변경", title: t.name, sub: theme === t.id ? "사용 중" : "적용하기", keywords: "theme 색상 " + t.id, run: () => setTheme(t.id) }));
    // AX 안에서는 업무가 먼저, 고객 사이트에서는 사이트가 먼저
    return inAx ? [...menus, ...acts, ...site, ...works, ...futures, ...themes] : [...site, ...menus, ...works, ...futures, ...acts, ...themes];
  }, [canSeeAx, staff, inAx, router, setTheme, theme]);

  /* AX에서 자주 하는 일 — 검색어가 없을 때 맨 위에 */
  const quick = useMemo<Item[]>(() => (!canSeeAx || !inAx ? [] : [
    { id: "do-note", group: "바로 하기", title: "빠른 기록", sub: "통화·현장 메모와 사진을 바로 남깁니다", keywords: "메모 사진 노트 기록", run: () => openQuick() },
    { id: "do-new", group: "바로 하기", title: "새 프로젝트 등록", sub: "발주처와 납기만 있으면 됩니다", keywords: "추가 만들기", run: () => router.push("/ax/pipeline?new=1") },
  ]), [canSeeAx, inAx, router]);

  const clients = useMemo(() => buildClients(projects, archivedProjects, localDate()), [projects, archivedProjects]);
  const filtered = useMemo<Item[]>(() => {
    const open = (h: Hit): Item => ({ id: h.id, group: h.group, title: h.title, sub: h.sub, tel: h.tel, more: h.more, run: () => router.push(h.href) });
    const match = (it: Item) => matchText(`${it.title} ${it.sub ?? ""} ${it.keywords ?? ""}`, q);
    if (!q.trim()) {
      const last: Item[] = canSeeAx && inAx ? recentProjects(projects, recent, 5).map((p) => ({ id: "r" + p.id, group: "최근 프로젝트", title: `${p.client} · ${p.name}`, sub: `${p.stage} · 납기 ${p.deadline}`, tel: p.contact?.phone?.replace(/[^\d+]/g, ""), run: () => router.push(openProject(p.id)) })) : [];
      return [...last, ...quick, ...fixed].slice(0, 40);
    }
    const work = canSeeAx ? findAx({ projects, archived: archivedProjects, clients, orders, bids, staff }, q).map(open) : [];
    const menu = [...quick, ...fixed].filter(match);
    // 메뉴 이름을 그대로 치기 시작했으면 메뉴부터('설정', '주간'). 그 밖에는 업무 자료가 먼저
    const named = menu.filter((it) => /^(AX|고객 사이트|바로)/.test(it.group) && q.trim().length > 1 && it.title.replace(/\s/g, "").startsWith(q.replace(/\s/g, "")));
    const rest = menu.filter((it) => !named.includes(it));
    const site = (it: Item) => it.group === "고객 사이트" || it.group === "포트폴리오";
    // 고객 사이트에서는 사이트의 화면과 포트폴리오가 먼저, 그중 이름을 그대로 친 것이 맨 위
    return (inAx ? [...named, ...work, ...rest] : [...named.filter(site), ...rest.filter(site), ...named.filter((it) => !site(it)), ...work, ...rest.filter((it) => !site(it))]).slice(0, 60);
  }, [q, projects, archivedProjects, clients, orders, bids, staff, canSeeAx, inAx, quick, fixed, recent, router]);

  useEffect(() => { setActive(0); listRef.current?.scrollTo(0, 0); }, [q]);

  const choose = (i: number) => {
    const it = filtered[i];
    if (!it) return;
    onClose();
    setTimeout(it.run, 10);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing && e.key !== "Escape") return; // 한글을 조합하는 중의 Enter는 글자를 마치는 것이다
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, filtered.length - 1));
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    }
    if (e.key === "Enter") {
      e.preventDefault();
      choose(active);
    }
  };

  // 선택 항목이 보이도록 스크롤
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const call = filtered[active]?.tel ? filtered[active] : null;
  const groups: { name: string; items: { it: Item; i: number }[] }[] = [];
  filtered.forEach((it, i) => { const g = groups[groups.length - 1]; if (g?.name === it.group) g.items.push({ it, i }); else groups.push({ name: it.group, items: [{ it, i }] }); });

  return (
    <Overlay onClose={onClose} align="top" label="전역 검색">
      {/* 폰: 화면을 다 쓴다. 결과가 키보드에 가려도 끝까지 밀어 올릴 수 있게 아래를 비워 둔다 */}
      <div className="anim-sheet flex h-dvh w-screen flex-col overflow-hidden bg-surface shadow-2xl sm:h-auto sm:w-[min(94vw,36rem)] sm:rounded-2xl">
        <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 pt-[env(safe-area-inset-top,0px)]">
          <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" strokeLinecap="round" />
          </svg>
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={inAx ? "발주처, 전화번호, 견적번호, 메모…" : "메뉴, 프로젝트, 포트폴리오 검색…"}
            aria-label="검색어"
            role="combobox"
            aria-expanded
            aria-controls="palette-list"
            aria-activedescendant={filtered.length ? `pal-${active}` : undefined}
            autoComplete="off"
            enterKeyHint="go"
            style={{ outline: "none", boxShadow: "none" }} // 창이 열리면 늘 이 칸에 있다 — 테두리가 위로 잘려 보이기만 한다
            className="min-w-0 flex-1 bg-transparent py-4 text-base text-ink outline-none placeholder:text-muted sm:text-[0.9375rem]"
          />
          {q && <button type="button" onClick={() => setQ("")} className="tap shrink-0 rounded-lg px-2 py-2 text-xs font-semibold text-muted hover:bg-soft sm:hidden">지우기</button>}
          <button type="button" onClick={onClose} className="tap shrink-0 rounded-lg px-2 py-2 text-sm font-semibold text-ink-2 hover:bg-soft sm:border sm:border-line sm:px-1.5 sm:py-0.5 sm:text-[0.6875rem] sm:text-muted" aria-label="검색 닫기"><span className="sm:hidden">닫기</span><span className="hidden sm:inline">ESC</span></button>
        </div>

        {/* 첫 결과에 전화번호가 있으면 바로 건다. 키보드가 아래를 가리니 검색칸 바로 밑에 둔다 */}
        {q.trim() && call && (
          <a href={`tel:${call.tel}`} className="tap flex min-h-11 shrink-0 items-center justify-between gap-3 border-b border-line bg-canvas px-4 py-2 text-sm font-semibold text-ink sm:hidden" data-testid="palette-call"><span className="min-w-0 truncate">☎ {call.title.split(" · ")[0]}에 전화</span><span className="shrink-0 tabular-nums text-ink-2">{call.tel}</span></a>
        )}
        <div ref={listRef} id="palette-list" role="listbox" aria-label="검색 결과" className="min-h-0 flex-1 overflow-y-auto p-2 pb-[45dvh] scrollbar-thin sm:max-h-[56vh] sm:pb-2">
          {filtered.length === 0 && (
            <p className="px-3 py-10 text-center t-body" role="option" aria-selected={false} aria-disabled>
              &lsquo;{q}&rsquo;에 대한 결과가 없습니다.
              <br />
              <span className="t-meta">발주처·사업명·담당·전화번호·견적번호로 찾아보세요.</span>
            </p>
          )}
          {groups.map((g, n) => (
            <div key={g.name + n} role="group" aria-label={g.name}>
              <p className="px-3 pb-1 pt-3 text-[0.6875rem] font-bold tracking-wide text-muted" aria-hidden>{g.name}</p>
              {g.items.map(({ it, i }) => (
                <div key={it.id} className={`flex items-stretch rounded-lg ${i === active ? "bg-soft" : ""}`} onMouseEnter={() => setActive(i)}>
                  <button
                    id={`pal-${i}`}
                    role="option"
                    aria-selected={i === active}
                    data-idx={i}
                    tabIndex={-1}
                    onClick={() => choose(i)}
                    className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 px-3 py-2 text-left"
                  >
                    <span className="min-w-0">
                      <span className={`block truncate text-sm font-semibold ${it.more ? "text-ink-2 underline underline-offset-2" : "text-ink"}`}><Mark text={it.title} q={q} /></span>
                      {it.sub && <span className="block truncate t-meta"><Mark text={it.sub} q={q} /></span>}
                    </span>
                    {i === active && <span className="hidden shrink-0 text-[0.6875rem] font-bold text-accent sm:block">Enter ↵</span>}
                  </button>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="hidden shrink-0 items-center justify-between border-t border-line px-4 py-2.5 t-meta sm:flex">
          {call ? <a href={`tel:${call.tel}`} className="font-semibold text-ink underline underline-offset-2">☎ {call.tel}</a> : <span>↑↓ 이동 · Enter 열기</span>}
          <span>⌘K / Ctrl+K 로 언제든 열기</span>
        </div>
      </div>
    </Overlay>
  );
}

/** 찾은 글자를 굵게 — 띄어쓰기까지 같은 곳만. 못 찾으면 그대로 둔다 */
function Mark({ text, q }: { text: string; q: string }) {
  const w = q.trim().split(/\s+/)[0]?.toLowerCase();
  const i = w ? text.toLowerCase().indexOf(w) : -1;
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark className="bg-accent/20 text-inherit">{text.slice(i, i + w.length)}</mark>{text.slice(i + w.length)}</>;
}

/** 헤더에 놓는 검색 트리거 버튼 */
export function PaletteButton({ dark = false, compact = false }: { dark?: boolean; compact?: boolean }) {
  return (
    <button
      onClick={() => window.dispatchEvent(new Event("shine-palette"))}
      aria-label="검색 열기 (Ctrl+K)"
      className={`tap flex items-center gap-2 rounded-lg ${compact ? "p-2" : "px-3 py-2"} ${
        dark ? "text-nav-inactive hover:bg-white/10 hover:text-nav-active" : "text-muted hover:bg-soft hover:text-ink"
      }`}
    >
      <svg viewBox="0 0 24 24" className="h-[1.05rem] w-[1.05rem] shrink-0" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" strokeLinecap="round" />
      </svg>
      {!compact && (
        <>
          <span className="hidden text-sm md:block">검색</span>
          <kbd className={`hidden rounded border px-1.5 py-0.5 text-[0.625rem] lg:block ${dark ? "border-white/25" : "border-line"}`}>
            ⌘K
          </kbd>
        </>
      )}
    </button>
  );
}
