/** 이 기기의 글자 하나 — 견적서 문서번호가 기기끼리 겹치지 않게 (v24). 개인정보가 아니고 백업에도 싣지 않는다 */
const KEY = "shine-ax-device-v1", ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export function deviceLetter(): string {
  try {
    const v = localStorage.getItem(KEY);
    if (v && ABC.includes(v)) return v;
    const c = ABC[Math.floor(Math.random() * ABC.length)];
    localStorage.setItem(KEY, c);
    return c;
  } catch { return ""; }
}
