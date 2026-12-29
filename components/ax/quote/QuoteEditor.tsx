"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Project, Quote, QuoteLine } from "@/lib/data";
import { costTotal } from "@/lib/data";
import { parseAmount } from "@/lib/amount";
import { localDate } from "@/lib/date";
import { LINE_NAMES, UNITS, emptyLine, filledLines, isBlankLine, lineAmount, parseQuoteRows, priceAs, priceBook, pricesFor, quoteTotals, roundDownDiscount, supplyForMargin, validUntil, type PriceHit } from "@/lib/quote";
import { useSession } from "@/lib/hooks";
import { Overlay } from "@/components/Overlay";
import { toast, toastUndo } from "@/components/Toast";

/* ---------------------------------------------------------------------------
   견적서 쓰기 (v23) — 폰에서 한 손으로도 끝낼 수 있게.
   글자를 가장 덜 치는 길을 앞에 둔다: 지난 견적 불러오기 · 엑셀 붙여넣기 · 지난 단가 누르기.
   저장 단추가 없다. 바꾸면 저장된다(부모가 0.5초 뒤 저장).
--------------------------------------------------------------------------- */

const won = (n: number) => n.toLocaleString("ko-KR");
const DELIVERY = ["계약 후 14일 이내", "계약 후 30일 이내", "일정 협의"];
const PAYMENT = ["검수 완료 후 일괄", "납품 후 30일 이내", "계약금 50% · 완료 후 50%"];

