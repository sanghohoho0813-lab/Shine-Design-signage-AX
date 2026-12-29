/* ---------------------------------------------------------------------------
   CSV 가져오기 (v19) — 엑셀에서 '다른 이름으로 저장 → CSV'한 프로젝트 목록을 그대로 받는다.
   · BOM, CRLF, 따옴표 안의 쉼표·줄바꿈, "" 이스케이프 처리
   · 구분자 자동 감지 — 쉼표(CSV 파일) / 탭(엑셀에서 복사해 붙여넣기) / 세미콜론
   · 인코딩 자동 감지 — UTF-8이 아니면 한글 엑셀 기본값(EUC-KR, CP949)으로 다시 읽는다
   · 헤더는 영문(설정 > CSV 샘플과 같은 이름)이나 한글(발주처·사업명·분야…) 모두 받는다
   · 행마다 검증해 결과를 ok / warn / error로 돌려준다 — 적용 전 미리보기가 원칙
--------------------------------------------------------------------------- */
import { STAGES, type Stage, type Risk, type CostBreakdown } from "./data";
import { parseAmount } from "./amount";
import { localDate } from "./date";
export { parseAmount };

/** 파일 바이트 → 텍스트. UTF-8로 읽다 깨지면 EUC-KR(한글 엑셀 'CSV (쉼표로 분리)' 기본값). */
export function decodeCsvBytes(buf: ArrayBuffer): { text: string; encoding: "utf-8" | "euc-kr" } {
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(buf), encoding: "utf-8" };
  } catch {
    return { text: new TextDecoder("euc-kr").decode(buf), encoding: "euc-kr" };
  }
}

/** 첫 줄(따옴표 밖)에서 가장 많이 나온 구분자. 엑셀 복사-붙여넣기는 탭이다. */
export function detectDelimiter(text: string): "," | "\t" | ";" {
  const counts = { ",": 0, "\t": 0, ";": 0 };
  let q = false;
  for (const c of text.replace(/^\uFEFF/, "")) {
    if (c === '"') q = !q;
    else if (!q && (c === "\n" || c === "\r")) break;
    else if (!q && c in counts) counts[c as keyof typeof counts]++;
  }
  if (counts["\t"] > 0 && counts["\t"] >= counts[","]) return "\t";
  if (counts[";"] > counts[","]) return ";";
  return ",";
}

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const sep = detectDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += c;
      continue;
    }
    if (c === '"' && cell.trim() === "") { q = true; cell = ""; }
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows;
}

/** 한글·영문 헤더 → 필드 키 */
const HEADER: Record<string, string> = {
  id: "id",
  client: "client", 발주처: "client", 고객: "client", 기관: "client", 발주기관: "client",
  name: "name", 사업명: "name", 프로젝트: "name", 프로젝트명: "name", 건명: "name",
  category: "category", 분야: "category", 유형: "category",
  stage: "stage", 단계: "stage", 진행단계: "stage",
  deadline: "deadline", 납기: "deadline", 납기일: "deadline", 마감: "deadline",
  budget: "budget", 견적: "budget", 견적금액: "budget", 금액: "budget", 계약금액: "budget",
  owner: "owner", 담당: "owner", 담당자: "owner",
  risk: "risk", 리스크: "risk", 위험: "risk",
  risknote: "riskNote", 리스크메모: "riskNote", 메모: "riskNote", 비고: "riskNote",
  design: "design", 디자인비: "design",
  material: "material", 자재비: "material",
  oem: "oem", oem제작비: "oem", 외주제작비: "oem",
  direct: "direct", 직접제작비: "direct",
  transport: "transport", 운송비: "transport",
  install: "install", 설치비: "install",
  etc: "etc", 기타: "etc", 기타비용: "etc",
  // v20 — 발주처 쪽 연락처. '담당자'는 우리 쪽 담당이라 섞지 않는다
  contactname: "contactName", 발주처담당자: "contactName", 고객담당자: "contactName", 담당자명: "contactName", 담당공무원: "contactName", 감독관: "contactName",
  phone: "contactPhone", 연락처: "contactPhone", 전화: "contactPhone", 전화번호: "contactPhone", 휴대폰: "contactPhone",
  email: "contactEmail", 이메일: "contactEmail", 메일: "contactEmail",
};
const COST_KEYS: (keyof CostBreakdown)[] = ["design", "material", "oem", "direct", "transport", "install", "etc"];

