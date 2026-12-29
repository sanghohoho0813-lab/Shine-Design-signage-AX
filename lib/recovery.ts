/* ---------------------------------------------------------------------------
   되돌리기 사본 (v20) — 큰 변경(가져오기·합치기·시연 기록 지우기·초기화) 직전 상태와,
   읽지 못한 저장값을 최대 3개까지 남긴다. "되돌릴 수 없음"을 없애는 마지막 안전망.
   본 데이터와 다른 키를 쓴다 — 본 데이터가 깨져도 여기는 남는다.
--------------------------------------------------------------------------- */
const KEY = "shine-ax-recovery-v1";
const MAX = 3;
export interface RecoveryCopy {
  at: string;
  reason: string;
  raw: string;
}

export function readRecovery(): RecoveryCopy[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => x && typeof x.raw === "string" && typeof x.at === "string") : [];
  } catch {
    return [];
  }
}

/** 새 사본을 맨 앞에. 자리가 모자라면 오래된 것부터 버린다. 저장했으면 true */
export function pushRecovery(reason: string, raw: string): boolean {
  let list = [{ at: new Date().toISOString(), reason, raw }, ...readRecovery()].slice(0, MAX);
  while (list.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
      window.dispatchEvent(new Event("shine-recovery"));
      return true;
    } catch {
      list = list.slice(0, -1);
    }
  }
  return false;
}

/** 본 데이터를 저장할 자리가 없을 때 — 가장 오래된 사본 하나를 버린다. 버릴 게 없으면 false */
export function dropOldestRecovery(): boolean {
  const list = readRecovery();
  if (!list.length) return false;
  try {
    localStorage.removeItem(KEY);
    if (list.length > 1) localStorage.setItem(KEY, JSON.stringify(list.slice(0, -1)));
  } catch {}
  window.dispatchEvent(new Event("shine-recovery"));
  return true;
}

export function clearRecovery() {
  try {
    localStorage.removeItem(KEY);
    window.dispatchEvent(new Event("shine-recovery"));
  } catch {}
}
