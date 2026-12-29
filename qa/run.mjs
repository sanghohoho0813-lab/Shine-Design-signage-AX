/* ---------------------------------------------------------------------------
   QA 병렬 실행기 (v20) — qa.mjs의 블록마다 프로세스(브라우저)를 하나씩 띄워 동시에 돌린다.
   검사 내용은 qa.mjs와 완전히 같다. 줄어드는 것은 기다리는 시간뿐이다.

     npm run qa                      전체 (CPU 수만큼 동시에)
     npm run qa -- v18 v19           고른 블록만
     QA_JOBS=2 npm run qa            동시 실행 수 조절
     npm run qa:serial               예전처럼 한 줄로
--------------------------------------------------------------------------- */
import { spawn } from "child_process";
import { readFileSync } from "fs";
import { availableParallelism } from "os";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "qa.mjs"), "utf8");
const all = [...src.matchAll(/^if \(want\("([^"]+)"\)\) \{$/gm)].map((m) => m[1]);
// 폭별로 도는 블록: for (const width of [360, 390]) if (want(`v17-scan-${width}`))
for (const m of src.matchAll(/^for \(const \w+ of \[([\d, ]+)\]\) if \(want\(`([^$]+)\$\{\w+\}`\)\) \{$/gm)) all.push(...m[1].split(",").map((w) => m[2] + w.trim()));
const asked = process.argv.slice(2);
const unknown = asked.filter((a) => !all.includes(a));
if (unknown.length) {
  console.error(`모르는 블록: ${unknown.join(", ")}\n있는 블록: ${all.join(", ")}`);
  process.exit(2);
}
// 오래 걸리는 블록부터 — 마지막에 긴 것 하나만 남아 기다리는 일을 줄인다
const SLOW = ["a11y-desktop", "v24-photo-safety", "v19", "v18", "v15", "b4-widths", "v14", "b2-settings", "b1-journey", "b3-ai-overlay", "a11y-themes", "a11y-phone"];
const rank = (n) => { const i = SLOW.indexOf(n); return i < 0 ? 99 : i; };
const queue = (asked.length ? [...asked] : [...all]).sort((a, b) => rank(a) - rank(b));
// 블록은 대부분 화면을 기다리는 시간이라 CPU보다 조금 더 띄워도 된다(최대 6)
const jobs = Math.max(1, Number(process.env.QA_JOBS) || Math.min(6, Math.ceil(availableParallelism() * 1.5)));
const BASE = process.env.QA_BASE ?? "http://localhost:3100";
try {
  const r = await fetch(BASE + "/ax");
  if (!r.ok) throw new Error(String(r.status));
} catch (e) {
  console.error(`서버에 닿지 않습니다: ${BASE} (${e.message}) — npm run build && npm run start -- -p 3100`);
  process.exit(2);
}

const done = [];
const t0 = Date.now();
const runOne = (name) =>
  new Promise((resolve) => {
    const t = Date.now();
    const c = spawn(process.execPath, [join(here, "qa.mjs")], { env: { ...process.env, QA_ONLY: name } });
    let out = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (out += d));
    c.on("close", (code) => {
      const lines = out.split("\n");
      const pass = lines.filter((l) => l.startsWith("PASS")).length;
      const fail = lines.filter((l) => l.startsWith("FAIL"));
      // 한 건도 못 돌리고 끝난 블록은 통과가 아니다
      if (pass + fail.length === 0 || (code !== 0 && !fail.length)) fail.push(`FAIL — ${name}: 블록이 비정상 종료 (code ${code}) ${out.trim().slice(-300)}`);
      done.push({ name, pass, fail });
      console.log(`${fail.length ? "✗" : "✓"} ${name.padEnd(14)} ${String(pass).padStart(3)} pass${fail.length ? `, ${fail.length} FAIL` : ""}  ${((Date.now() - t) / 1000).toFixed(0)}s`);
      fail.forEach((f) => console.log("    " + f));
      resolve();
    });
  });
await Promise.all(Array.from({ length: jobs }, async () => { while (queue.length) await runOne(queue.shift()); }));
const pass = done.reduce((n, d) => n + d.pass, 0);
const fail = done.reduce((n, d) => n + d.fail.length, 0);
console.log(`\n${pass}/${pass + fail} PASS${fail ? " — FAILURES ABOVE" : ""}  (${((Date.now() - t0) / 1000).toFixed(0)}s, ${jobs}개 동시)`);
process.exit(fail ? 1 : 0);
