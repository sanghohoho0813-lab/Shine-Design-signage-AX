"use client";

import { useState } from "react";
import type { Bill, Project } from "@/lib/data";
import { useApp } from "@/lib/store";
import { parseAmount } from "@/lib/amount";
import { COMPANY } from "@/lib/company";
import { isDate, localDate, shortDate } from "@/lib/date";
import { copyText } from "@/lib/file";
import { dateLabel } from "@/lib/note";
import { lastSent } from "@/lib/quote";
import { PLANS, billConflict, billMessage, billState, contractTotal, planFromTerms, planLabel, receivedOf, splitAmount, type BillState, type Part } from "@/lib/bill";
import { toast, toastUndo } from "@/components/Toast";

/* ---------------------------------------------------------------------------
   받을 돈 (v30) — 프로젝트 하나의 계약금·중도금·잔금. 나누기 → 세금계산서 → 입금, 세 번의 누름.
   입금은 날짜와 금액을 한 번 더 보여 주고 적는다. 돈은 한 번에 눌러 끝낼 일이 아니다.
--------------------------------------------------------------------------- */
export const won = (n: number) => n.toLocaleString("ko-KR") + "원";
const TONE: Record<BillState, string> = { 입금: "var(--ic-evidence)", 지남: "var(--ic-risk)", "입금 대기": "var(--ic-overview)", "발행 전": "var(--ic-system)" };
const INK: Record<BillState, string> = { 입금: "var(--ink-evidence)", 지남: "var(--ink-risk)", "입금 대기": "var(--ink-overview)", "발행 전": "var(--ink-system)" };
export const StateChip = ({ s }: { s: BillState }) => <span className="whitespace-nowrap rounded-md px-1.5 py-0.5 text-[0.625rem] font-bold" style={{ color: INK[s], background: `color-mix(in srgb, ${TONE[s]} 12%, transparent)` }}>{s}</span>;

