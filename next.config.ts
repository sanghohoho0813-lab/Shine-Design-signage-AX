import type { NextConfig } from "next";

/* 빌드 번호 — 화면을 기기에 담아 둔 사람이 새 버전이 나온 것을 알아채는 데 쓴다(lib/offline.ts).
   process.env에 적어 두면 빌드가 여러 프로세스로 나뉘어도 같은 값이 된다. */
process.env.NEXT_PUBLIC_BUILD ??= process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) ?? Date.now().toString(36);

const nextConfig: NextConfig = {};

export default nextConfig;
