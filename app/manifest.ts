import type { MetadataRoute } from "next";

/* PWA 매니페스트 (v18) — 현장에서 폰 홈 화면에 올려 바로 여는 용도.
   start_url은 AX 대시보드. 오프라인 캐시(서비스 워커)는 넣지 않는다 — 데이터가 브라우저 저장이라
   네트워크가 끊겨도 이미 연 화면은 동작하지만, 그걸 '오프라인 지원'이라고 말하지 않는다. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "샤인디자인 Business AX",
    short_name: "샤인 AX",
    description: "문의 · 프로젝트 · 견적 · 제작 · 입찰을 한 화면에서 — ㈜샤인디자인 업무 시스템",
    start_url: "/ax",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#faf9f7",
    theme_color: "#16181d",
    lang: "ko",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
