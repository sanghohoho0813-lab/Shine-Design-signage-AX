/* ---------------------------------------------------------------------------
   zip (v24) — 사진까지 한 파일로 백업하기 위한 최소 구현. 사진(JPEG)은 이미 압축돼 있어
   담기만 한다(store). 라이브러리를 더하지 않고, 윈도우 탐색기·맥에서도 그대로 열린다.
   읽을 때는 누가 풀었다 다시 묶은 파일(deflate)도 받는다.
--------------------------------------------------------------------------- */
const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export interface ZipEntry { name: string; data: Uint8Array; at?: Date }

/** 조각을 그대로 돌려준다 — Blob에 넘기면 큰 파일도 메모리에 한 번 더 복사하지 않는다 */
export function makeZip(files: ZipEntry[]): Uint8Array[] {
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  const enc = new TextEncoder();
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name);
    const d = f.at ?? new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    const crc = crc32(f.data), n = f.data.length;
    const head = (sig: number, extra: number) => {
      const h = new Uint8Array(extra + name.length), v = new DataView(h.buffer);
      const c = sig === 0x02014b50 ? 2 : 0; // 중앙 목록에는 '만든 버전' 2바이트가 더 있다
      v.setUint32(0, sig, true);
      if (c) v.setUint16(4, 20, true);
      v.setUint16(4 + c, 20, true);
      v.setUint16(6 + c, 0x0800, true); // 이름은 UTF-8
      v.setUint16(8 + c, 0, true);
      v.setUint16(10 + c, time, true);
      v.setUint16(12 + c, date, true);
      v.setUint32(14 + c, crc, true);
      v.setUint32(18 + c, n, true);
      v.setUint32(22 + c, n, true);
      v.setUint16(26 + c, name.length, true);
      h.set(name, extra);
      return { h, v };
    };
    const local = head(0x04034b50, 30).h;
    const c = head(0x02014b50, 46);
    c.v.setUint32(42, offset, true);
    central.push(c.h);
    parts.push(local, f.data);
    offset += local.length + n;
  }
  const size = central.reduce((s, x) => s + x.length, 0);
  const end = new Uint8Array(22), v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, size, true);
  v.setUint32(16, offset, true);
  return [...parts, ...central, end];
}

/** 파일이 PK로 시작하는지 */
export const isZip = (b: Uint8Array) => b[0] === 0x50 && b[1] === 0x4b;

/** 깨졌거나 모르는 형식이면 null. 한 파일이라도 크기·CRC가 안 맞으면 전체를 거절한다 */
export async function readZip(b: Uint8Array): Promise<{ name: string; data: Uint8Array }[] | null> {
  try {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let e = b.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) return null;
    const count = v.getUint16(e + 10, true);
    let p = v.getUint32(e + 16, true);
    const dec = new TextDecoder();
    const out: { name: string; data: Uint8Array }[] = [];
    for (let i = 0; i < count; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) return null;
      const method = v.getUint16(p + 10, true), crc = v.getUint32(p + 16, true), csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true);
      const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true);
      const name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + xl + cl;
      if (name.endsWith("/")) continue;
      const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
      const raw = b.subarray(start, start + csize);
      let data: Uint8Array;
      if (method === 0) data = raw;
      else if (method === 8 && typeof DecompressionStream !== "undefined") data = new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
      else return null;
      if (data.length !== usize || crc32(data) !== crc) return null;
      out.push({ name, data });
    }
    return out;
  } catch { return null; }
}
