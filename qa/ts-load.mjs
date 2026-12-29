/* lib/*.ts를 qa/.tmp에 옮겨 적은 뒤 불러온다 — 빌드 도구를 더하지 않고 순수 함수만 빠르게 검사하기 위해.
   lib 안의 서로 import(./data 등)만 따라간다. React가 필요한 파일은 대상이 아니다. */
import ts from "typescript";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { fileURLToPath, pathToFileURL } from "url";
import { dirname, join } from "path";

const here = dirname(fileURLToPath(import.meta.url));
export async function loadLib(...names) {
  const out = join(here, ".tmp", `unit-${process.pid}`);
  mkdirSync(out, { recursive: true });
  process.on("exit", () => rmSync(out, { recursive: true, force: true }));
  const done = new Set();
  const put = (n) => {
    if (done.has(n)) return;
    done.add(n);
    const src = readFileSync(join(here, "..", "lib", `${n}.ts`), "utf8");
    const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: false } }).outputText;
    writeFileSync(join(out, `${n}.mjs`), js.replace(/from "\.\/([\w-]+)"/g, (_, m) => { put(m); return `from "./${m}.mjs"`; }));
  };
  names.forEach(put);
  return Object.assign({}, ...(await Promise.all(names.map((n) => import(pathToFileURL(join(out, `${n}.mjs`)).href)))));
}

export function suite() {
  const results = [];
  const ok = (name, cond, detail = "") => results.push(`${cond ? "PASS" : "FAIL"} — ${name}${detail ? ` (${detail})` : ""}`);
  const finish = () => {
    const bad = results.filter((r) => r.startsWith("FAIL"));
    if (process.env.VERBOSE) console.log(results.join("\n"));
    else bad.forEach((b) => console.log(b));
    console.log(`${results.length - bad.length}/${results.length} PASS${bad.length ? " — FAILURES ABOVE" : ""}`);
    process.exit(bad.length ? 1 : 0);
  };
  return { ok, finish };
}