export interface ImportRow {
  line: number;
  status: "ok" | "warn" | "error";
  notes: string[];
  project?: {
    client: string;
    name: string;
    category: string;
    stage: Stage;
    deadline: string;
    budget: number;
    owner: string;
    risk: Risk;
    riskNote?: string;
    costs?: CostBreakdown;
    contact?: { name?: string; phone?: string; email?: string };
  };
}

const num = parseAmount;

/** 2026-11-30 · 2026.11.30 · 2026. 11. 30. · 2026/11/30 · 2026년 11월 30일 · 2026-11-30 00:00 → 2026-11-30 */
export function normalizeDate(v: string): string | null {
  // 엑셀 서식이 '일반'으로 바뀌면 날짜가 46346 같은 일련번호로 저장된다 (1899-12-30 + n일, 2000~2099년만)
  const serial = /^(\d{5})(\.\d+)?$/.exec(v.trim());
  if (serial) {
    const n = Number(serial[1]);
    return n >= 36526 && n < 73051 ? localDate(new Date(1899, 11, 30 + n)) : null;
  }
  const m = /^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/.exec(v.trim());
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** 현장에서 쓰는 다른 이름 → 파이프라인 단계 */
const STAGE_ALIAS: Record<string, Stage> = {
  상담: "문의", 접수: "문의", 문의접수: "문의",
  현장: "현장·요구사항", 실사: "현장·요구사항", 현장실사: "현장·요구사항", 요구사항: "현장·요구사항", 현장요구사항: "현장·요구사항",
  시안: "디자인", 설계: "디자인",
  견적서: "견적", 견적제출: "견적",
  계약: "승인", 발주: "승인", 수주: "승인",
  시공: "설치", 납품: "설치",
  준공: "완료", 종료: "완료", 납품완료: "완료", 설치완료: "완료",
};

/** '제작 중' · '디자인단계' · '설치예정' · '시공' → 파이프라인 단계. 못 알아보면 null */
export function normalizeStage(v: string): Stage | null {
  const t = v.replace(/[\s·]+/g, "");
  if (!t) return null;
  const exact = STAGES.find((s) => s.replace("·", "") === t);
  if (exact) return exact;
  if (STAGE_ALIAS[t]) return STAGE_ALIAS[t];
  const core = t.replace(/(중|단계|진행|예정|대기)$/, "");
  const coreHit = STAGES.find((s) => s.replace("·", "") === core) ?? STAGE_ALIAS[core];
  if (coreHit) return coreHit;
  const hit = STAGES.filter((s) => t.includes(s));
  return hit.length === 1 ? hit[0] : null;
}

const RISK_ALIAS: Record<string, Risk> = {
  높음: "높음", 상: "높음", 고: "높음", high: "높음", h: "높음",
  보통: "보통", 중: "보통", 중간: "보통", medium: "보통", mid: "보통", m: "보통",
  낮음: "낮음", 하: "낮음", 저: "낮음", low: "낮음", l: "낮음", 없음: "낮음",
};

export function mapProjectRows(
  rows: string[][],
  opts: { team: string[]; existing: { client: string; name: string; archived?: boolean }[] },
): { rows: ImportRow[]; unknownHeaders: string[]; missingRequired: string[] } {
  if (!rows.length) return { rows: [], unknownHeaders: [], missingRequired: ["client", "name"] };
  const header = rows[0].map((h) => h.trim().replace(/\s+/g, "").toLowerCase());
  const keys = header.map((h) => HEADER[h] ?? HEADER[h.replace(/[()]/g, "")] ?? null);
  const unknownHeaders = rows[0].filter((_, i) => !keys[i]).map((h) => h.trim()).filter(Boolean);
  const missingRequired = ["client", "name"].filter((k) => !keys.includes(k));
  const seen = new Set(opts.existing.map((e) => `${e.client}|${e.name}`));
  const vault = new Set(opts.existing.filter((e) => e.archived).map((e) => `${e.client}|${e.name}`));
  const out: ImportRow[] = [];
  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const get = (k: string) => {
      const i = keys.indexOf(k);
      return i >= 0 ? (r[i] ?? "").trim() : "";
    };
    const notes: string[] = [];
    let status: ImportRow["status"] = "ok";
    const client = get("client");
    const name = get("name");
    if (!client || !name) {
      out.push({ line, status: "error", notes: ["발주처·사업명이 비어 있습니다"] });
      return;
    }
    const dupKey = `${client}|${name}`;
    if (seen.has(dupKey)) {
      out.push({ line, status: "error", notes: [vault.has(dupKey) ? "보관함에 있는 프로젝트 — 건너뜀 (다시 쓰려면 보관함에서 되돌리세요)" : "이미 있는 프로젝트(발주처+사업명 같음) — 건너뜀"] });
      return;
    }
    seen.add(dupKey);
    const rawStage = get("stage");
    let stage: Stage = "문의";
    if (rawStage) {
      const st = normalizeStage(rawStage);
      if (st) stage = st;
      else {
        notes.push(`단계 '${rawStage}'를 몰라 '문의'로 넣습니다`);
        status = "warn";
      }
    }
    const rawDl = get("deadline");
    let deadline = "미정";
    if (rawDl) {
      const d = normalizeDate(rawDl);
      if (d) deadline = d;
      else { notes.push(`납기 '${rawDl}'를 읽지 못해 '미정'으로 둡니다`); status = "warn"; }
    }
    const budget = num(get("budget"));
    if (Number.isNaN(budget)) {
      out.push({ line, status: "error", notes: [`견적금액 '${get("budget")}'가 숫자가 아닙니다`] });
      return;
    }
    let owner = get("owner") || "미배정";
    if (owner !== "미배정" && !opts.team.includes(owner)) {
      notes.push(`팀 목록에 없는 담당자 '${owner}' — 설정 > 팀에 추가하세요`);
      status = "warn";
    }
    const rk = get("risk");
    const risk: Risk = RISK_ALIAS[rk.toLowerCase()] ?? "낮음";
    if (rk && !RISK_ALIAS[rk.toLowerCase()]) { notes.push(`리스크 '${rk}'를 몰라 '낮음'으로 넣습니다`); status = "warn"; }
    let costs: CostBreakdown | undefined;
    if (COST_KEYS.some((k) => keys.includes(k) && get(k) !== "")) {
      const c = Object.fromEntries(COST_KEYS.map((k) => [k, num(get(k))])) as unknown as CostBreakdown;
      if (COST_KEYS.some((k) => Number.isNaN(c[k]))) {
        out.push({ line, status: "error", notes: ["원가 항목에 숫자가 아닌 값이 있습니다"] });
        return;
      }
      costs = c;
      if (!budget) { notes.push("원가는 있는데 견적금액이 없어 Margin을 계산할 수 없습니다"); status = "warn"; }
    }
    const contact = { name: get("contactName") || undefined, phone: get("contactPhone") || undefined, email: get("contactEmail") || undefined };
    out.push({
      line,
      status,
      notes,
      project: {
        client, name, category: get("category") || "미분류", stage, deadline, budget, owner, risk, riskNote: get("riskNote") || undefined, costs,
        ...(contact.name || contact.phone || contact.email ? { contact } : {}),
      },
    });
  });
  return { rows: out, unknownHeaders, missingRequired };
}