export function BillPanel({ project: p, focus }: { project: Project; focus?: string }) {
  const { addBills, saveBill, removeBill, restoreProject } = useApp();
  const today = localDate();
  const bills = [...(p.bills ?? [])].sort((a, b) => (a.due ?? a.paid ?? "9999").localeCompare(b.due ?? b.paid ?? "9999"));
  const total = contractTotal(p);
  const sum = bills.reduce((n, b) => n + b.amount, 0), got = bills.reduce((n, b) => n + receivedOf(b), 0);
  const [adding, setAdding] = useState(false);
  const terms = lastSent(p)?.payment ?? "";
  const fromTerms = planFromTerms(terms);
  const plans: { parts: Part[]; hint?: string }[] = [...(fromTerms ? [{ parts: fromTerms, hint: "견적서 결제 조건" }] : []), ...PLANS.filter((x) => !fromTerms || planLabel(x) !== planLabel(fromTerms)).map((parts) => ({ parts }))];
  const plan = (parts: Part[]) => {
    const prev = addBills(p.id, splitAmount(total!.amount, parts));
    if (prev) toastUndo(`${p.client} — 받을 돈을 ${parts.length}줄로 나눴습니다`, () => restoreProject(prev));
  };
  const clash = billConflict(p);
  const drop = (ids: string[], msg: string) => { const prev = removeBill(p.id, ...ids); if (prev) toastUndo(msg, () => restoreProject(prev)); };
  return (
    <div className="space-y-3" data-testid="bill-panel">
      {clash && (
        <section className="rounded-xl border border-[var(--ic-risk)]/40 bg-[var(--ic-risk)]/6 p-3.5" aria-label="겹친 기록" data-testid="bill-clash">
          <p className="text-sm font-bold text-ink">{clash.kind === "plan" ? "두 기기에서 따로 나눈 것이 함께 있습니다" : `'${clash.name}'의 나머지가 겹칩니다`}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-2">{clash.kind === "plan" ? "합이 계약금액보다 큽니다. 남길 쪽을 고르세요. 입금 기록은 저절로 지우지 않습니다." : "같은 입금을 두 번 적었거나, 되돌린 입금의 나머지가 남았습니다. 맞지 않는 줄을 지우세요."}</p>
          <ul className="mt-2.5 space-y-2">
            {clash.kind === "plan"
              ? clash.sets.map((set, i) => (
                  <li key={set[0].plan} className="rounded-lg border border-line bg-surface p-3">
                    <ul className="space-y-0.5 text-xs">{set.map((b) => <li key={b.id} className="flex justify-between gap-3"><span className="min-w-0 truncate text-ink-2">{b.name}{b.paid ? <b className="text-[var(--ink-evidence)]"> · {shortDate(b.paid)} 입금</b> : b.issued ? " · 계산서 냄" : ""}</span><span className="shrink-0 tabular-nums text-ink">{won(b.amount)}</span></li>)}</ul>
                    <button type="button" onClick={() => drop(clash.sets.filter((_, k) => k !== i).flat().map((b) => b.id), "한 벌만 남겼습니다")} className="tap btn btn-ghost btn-sm mt-2 w-full">이 쪽만 남기기</button>
                  </li>
                ))
              : clash.rows.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface py-1.5 pl-3 pr-1.5 text-xs"><span className="min-w-0 truncate text-ink-2">{b.name} <b className="tabular-nums text-ink">{won(b.amount)}</b></span><button type="button" onClick={() => drop([b.id], "겹친 줄을 지웠습니다")} className="tap btn btn-ghost btn-sm shrink-0">지우기</button></li>
                ))}
          </ul>
        </section>
      )}
      {bills.length > 0 && (
        <div className="rounded-xl bg-canvas p-3.5">
          <p className="flex items-baseline justify-between gap-3 text-sm"><span className="text-ink-2">들어온 돈</span><b className="tabular-nums text-ink">{won(got)}</b></p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-soft" role="img" aria-label={`받을 돈 ${won(sum)} 중 ${won(got)} 입금`}><div className="h-full rounded-full bg-[var(--ic-evidence)]" style={{ width: `${sum ? Math.min(100, (got / sum) * 100) : 0}%` }} /></div>
          <p className="mt-1.5 flex justify-between gap-3 text-xs tabular-nums text-muted"><span>남은 돈 {won(bills.filter((b) => !b.paid).reduce((n, b) => n + b.amount, 0))}</span><span>전체 {won(sum)}</span></p>
          {total && total.amount !== sum && !clash && <p className="mt-1.5 text-[0.6875rem] leading-relaxed text-[var(--ink-sales)]" data-testid="bill-gap">{total.from} 합계(부가세 포함) {won(total.amount)}보다 {won(Math.abs(total.amount - sum))} {sum > total.amount ? "많습니다" : "적습니다"}. 변경 계약이면 그대로 두세요.</p>}
        </div>
      )}
      {bills.length > 0 ? (
        <ul className="space-y-2" aria-label="받을 돈 목록">{bills.map((b) => <Row key={b.id} p={p} b={b} today={today} open={focus === b.id} />)}</ul>
      ) : total ? (
        <div data-testid="bill-plans">
          <p className="text-sm text-ink-2">받을 총액 <b className="tabular-nums text-ink">{won(total.amount)}</b> <span className="text-xs text-muted">({total.from}{total.from === "견적금액" ? " + 부가세" : " 합계"})</span></p>
          <p className="mt-3 text-xs font-semibold text-ink-2">어떻게 받기로 했나요?</p>
          <ul className="mt-1.5 space-y-1.5">
            {plans.map(({ parts, hint }) => (
              <li key={planLabel(parts) + (hint ?? "")}>
                <button type="button" onClick={() => plan(parts)} className={`tap w-full rounded-xl border px-3.5 py-2.5 text-left hover:bg-soft ${hint ? "border-accent bg-accent/8" : "border-line"}`}>
                  <span className="flex flex-wrap items-center gap-x-2 text-sm font-bold text-ink">{planLabel(parts)}{hint && <span className="text-[0.6875rem] font-semibold text-ink-2">{hint}</span>}</span>
                  <span className="mt-0.5 block text-xs tabular-nums text-muted">{splitAmount(total.amount, parts).map((x) => won(x.amount)).join(" · ")}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="rounded-xl bg-canvas p-4 text-sm text-muted">견적금액이 없어 나눌 수 없습니다. 견적서를 보내거나 견적금액을 넣으면 저절로 나눠 드립니다. 금액을 직접 적어도 됩니다.</p>
      )}
      {adding ? (
        <BillForm onCancel={() => setAdding(false)} onSave={(x) => { saveBill(p.id, { ...x, id: "b-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }); setAdding(false); toast("받을 돈을 적었습니다"); }} />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className="tap btn btn-ghost btn-sm w-full">＋ {bills.length ? "한 줄 더 (추가 공사·변경 계약)" : "직접 적기"}</button>
      )}
      {bills.some((b) => !b.due && !b.paid) && <p className="text-[0.6875rem] leading-relaxed text-muted">받기로 한 날을 정해 두면, 지났을 때 &lsquo;오늘 할 일&rsquo;에 올라옵니다.</p>}
    </div>
  );
}

function Row({ p, b, today, open: first }: { p: Project; b: Bill; today: string; open?: boolean }) {
  const { saveBill, removeBill, receiveBill, restoreProject } = useApp();
  const [mode, setMode] = useState<null | "pay" | "edit">(first && !b.paid ? "pay" : null);
  const [on, setOn] = useState(today);
  const [amount, setAmount] = useState(String(b.amount));
  const s = billState(b, today);
  const n = parseAmount(amount), okAmount = Number.isFinite(n) && n > 0;
  const undo = (msg: string, prev: Project | null) => { if (prev) toastUndo(msg, () => restoreProject(prev)); };
  const bare = () => { const { at: _a, by: _b, ...rest } = b; void _a; void _b; return rest; };
  const pay = () => {
    if (!okAmount || !isDate(on)) { toast("금액과 날짜를 확인해 주세요", "info"); return; }
    const left = b.amount - n;
    undo(`${b.name} ${won(n)} 입금을 적었습니다${left > 0 ? ` · 나머지 ${won(left)}은 그대로 남습니다` : ""}`, receiveBill(p.id, b.id, on, n));
    setMode(null);
  };
  const ask = async () => { const ok = await copyText(billMessage({ p, b, state: s, late: 0 }, COMPANY)); toast(ok ? "입금 확인 문구를 복사했습니다 — 보내기 전에 한 번 읽어 보세요" : "복사할 수 없습니다", ok ? "ok" : "info"); };
  if (mode === "edit") return (
    <li><BillForm b={b} onCancel={() => setMode(null)} onSave={(x) => { undo("고쳤습니다", saveBill(p.id, { ...x, id: b.id })); setMode(null); }} onRemove={() => undo(`${b.name} 줄을 지웠습니다`, removeBill(p.id, b.id))} /></li>
  );
  return (
    <li className="rounded-xl border border-line p-3.5" data-bill={b.id}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-ink">{b.name} <StateChip s={s} /></p>
          <p className="mt-0.5 text-xs text-muted">
            {b.paid ? `${dateLabel(b.paid)} 입금${b.received !== undefined ? ` · 실제 ${won(b.received)}` : ""}` : b.due ? `${dateLabel(b.due)}까지` : "받을 날 미정"}{b.issued ? ` · 계산서 ${shortDate(b.issued)}` : " · 계산서 전"}
          </p>
        </div>
        <b className="shrink-0 text-sm tabular-nums text-ink">{won(b.amount)}</b>
      </div>
      {mode === "pay" ? (
        <form className="mt-3 space-y-2 rounded-lg bg-canvas p-3" aria-label={`${b.name} 입금 적기`} onSubmit={(e) => { e.preventDefault(); pay(); }}>
          <div className="grid grid-cols-[1.15fr_1fr] gap-2">
            <label className="text-xs font-semibold text-ink-2">들어온 날<input type="date" max={today} value={on} onChange={(e) => setOn(e.target.value)} className="input mt-1 !px-2.5 font-normal" aria-label="들어온 날" /></label>
            <label className="text-xs font-semibold text-ink-2">들어온 돈<input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" className="input mt-1 font-normal tabular-nums" aria-label="들어온 돈" aria-invalid={!okAmount} /></label>
          </div>
          <p className="text-xs tabular-nums text-muted" role="status">{!okAmount ? "금액을 읽을 수 없습니다" : n < b.amount ? `${won(n)} 입금 · 나머지 ${won(b.amount - n)}은 새 줄로 남습니다` : n > b.amount ? `적어 둔 금액보다 ${won(n - b.amount)} 많습니다` : won(n)}</p>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setMode(null)} className="tap btn btn-ghost btn-sm">취소</button><button type="submit" className="tap btn btn-primary btn-sm">입금 적기</button></div>
        </form>
      ) : (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {!b.paid && <button type="button" onClick={() => { setAmount(String(b.amount)); setOn(today); setMode("pay"); }} className="tap btn btn-primary btn-sm">입금됨</button>}
          {!b.issued && <button type="button" onClick={() => undo(`${b.name} 세금계산서를 오늘 낸 것으로 적었습니다`, saveBill(p.id, { ...bare(), issued: today }))} className="tap btn btn-ghost btn-sm">계산서 냄</button>}
          {!b.paid && (s === "지남" || b.issued) && <button type="button" onClick={ask} className="tap btn btn-ghost btn-sm">문구 복사</button>}
          <button type="button" onClick={() => setMode("edit")} className="tap btn btn-ghost btn-sm" aria-label={`${b.name} 고치기`}>고치기</button>
        </div>
      )}
    </li>
  );
}

function BillForm({ b, onSave, onCancel, onRemove }: { b?: Bill; onSave: (x: Omit<Bill, "id" | "at" | "by">) => void; onCancel: () => void; onRemove?: () => void }) {
  const [f, setF] = useState({ name: b?.name ?? "", amount: b ? String(b.amount) : "", due: b?.due ?? "", issued: b?.issued ?? "", paid: b?.paid ?? "" });
  const n = parseAmount(f.amount), bad = !Number.isFinite(n) || n <= 0;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="space-y-2.5 rounded-xl border border-accent/40 bg-canvas p-3.5" aria-label={b ? "받을 돈 고치기" : "받을 돈 적기"} onSubmit={(e) => { e.preventDefault(); if (bad) { toast("금액을 확인해 주세요", "info"); return; } onSave({ name: f.name.trim() || "받을 돈", amount: n, ...(isDate(f.due) ? { due: f.due } : {}), ...(isDate(f.issued) ? { issued: f.issued } : {}), ...(isDate(f.paid) ? { paid: f.paid } : {}), ...(b?.received !== undefined && isDate(f.paid) && b.amount === n ? { received: b.received } : {}) }); }}>
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold text-ink-2">구분<input value={f.name} onChange={set("name")} className="input mt-1 font-normal" aria-label="구분" placeholder="예: 잔금" maxLength={40} list="bill-names" /></label>
        <label className="text-xs font-semibold text-ink-2">금액 <span className="font-normal text-muted">(부가세 포함)</span><input value={f.amount} onChange={set("amount")} inputMode="numeric" className="input mt-1 font-normal tabular-nums" aria-label="금액" placeholder="예: 3300000 · 330만" aria-invalid={!!f.amount && bad} /></label>
      </div>
      <datalist id="bill-names">{["계약금", "중도금", "기성금", "잔금", "추가 공사"].map((x) => <option key={x} value={x} />)}</datalist>
      {f.amount && <p className="text-xs tabular-nums text-muted" role="status">{bad ? "금액을 읽을 수 없습니다" : won(n)}</p>}
      <label className="block text-xs font-semibold text-ink-2">받기로 한 날<input type="date" value={f.due} onChange={set("due")} className="input mt-1 font-normal" aria-label="받기로 한 날" /></label>
      {b && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-semibold text-ink-2">세금계산서 낸 날<input type="date" value={f.issued} onChange={set("issued")} className="input mt-1 font-normal" aria-label="세금계산서 낸 날" /></label>
          <label className="text-xs font-semibold text-ink-2">들어온 날<input type="date" value={f.paid} onChange={set("paid")} className="input mt-1 font-normal" aria-label="들어온 날 고치기" /></label>
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        {onRemove ? <button type="button" onClick={onRemove} className="tap btn btn-ghost btn-sm text-[var(--ink-risk)]">지우기</button> : <span />}
        <span className="flex gap-2"><button type="button" onClick={onCancel} className="tap btn btn-ghost btn-sm">취소</button><button type="submit" className="tap btn btn-primary btn-sm">저장</button></span>
      </div>
    </form>
  );
}
