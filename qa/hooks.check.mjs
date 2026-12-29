/* 훅의 자리 검사 — '먼저 돌려주기(early return)' 뒤에 훅을 부르면 화면이 통째로 깨진다. 빌드도 타입 검사도 잡지 못한다.
   ESLint를 들이지 않고 이 한 가지만 본다. 실행: npm run qa:unit */
import ts from "typescript";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
const files = [];
const walk = (d) => readdirSync(d).forEach((n) => { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(n)) files.push(p); });
["app", "components", "lib"].forEach(walk);
const isFn = (n) => ts.isFunctionDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isMethodDeclaration(n);
/** 안쪽 함수로는 내려가지 않고 찾는다 */
const find = (n, test) => { let hit = null; const go = (x) => { if (hit) return; if (test(x)) { hit = x; return; } if (x !== n && isFn(x)) return; ts.forEachChild(x, go); }; go(n); return hit; };
const isHook = (n) => ts.isCallExpression(n) && /^use[A-Z]/.test(ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : n.expression.getText?.() ?? "");
const bad = []; let seen = 0;
for (const f of files) {
  const src = ts.createSourceFile(f, readFileSync(f, "utf8"), ts.ScriptTarget.Latest, true, f.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => {
    if (isFn(n) && n.body && ts.isBlock(n.body)) {
      let left = null;
      for (const s of n.body.statements) {
        const hook = find(s, isHook);
        if (hook) { seen++; const line = src.getLineAndCharacterOfPosition(hook.getStart()).line + 1; if (left) bad.push(`${f}:${line} ${hook.expression.getText()} — ${left}번째 줄의 return 뒤`); else if (ts.isIfStatement(s) && !find(s.expression, isHook)) bad.push(`${f}:${line} ${hook.expression.getText()} — if 안`); }
        if (!left && !ts.isReturnStatement(s) && find(s, ts.isReturnStatement)) left = src.getLineAndCharacterOfPosition(s.getStart()).line + 1;
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
}
bad.forEach((b) => console.log("FAIL — " + b));
console.log(`${bad.length ? 0 : 1}/1 PASS (훅 ${seen}곳의 자리)`);
process.exit(bad.length ? 1 : 0);
