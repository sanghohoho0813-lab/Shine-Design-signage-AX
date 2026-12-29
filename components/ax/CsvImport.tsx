"use client";

import { useMemo, useState } from "react";
import { useApp } from "@/lib/store";
import { parseCsv, mapProjectRows, decodeCsvBytes } from "@/lib/csv";
import { CSV_SAMPLES } from "@/lib/dictionary";
import { toast, toastUndo } from "@/components/Toast";
import { ink } from "./stage";

/* ---------------------------------------------------------------------------
   프로젝트 CSV 가져오기 (v19) — 대표가 쓰던 엑셀 목록을 한 번에.
   파일을 고르거나 붙여넣기 → 행마다 ✓ / ⚠ / ✕ 미리보기 → 적용. 적용 전에는 아무것도 바뀌지 않는다.
   같은 발주처+사업명은 건너뛴다(두 번 눌러도 중복이 생기지 않게).
   한글 엑셀이 저장한 CSV(EUC-KR)와 엑셀 셀 복사(탭 구분)도 그대로 받는다.
--------------------------------------------------------------------------- */

const TONE = { ok: "var(--ic-evidence)", warn: "var(--ic-sales)", error: "var(--ic-risk)" } as const;
const MARK = { ok: "✓", warn: "!", error: "✕" } as const;

export function CsvImport({ onDone }: { onDone?: () => void }) {
  const { team, projects, archivedProjects, importProjects, undoImport } = useApp();
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  /** 방금 가져온 묶음 — 토스트를 놓쳐도 이 화면에서 되돌릴 수 있게 */
  const [last, setLast] = useState<string[] | null>(null);
  const [encoding, setEncoding] = useState<"utf-8" | "euc-kr" | null>(null);

  const result = useMemo(() => {
    if (!text.trim()) return null;
    return mapProjectRows(parseCsv(text), { team, existing: [...projects, ...archivedProjects].map((p) => ({ client: p.client, name: p.name, archived: !!p.archived })) });
  }, [text, team, projects, archivedProjects]);
  const good = result?.rows.filter((r) => r.project) ?? [];
  const bad = result?.rows.filter((r) => !r.project) ?? [];

  const undo = (ids: string[]) => {
    const n = undoImport(ids);
    setLast(null);
    toast(n === ids.length ? `가져온 ${n}건을 되돌렸습니다` : `${n}건을 되돌렸습니다 — 그 사이 손댄 ${ids.length - n}건은 남겼습니다`, "info");
  };
  const apply = () => {
    if (!good.length) return;
    const ids = importProjects(good.map((r) => r.project!));
    setLast(ids);
    toastUndo(`프로젝트 ${ids.length}건을 가져왔습니다${bad.length ? ` — ${bad.length}건은 건너뜀` : ""}`, () => undo(ids));
    setText("");
    setFileName(null);
    setEncoding(null);
    onDone?.();
  };

  return (
    <div className="space-y-3" data-testid="csv-import">
      <div className="flex flex-wrap items-center gap-2">
        <label className="tap btn btn-ghost btn-sm cursor-pointer">
          📄 CSV 파일 고르기
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            aria-label="프로젝트 CSV 파일"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const { text: t, encoding: enc } = decodeCsvBytes(await f.arrayBuffer());
              setFileName(f.name);
              setEncoding(enc);
              setText(t);
              e.target.value = "";
            }}
          />
        </label>
        {fileName && (
          <span className="text-xs text-muted" data-testid="csv-file-note">
            {fileName}
            {encoding === "euc-kr" && " · 한글 엑셀 형식(EUC-KR)으로 읽음"}
          </span>
        )}
        <button
          type="button"
          onClick={() => { setFileName(null); setEncoding(null); setText(CSV_SAMPLES.projects.replace(/^p1,/m, ",").replace("포항운전면허시험장 사인 개선", "샘플 — 지워도 되는 행")); }}
          className="tap rounded-lg px-2 py-1 text-xs font-semibold text-muted hover:bg-soft hover:text-ink"
        >
          예시 채우기
        </button>
      </div>
      <label className="block text-xs font-semibold text-ink-2">
        또는 엑셀에서 머리글까지 복사해 붙여넣기 <span className="font-normal text-muted">(첫 줄은 머리글 — 발주처, 사업명, 분야, 단계, 납기, 견적금액, 담당자 …)</span>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setFileName(null);
            setEncoding(null);
          }}
          rows={4}
          className="input mt-1 font-mono text-xs"
          aria-label="CSV 붙여넣기"
          placeholder={"발주처,사업명,분야,단계,납기,견적금액,담당자\n남양주시청,청사 안내사인 정비,공공·행정,견적,2026-12-20,38000000,박실장"}
          spellCheck={false}
        />
      </label>

      {result && (
        <div className="rounded-xl border border-line bg-canvas p-3" aria-live="polite">
          {result.missingRequired.length > 0 ? (
            <p className="text-sm font-semibold text-[var(--ink-risk)]">
              머리글에 발주처(client)·사업명(name) 열이 없습니다. 첫 줄을 확인하세요.
            </p>
          ) : (
            <>
              <p className="text-sm text-ink-2">
                가져올 수 있음 <b className="tabular-nums text-ink">{good.length}건</b>
                {bad.length > 0 && <> · 건너뜀 <b className="tabular-nums text-[var(--ink-risk)]">{bad.length}건</b></>}
                {result.unknownHeaders.length > 0 && <span className="text-xs text-muted"> · 모르는 열은 무시: {result.unknownHeaders.join(", ")}</span>}
              </p>
              <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto scrollbar-thin" aria-label="가져오기 미리보기">
                {result.rows.map((r) => (
                  <li key={r.line} className="flex items-start gap-2 rounded-lg bg-surface px-2.5 py-2 text-xs">
                    <span className="mt-px flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[0.625rem] font-black text-white" style={{ background: TONE[r.status] }} aria-label={r.status === "ok" ? "가져옴" : r.status === "warn" ? "확인 필요" : "건너뜀"}>
                      {MARK[r.status]}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink">
                        {r.line}행 · {r.project ? `${r.project.client} · ${r.project.name}` : "—"}
                      </span>
                      {r.project && <span className="block text-muted">{r.project.stage} · 납기 {r.project.deadline} · {r.project.owner}{r.project.budget ? ` · ${r.project.budget.toLocaleString()}원` : ""}{r.project.costs ? " · 원가 포함" : ""}</span>}
                      {r.notes.map((n, i) => <span key={i} className="block" style={{ color: ink(TONE[r.status]) }}>{n}</span>)}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {last && !result && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--ic-evidence)]/10 px-3.5 py-2.5 text-sm" data-testid="csv-last">
          <span className="text-ink-2">방금 <b className="text-ink">{last.length}건</b>을 가져왔습니다.</span>
          <button type="button" onClick={() => undo(last)} className="tap btn btn-ghost btn-sm">↩ 가져오기 되돌리기</button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.6875rem] text-muted">적용 전에는 아무것도 바뀌지 않습니다. 같은 발주처+사업명은 건너뜁니다.</p>
        <button type="button" onClick={apply} disabled={!good.length} className="tap btn btn-primary btn-sm disabled:opacity-40">
          {good.length ? `${good.length}건 가져오기` : "가져올 행 없음"}
        </button>
      </div>
    </div>
  );
}