export function QuoteEditor({ project, all, quote: q, onEdit }: { project: Project; all: Project[]; quote: Quote; onEdit: (patch: Partial<Quote> | ((q: Quote) => Partial<Quote>)) => void }) {
  const book = useMemo(() => priceBook(all), [all]);
  const names = useMemo(() => Array.from(new Set([...[...book.values()].map((h) => h[0].name), ...LINE_NAMES])), [book]);
  const listId = useId();
  // 프로젝트에서 가져온 값은 대개 맞다 — 한 줄로 접어 품목이 먼저 보이게. 비어 있으면 펼친다
  const [openTo, setOpenTo] = useState(() => !q.to.trim() || !q.title.trim());
  const [sheet, setSheet] = useState<null | "past" | "paste">(null);
  const t = quoteTotals(q);
  const today = localDate();
  const setLine = (id: string, patch: Partial<QuoteLine>) => onEdit({ lines: q.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const lastRef = useRef<HTMLUListElement>(null);
  const focusNew = useRef(false);
  useEffect(() => { if (focusNew.current) { focusNew.current = false; lastRef.current?.querySelector<HTMLInputElement>("li:last-child input")?.focus(); } }, [q.lines.length]);

  /* 되돌리기는 줄 단위 — 그 사이 다른 줄에 친 값은 건드리지 않는다 */
  const take = (ids: string[]) => (x: Quote) => { const left = x.lines.filter((l) => !ids.includes(l.id)); return { lines: left.length ? left : [emptyLine()] }; };
  /** 빈 줄만 있으면 바꿔 넣고, 쓰던 줄이 있으면 그 뒤에 붙인다. at이 있으면 그 자리에 */
  const insert = (lines: QuoteLine[], vat: Quote["vat"] = q.vat, at?: number) => {
    const mine = q.lines.filter((l) => !isBlankLine(l));
    const fresh = !mine.length;
    // 부가세 기준이 다른 견적의 단가를 그대로 섞으면 금액이 10% 틀어진다. 첫 줄이면 기준을 따라가고, 아니면 단가를 바꾼다
    const add = fresh || vat === q.vat ? lines : lines.map((l) => ({ ...l, price: priceAs({ price: l.price, vat }, q.vat) }));
    const i = at === undefined ? mine.length : mine.filter((l) => q.lines.indexOf(l) < at).length;
    onEdit({ ...(fresh ? { vat } : {}), lines: [...mine.slice(0, i), ...add, ...mine.slice(i)] });
    setSheet(null);
    const was = q.vat;
    toastUndo(`품목 ${lines.length}줄을 넣었습니다${add !== lines ? " — 부가세 기준에 맞춰 단가를 바꿨습니다" : ""}`, () => onEdit((x) => { const r = take(add.map((l) => l.id))(x); return fresh && r.lines.every(isBlankLine) ? { ...r, vat: was } : r; }));
  };
  const drop = (l: QuoteLine) => {
    const i = q.lines.findIndex((x) => x.id === l.id);
    onEdit(take([l.id]));
    if (l.name.trim() || l.price) toastUndo(`'${l.name || "품목"}' 줄을 지웠습니다`, () => onEdit((x) => { if (x.lines.some((y) => y.id === l.id)) return {}; const xs = x.lines.filter((y) => !isBlankLine(y)); xs.splice(Math.min(i, xs.length), 0, l); return { lines: xs }; }));
  };
  /** 품목 칸에 엑셀 표를 바로 붙여넣었을 때 */
  const pasteAt = (text: string, i: number) => {
    const r = parseQuoteRows(text);
    if (!r.lines.length) return false;
    insert(r.lines, q.vat, i);
    if (r.skipped.length) toast(`${r.skipped.length}줄은 건너뛰었습니다: ${r.skipped.map((s) => s.why).join(" / ").slice(0, 80)}`, "info");
    return true;
  };

  return (
    <div className="space-y-4">
      {!openTo ? (
        <button type="button" onClick={() => setOpenTo(true)} className="tap flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 text-left shadow-sm hover:bg-canvas" data-testid="q-to">
          <span className="min-w-0">
            <span className="block truncate text-sm text-ink"><b>{q.to}</b>{q.person && ` · ${q.person}`}</span>
            <span className="block truncate text-xs text-ink-2">{q.title}</span>
            <span className="block text-xs tabular-nums text-muted">{q.issued.replace(/-/g, ".")} 작성 · {q.validDays}일 유효{q.issued !== today && <b className="ml-1 text-[var(--ink-sales)]">작성일 확인</b>}</span>
          </span>
          <span className="shrink-0 text-xs font-bold text-accent">고치기</span>
        </button>
      ) : (
      <Card title="받는 곳" testId="q-to">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="발주처"><input value={q.to} onChange={(e) => onEdit({ to: e.target.value })} className="input mt-1" aria-label="받는 곳" autoComplete="off" /></Field>
          <Field label="담당자" opt><input value={q.person} onChange={(e) => onEdit({ person: e.target.value })} className="input mt-1" aria-label="참조" placeholder="예: 김주무관" autoComplete="off" /></Field>
          <Field label="건명" wide><input value={q.title} onChange={(e) => onEdit({ title: e.target.value })} className="input mt-1" aria-label="건명" autoComplete="off" /></Field>
          <Field label="작성일">
            <input type="date" value={q.issued} onChange={(e) => e.target.value && onEdit({ issued: e.target.value })} className="input mt-1" aria-label="작성일" />
            {q.issued !== today && <button type="button" onClick={() => onEdit({ issued: today })} className="tap tap-pad mt-1 text-xs font-semibold text-accent underline underline-offset-2">오늘({today.slice(5).replace("-", ".")})로 바꾸기</button>}
          </Field>
          <Field label="유효기간">
            <div className="mt-1 flex items-center gap-1.5" role="radiogroup" aria-label="유효기간">
              {[15, 30, 60].map((n) => <button key={n} type="button" role="radio" aria-checked={q.validDays === n} onClick={() => onEdit({ validDays: n })} className={`tap flex-1 rounded-lg border px-1 py-2.5 text-xs font-bold ${q.validDays === n ? "border-accent bg-accent/10 text-ink" : "border-line text-ink-2 hover:bg-soft"}`}>{n}일</button>)}
            </div>
            <span className="mt-1 block font-normal text-muted">{validUntil(q).replace(/-/g, ".")}까지</span>
          </Field>
        </div>
      </Card>
      )}

      <Card title="품목" testId="q-lines" count={filledLines(q).length}>
        <div className="mb-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => setSheet("past")} className="tap btn btn-ghost btn-sm">⧉ 지난 견적에서</button>
          <button type="button" onClick={() => setSheet("paste")} className="tap btn btn-ghost btn-sm">⬇ 엑셀 붙여넣기</button>
        </div>
        <datalist id={listId}>{names.map((n) => <option key={n} value={n} />)}</datalist>
        <ul className="space-y-3" ref={lastRef}>
          {q.lines.map((l, i) => (
            <LineCard
              key={l.id}
              n={i + 1}
              line={l}
              listId={listId}
              vat={q.vat}
              hits={pricesFor(book, l.name)}
              onEdit={(patch) => setLine(l.id, patch)}
              onDrop={() => drop(l)}
              onUp={i ? () => { const x = [...q.lines]; [x[i - 1], x[i]] = [x[i], x[i - 1]]; onEdit({ lines: x }); } : undefined}
              onPasteRows={(text) => pasteAt(text, i)}
            />
          ))}
        </ul>
        <button type="button" onClick={() => { focusNew.current = true; onEdit({ lines: [...q.lines, emptyLine()] }); }} className="tap mt-3 w-full rounded-xl border border-dashed border-line py-3 text-sm font-semibold text-ink-2 hover:bg-soft">＋ 품목 추가</button>
      </Card>

      <Card title="합계" testId="q-total">
        <div className="flex gap-1.5" role="radiogroup" aria-label="부가세 기준">
          {([["separate", "단가에 부가세 별도"], ["included", "단가에 부가세 포함"]] as const).map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={q.vat === v} onClick={() => onEdit({ vat: v })} className={`tap flex-1 rounded-lg border px-2 py-2.5 text-xs font-bold ${q.vat === v ? "border-accent bg-accent/10 text-ink" : "border-line text-ink-2 hover:bg-soft"}`}>{label}</button>
          ))}
        </div>
        <div className="mt-3 text-xs font-semibold text-ink-2">
          <label className="block">할인 (원) <NumField value={q.discount} onValue={(discount) => onEdit({ discount })} label="할인" className="mt-1" /></label>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {([[1000, "천원"], [10000, "만원"], [100000, "십만원"]] as const).map(([u, label]) => {
              const d = roundDownDiscount(q, u);
              return <button key={u} type="button" disabled={!d || d === q.discount} onClick={() => onEdit({ discount: d })} className="tap rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft disabled:opacity-40">{label} 미만 절사</button>;
            })}
            {q.discount > 0 && <button type="button" onClick={() => onEdit({ discount: 0 })} className="tap rounded-full px-3 py-1.5 text-xs font-semibold text-muted hover:bg-soft">할인 없애기</button>}
          </div>
        </div>
        <dl className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm tabular-nums">
          {t.discount > 0 && <Sum k="소계 − 할인" v={`${won(t.lines)} − ${won(t.discount)}`} />}
          <Sum k="공급가액" v={`${won(t.supply)}원`} />
          <Sum k="부가세" v={`${won(t.vat)}원`} />
          <Sum k="합계" v={`${won(t.total)}원`} big />
        </dl>
      </Card>

      <Inside project={project} supply={t.supply} />

      <Card title="조건" testId="q-terms">
        <div className="space-y-3">
          <Suggest label="납품" value={q.delivery} options={DELIVERY} onValue={(delivery) => onEdit({ delivery })} placeholder="예: 계약 후 30일 이내 설치 완료" />
          <Suggest label="결제" value={q.payment} options={PAYMENT} onValue={(payment) => onEdit({ payment })} placeholder="예: 검수 완료 후 일괄" />
          <Field label="비고" opt><textarea value={q.note} onChange={(e) => onEdit({ note: e.target.value })} rows={3} className="input mt-1" aria-label="비고" placeholder={"고객에게 그대로 보입니다\n예: 야간 설치 시 별도 협의 / 입금 계좌"} /></Field>
        </div>
      </Card>

      {sheet === "past" && <PastSheet all={all} current={q} onClose={() => setSheet(null)} onPick={(src) => insert(src.lines.map((l) => ({ ...l, id: emptyLine().id })), src.vat)} />}
      {sheet === "paste" && <PasteSheet onClose={() => setSheet(null)} onPick={(lines) => insert(lines)} />}
    </div>
  );
}

