"use client";

import { useState } from "react";
import { useApp } from "@/lib/store";
import { addDays, localDate, shortDate } from "@/lib/date";
import { saveFile } from "@/lib/file";
import { EV_KINDS, toIcs, type Ev, type EvKind } from "@/lib/schedule";
import { track } from "@/lib/events";
import { Overlay } from "@/components/Overlay";
import { toast } from "@/components/Toast";

/* ---------------------------------------------------------------------------
   폰 캘린더에 넣기 (v29) — 서버가 없어 앱이 알림을 보낼 수는 없다. 대신 폰의 캘린더가 알려 준다.
   같은 일정을 다시 넣으면 두 개가 되지 않고 새 날짜로 바뀐다(UID가 같다). 메모·금액·연락처는 담지 않는다.
--------------------------------------------------------------------------- */
const RANGES = [[14, "2주"], [30, "한 달"], [90, "석 달"]] as const;

export function CalendarExport({ events, onClose }: { events: Ev[]; onClose: () => void }) {
  const { me, role } = useApp();
  const today = localDate();
  const [days, setDays] = useState(30);
  const [kinds, setKinds] = useState<EvKind[]>(EV_KINDS);
  const [mine, setMine] = useState(false);
  const [alarm, setAlarm] = useState(true);
  const ahead = events.filter((e) => e.date >= today && e.date <= addDays(today, days));
  const list = ahead.filter((e) => kinds.includes(e.kind) && (!mine || !me || e.owner === me));
  const save = () => {
    saveFile(`shine-schedule-${today}.ics`, toIcs(list, new Date(), alarm), "text/calendar;charset=utf-8");
    track("ax_calendar_export", { count: list.length, days });
    toast(`일정 ${list.length}건 파일을 받았습니다 — 열면 캘린더가 추가할지 묻습니다`);
    onClose();
  };
  const chip = (on: boolean) => `tap rounded-full border px-3 py-1.5 text-xs font-semibold ${on ? "border-shell bg-shell text-white" : "border-line text-ink-2 hover:bg-soft"}`;
  return (
    <Overlay onClose={onClose} align="right" labelledBy="cal-title">
      <div className="anim-drawer-r flex h-dvh w-[min(94vw,440px)] flex-col overflow-y-auto bg-surface shadow-2xl" data-testid="calendar-export">
        <div className="sheet-head flex items-center justify-between gap-2 border-b border-line px-5 py-3">
          <h3 id="cal-title" className="font-black text-ink">폰 캘린더에 넣기</h3>
          <button type="button" onClick={onClose} className="tap h-10 w-10 rounded-lg text-muted hover:bg-soft" aria-label="닫기">✕</button>
        </div>
        <div className="flex-1 space-y-4 p-5">
          <p className="text-sm leading-relaxed text-ink-2">앱을 열지 않아도 폰이 알려 줍니다. 납기와 마감은 <b>전날 오전 9시</b>, 다시 볼 일은 <b>그날 오전 9시</b>입니다.</p>
          <div><p className="text-xs font-semibold text-ink-2">기간</p><div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="기간">{RANGES.map(([n, l]) => <button key={n} type="button" role="radio" aria-checked={days === n} onClick={() => setDays(n)} className={chip(days === n)}>앞으로 {l}</button>)}</div></div>
          <div><p className="text-xs font-semibold text-ink-2">담을 것</p><div className="mt-1.5 flex flex-wrap gap-1.5">{EV_KINDS.filter((k) => k !== "입금 예정" || role !== "staff").map((k) => { const n = ahead.filter((e) => e.kind === k).length; return <button key={k} type="button" aria-pressed={kinds.includes(k)} onClick={() => setKinds((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]))} className={chip(kinds.includes(k))}>{k} {n}</button>; })}</div></div>
          <div className="space-y-2 text-sm text-ink-2">
            <label className="tap flex min-h-9 items-center gap-2.5"><input type="checkbox" checked={alarm} onChange={(e) => setAlarm(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" /> 알림도 함께</label>
            {me && <label className="tap flex min-h-9 items-center gap-2.5"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" /> {me} 담당만</label>}
          </div>
          {list.length > 0 ? (
            <ul className="divide-y divide-line rounded-xl border border-line px-3.5 text-xs" aria-label="담길 일정">
              {list.slice(0, 6).map((e) => <li key={e.id} className="flex gap-3 py-2"><span className="w-10 shrink-0 tabular-nums text-muted">{shortDate(e.date)}</span><span className="min-w-0 truncate text-ink">{e.out}</span></li>)}
              {list.length > 6 && <li className="py-2 text-muted">외 {list.length - 6}건</li>}
            </ul>
          ) : <p className="rounded-xl bg-canvas p-4 text-center text-sm text-muted">이 조건에 맞는 일정이 없습니다.</p>}
          <button type="button" disabled={!list.length} onClick={save} className="tap btn btn-primary w-full disabled:opacity-60">일정 {list.length}건 담기</button>
          <p className="text-[0.6875rem] leading-relaxed text-muted">기관·사업 이름과 날짜만 담습니다. 메모·금액·연락처는 넣지 않습니다. 폰 캘린더가 구글이나 아이클라우드와 이어져 있으면 거기에도 저장됩니다. 납기를 바꾸면 다시 담아 주세요. 같은 일정은 두 개가 되지 않고 새 날짜로 바뀝니다. 끝난 일정은 캘린더에서 직접 지워야 합니다.</p>
        </div>
      </div>
    </Overlay>
  );
}