/* ------------------------------- 품목 한 줄 ------------------------------- */
function LineCard({ n, line: l, listId, vat, hits, onEdit, onDrop, onUp, onPasteRows }: { n: number; line: QuoteLine; listId: string; vat: Quote["vat"]; hits: PriceHit[]; onEdit: (p: Partial<QuoteLine>) => void; onDrop: () => void; onUp?: () => void; onPasteRows: (text: string) => boolean }) {
  // 이미 넣은 단가와 같은 제안은 숨긴다
  const chips = hits.filter((h) => !(priceAs(h, vat) === l.price && h.unit === l.unit));
  return (
    <li className="rounded-xl border border-line p-3" aria-label={`품목 ${n}`}>
      <div className="flex items-center gap-1.5">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-soft text-xs font-bold tabular-nums text-ink-2" aria-hidden>{n}</span>
        <input
          value={l.name} onChange={(e) => onEdit({ name: e.target.value })} list={listId} className="input min-w-0 flex-1 font-semibold" aria-label={`품목 ${n} 이름`} placeholder="품목" autoComplete="off" enterKeyHint="next"
          onPaste={(e) => { const text = e.clipboardData.getData("text"); if (/\t/.test(text) && onPasteRows(text)) e.preventDefault(); }}
        />
        {onUp && <button type="button" onClick={onUp} className="tap flex h-10 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-soft" aria-label={`품목 ${n} 위로`}>↑</button>}
        <button type="button" onClick={onDrop} className="tap flex h-10 w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-soft hover:text-[var(--ink-risk)]" aria-label={`품목 ${n} 지우기`}>✕</button>
      </div>
      <input value={l.spec} onChange={(e) => onEdit({ spec: e.target.value })} className="input mt-2" aria-label={`품목 ${n} 규격`} placeholder="규격 · 사양 (예: 아크릴 5T, 600×900)" autoComplete="off" enterKeyHint="next" />
      <div className="mt-2 grid grid-cols-2 gap-2">
        <NumField value={l.qty} onValue={(qty) => onEdit({ qty })} label={`품목 ${n} 수량`} qty />
        <select value={l.unit} onChange={(e) => onEdit({ unit: e.target.value })} className="input" aria-label={`품목 ${n} 단위`}>
          {(UNITS.includes(l.unit) ? UNITS : [l.unit, ...UNITS]).map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <NumField value={l.price} onValue={(price) => onEdit({ price })} label={`품목 ${n} 단가`} placeholder="단가" className="flex-[1.2] basis-32" />
        <p className="min-w-0 flex-1 basis-24 break-words text-right text-sm leading-tight tabular-nums text-muted"><span className="block text-xs">금액</span><b className="text-ink">{won(lineAmount(l))}원</b></p>
      </div>
      {chips.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5" data-testid="past-price">
          {chips.map((h, i) => (
            <button key={i} type="button" onClick={() => onEdit({ price: priceAs(h, vat), unit: h.unit, ...(l.spec.trim() ? {} : { spec: h.spec }) })} className="tap rounded-lg border border-accent/40 bg-accent/8 px-2.5 py-1.5 text-left text-xs text-ink-2 hover:bg-accent/15">
              지난 단가 <b className="tabular-nums text-ink">{won(priceAs(h, vat))}원</b> · {h.spec ? `${h.spec} · ` : ""}{h.client} {h.on.slice(5).replace("-", ".")}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

/** 숫자 칸 — '12만'처럼 쳐도 읽고, 못 읽는 글자는 지우지 않고 그대로 두되 0으로 계산하며 빨갛게 알린다 */
function NumField({ value, onValue, label, qty, placeholder, className = "" }: { value: number; onValue: (n: number) => void; label: string; qty?: boolean; placeholder?: string; className?: string }) {
  const show = (n: number) => (n || qty ? n.toLocaleString("ko-KR", { maximumFractionDigits: 3 }) : "");
  const [text, setText] = useState(show(value));
  const [bad, setBad] = useState(false);
  const last = useRef(value);
  useEffect(() => { if (value !== last.current) { last.current = value; setText(show(value)); setBad(false); } }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const read = (v: string) => (qty ? (/^\d*(\.\d*)?$/.test(v.replace(/[,\s]/g, "")) ? Number(v.replace(/[,\s]/g, "") || 0) : NaN) : parseAmount(v));
  const n = read(text);
  const hint = bad ? "읽지 못한 숫자입니다" : !qty && /[만억]/.test(text) && n > 0 ? `= ${won(n)}원` : "";
  return (
    <span className={`block min-w-0 ${className}`}>
      <input
        value={text} inputMode={qty ? "decimal" : "text"} aria-label={label} aria-invalid={bad} placeholder={placeholder ?? "0"} autoComplete="off" enterKeyHint="next"
        className={`input text-right tabular-nums ${bad ? "border-[var(--ic-risk)]" : ""}`}
        onFocus={(e) => e.target.select()}
        onChange={(e) => { const v = e.target.value; setText(v); const x = read(v); const b = Number.isNaN(x); setBad(b); last.current = b ? 0 : x; onValue(last.current); }}
        onBlur={() => { if (!bad) setText(show(last.current)); }}
      />
      {hint && <span className={`mt-1 block text-right text-xs font-normal ${bad ? "text-[var(--ink-risk)]" : "text-muted"}`}>{hint}</span>}
    </span>
  );
}

/* ------------------------------- 내부용 ------------------------------- */
function Inside({ project, supply }: { project: Project; supply: number }) {
  const [open, setOpen] = useSession("quote-inside", false);
  const cost = costTotal(project.costs);
  const m = cost > 0 && supply > 0 ? ((supply - cost) / supply) * 100 : null;
  const need = supplyForMargin(cost);
  const low = m !== null && m < 30;
  return (
    <section className={`rounded-2xl border p-4 ${low ? "border-[var(--ic-sales)]/50 bg-[var(--ic-sales)]/6" : "border-line bg-canvas"}`} data-testid="q-inside">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="tap flex w-full items-center justify-between gap-2 text-left text-xs font-bold text-ink-2">
        <span>🔒 안에서만 보는 값 <span className="font-normal text-muted">— 견적서에 인쇄되지 않습니다</span></span>
        <span className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden>▾</span>
      </button>
      {open && (
        <div className="mt-2 text-sm text-ink-2">
          {cost > 0 ? (
            <>
              <p>원가 <b className="tabular-nums text-ink">{won(cost)}원</b> · 이 견적의 Margin <b className="tabular-nums" style={{ color: m === null ? undefined : low ? "var(--ink-sales)" : "var(--ink-evidence)" }}>{m === null ? "—" : `${m.toFixed(1)}%`}</b></p>
              {low && <p className="mt-1 text-xs">목표 30%를 지키려면 공급가액이 <b className="tabular-nums">{won(need)}원</b> 이상이어야 합니다 (지금보다 {won(need - supply)}원 더).</p>}
              {m === null && <p className="mt-1 text-xs">목표 30% 기준 공급가액은 <b className="tabular-nums">{won(need)}원</b>부터입니다.</p>}
            </>
          ) : (
            <p className="text-xs">이 프로젝트에는 원가가 없습니다. 견적·원가 관리에서 원가 7항목을 넣으면 여기서 Margin을 바로 볼 수 있습니다.</p>
          )}
        </div>
      )}
    </section>
  );
}

/* ------------------------------ 불러오기 ------------------------------ */
function PastSheet({ all, current, onClose, onPick }: { all: Project[]; current: Quote; onClose: () => void; onPick: (q: Quote) => void }) {
  const [find, setFind] = useState("");
  const list = useMemo(() => all.flatMap((p) => (p.quotes ?? []).map((q) => ({ p, q }))).filter(({ q }) => q.id !== current.id && filledLines(q).length > 0).sort((a, b) => (a.q.updatedAt < b.q.updatedAt ? 1 : -1)), [all, current.id]);
  const key = find.replace(/\s/g, "");
  const shown = list.filter(({ q }) => !key || [q.to, q.title, ...q.lines.map((l) => l.name)].join("").replace(/\s/g, "").includes(key)).slice(0, 30);
  return (
    <Overlay onClose={onClose} align="right" labelledBy="past-title">
      <div className="anim-drawer-r flex h-dvh w-[min(94vw,460px)] flex-col overflow-y-auto bg-surface shadow-2xl" data-testid="past-sheet">
        <Head id="past-title" title="지난 견적에서 가져오기" desc="품목·규격·단가를 그대로 넣고, 여기서 고치면 됩니다." onClose={onClose} />
        {list.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted">아직 쓴 견적서가 없습니다. 첫 견적은 엑셀에서 붙여넣으면 빠릅니다.</p>
        ) : (
          <div className="p-5">
            <input value={find} onChange={(e) => setFind(e.target.value)} className="input" aria-label="지난 견적 검색" placeholder="발주처 · 건명 · 품목으로 찾기" type="search" />
            <ul className="mt-3 space-y-2">
              {shown.map(({ p, q }) => (
                <li key={q.id}>
                  <button type="button" onClick={() => onPick(q)} className="tap block w-full rounded-xl border border-line p-3.5 text-left hover:bg-soft">
                    <span className="flex items-baseline justify-between gap-2"><b className="min-w-0 truncate text-ink">{q.to || p.client}</b><span className="shrink-0 text-xs text-muted">{q.sent ? `${q.sent.on.slice(2).replace(/-/g, ".")} 보냄` : "쓰는 중"}</span></span>
                    <span className="block truncate text-sm text-ink-2">{q.title}</span>
                    <span className="mt-1 block truncate text-xs text-muted">{filledLines(q).map((l) => l.name).join(", ")}</span>
                    <span className="mt-1 block text-xs tabular-nums text-ink-2">{filledLines(q).length}줄 · 공급가액 {won(quoteTotals(q).supply)}원</span>
                  </button>
                </li>
              ))}
              {shown.length === 0 && <li className="py-6 text-center text-sm text-muted">&lsquo;{find}&rsquo;가 들어간 견적이 없습니다.</li>}
            </ul>
          </div>
        )}
      </div>
    </Overlay>
  );
}

function PasteSheet({ onClose, onPick }: { onClose: () => void; onPick: (l: QuoteLine[]) => void }) {
  const [text, setText] = useState("");
  const r = useMemo(() => parseQuoteRows(text), [text]);
  return (
    <Overlay onClose={onClose} align="right" labelledBy="paste-title">
      <div className="anim-drawer-r flex h-dvh w-[min(94vw,460px)] flex-col overflow-y-auto bg-surface shadow-2xl" data-testid="paste-sheet">
        <Head id="paste-title" title="엑셀에서 붙여넣기" desc="견적 표를 머리글까지 복사해 붙여넣으세요. 품목·규격·수량·단위·단가를 알아서 나눕니다." onClose={onClose} />
        <div className="flex-1 p-5">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} className="input whitespace-pre font-mono !text-xs" aria-label="견적 표 붙여넣기" placeholder={"품목\t규격\t수량\t단위\t단가\n유도사인\t아크릴 5T\t10\tEA\t120,000"} />
          {text.trim() && (
            <div className="mt-3 text-sm" data-testid="paste-preview">
              {r.lines.length > 0 && (
                <ul className="divide-y divide-line rounded-xl border border-line">
                  {r.lines.map((l) => (
                    <li key={l.id} className="flex items-baseline justify-between gap-2 px-3 py-2">
                      <span className="min-w-0"><b className="break-words text-ink">{l.name}</b>{l.spec && <span className="block truncate text-xs text-muted">{l.spec}</span>}</span>
                      <span className="shrink-0 text-right text-xs tabular-nums text-ink-2">{won(l.qty)}{l.unit} × {won(l.price)}<br /><b className="text-ink">{won(lineAmount(l))}원</b></span>
                    </li>
                  ))}
                </ul>
              )}
              {r.skipped.length > 0 && <ul className="mt-2 space-y-0.5 text-xs text-muted">{r.skipped.map((s) => <li key={s.row}>{s.row}번째 줄 건너뜀: {s.why}</li>)}</ul>}
              {r.lines.length === 0 && <p className="mt-2 text-[var(--ink-risk)]">품목을 찾지 못했습니다. 표를 통째로 다시 복사해 보세요.</p>}
            </div>
          )}
        </div>
        <div className="sticky bottom-0 border-t border-line bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <button type="button" disabled={!r.lines.length} onClick={() => { onPick(r.lines); if (r.skipped.length) toast(`${r.skipped.length}줄은 건너뛰었습니다`, "info"); }} className="tap btn btn-primary w-full disabled:opacity-40">{r.lines.length ? `${r.lines.length}줄 넣기` : "붙여넣으면 미리 보여드립니다"}</button>
        </div>
      </div>
    </Overlay>
  );
}

/* -------------------------------- 조각 -------------------------------- */
function Head({ id, title, desc, onClose }: { id: string; title: string; desc: string; onClose: () => void }) {
  return (
    <div className="sheet-head flex items-start justify-between gap-3 border-b border-line p-5">
      <div><h3 id={id} className="text-lg font-black text-ink">{title}</h3><p className="mt-0.5 text-xs text-muted">{desc}</p></div>
      <button type="button" onClick={onClose} className="tap rounded-lg p-2 text-muted hover:bg-soft" aria-label="닫기">✕</button>
    </div>
  );
}
function Card({ title, count, testId, children }: { title: string; count?: number; testId?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-sm" data-testid={testId}>
      <h3 className="mb-3 font-bold text-ink">{title}{count ? <span className="ml-1.5 text-sm font-semibold tabular-nums text-muted">{count}</span> : null}</h3>
      {children}
    </section>
  );
}
function Field({ label, opt, wide, children }: { label: string; opt?: boolean; wide?: boolean; children: React.ReactNode }) {
  return <div className={`min-w-0 text-xs font-semibold text-ink-2 ${wide ? "sm:col-span-2" : ""}`}>{label}{opt && <span className="font-normal text-muted"> (선택)</span>}{children}</div>;
}
function Suggest({ label, value, options, onValue, placeholder }: { label: string; value: string; options: string[]; onValue: (v: string) => void; placeholder: string }) {
  return (
    <Field label={label} opt>
      <input value={value} onChange={(e) => onValue(e.target.value)} className="input mt-1" aria-label={label} placeholder={placeholder} autoComplete="off" />
      {!value.trim() && <div className="mt-1.5 flex flex-wrap gap-1.5">{options.map((o) => <button key={o} type="button" onClick={() => onValue(o)} className="tap rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-ink-2 hover:bg-soft">{o}</button>)}</div>}
    </Field>
  );
}
function Sum({ k, v, big }: { k: string; v: string; big?: boolean }) {
  return <div className="flex items-baseline justify-between gap-3"><dt className={big ? "font-bold text-ink" : "text-muted"}>{k}</dt><dd className={big ? "text-lg font-black text-ink" : "text-ink-2"}>{v}</dd></div>;
}
