# SHINE DESIGN — Signage Business AX + Customer Platform

㈜샤인디자인 하이브리드 MVP. 미래AI랩 **AX+Platform Unified Design & Development System v3.0** 기반 — Strategy 100 / Product 100 / P0 0 (QA_REPORT.md — 설계·구조 품질 기준, 실제 ROI는 PILOT 이후).

- **Customer Platform** (`/`) — 기업 사이트 · 포트폴리오 · 프로젝트 문의 위저드 · 향후 확장 Preview
- **Business AX** (`/ax`) — 대시보드 · 파이프라인 · 견적/원가/Margin · 제작 파트너 · 입찰 준비도 · AI 브리핑 · 증빙 · Why AX · 설정

## 실행

```bash
npm install
npm run dev     # http://localhost:3000
npm run build && npm start
```

## 구조

- Next.js 15 (App Router) + TypeScript + Tailwind CSS 4
- 회사 정보(지명원 2026 기준): `lib/company.ts` · 수행 실적 337건: `lib/records.ts`
- 데모 데이터: `lib/data.ts` · 전역 상태(테마/역할/브리지): `lib/store.tsx` (localStorage)
- Canonical 9 테마 CSS 변수: `app/globals.css` · AX 메뉴 분류: `components/ax/menu.ts`
- 전략 잠금·IA: `PROJECT_SPEC.md` / 상태·Gates: `PROJECT_STATE.md` / 결정(WHY NOT): `DECISIONS.md` / 채점·Red Team: `QA_REPORT.md` / P2: `RECOMMENDATIONS.md` / 실증: `EVIDENCE_PLAN.md` / SSOT: `DATA_DICTIONARY.md`
- 전략을 코드로: KPI `lib/kpi.ts` · AI Matrix `lib/ai.ts` · SSOT `lib/dictionary.ts` · 이벤트 `lib/events.ts`

## 빠르게 쓰는 법

- **AX 대시보드 상단 "오늘 할 일"** — 추천된 Action을 확인 → 실행중 → 완료(또는 보류/무시+사유)로 처리하면 증빙 Evidence Log에 남습니다
- **고객이 문의를 넣으면** AX 파이프라인에 뜨고, 담당자가 응대 상태를 바꾸면 고객의 **내 문의 현황**(`/inquiry/status`)에 바로 반영됩니다
- **Why AX** 상단 섹션 바로가기로 12개 섹션을 건너뛰며 읽기

- **⌘K / Ctrl+K** — 어디서든 검색: 메뉴 이동, 프로젝트·포트폴리오 찾기, 시연 모드·테마 변경 실행
- 포트폴리오는 상단 검색창으로 기관명·프로젝트명 검색, 상세에서 이전/다음 프로젝트 이동
- 포트폴리오 하단 **전체 수행 실적 337건** — 기관명으로 검색하면 일치 부분이 하이라이트됨 (`/portfolio#records`)
- 문의 위저드는 자동 저장되어 새로고침해도 이어서 작성 가능
- 증빙·리포트 화면의 **실적 요약 인쇄** 버튼 → 브라우저 인쇄로 제출용 PDF 저장 (KPI 계약·Evidence Log·실적 337건 포함)
- 설정 > 데이터 > **전체 데이터 내보내기/가져오기** — 브라우저를 바꾸거나 지워도 JSON으로 되찾습니다
- 설정 > **PILOT 시작하기** — 백업 → 시드 숨기기 → 팀 → 시작. 이후 프로젝트 관리에서 **＋ 새 프로젝트** 또는 **⬆ CSV**(엑셀에서 저장한 CSV나 셀 복사 붙여넣기)로 실제 프로젝트 5건을 넣고, 증빙 화면에서 Baseline 스냅샷을 찍습니다. 대시보드의 **PILOT 준비도**가 남은 일을 알려 줍니다
- **주간 점검**(`/ax/weekly`) — 일주일에 한 번 5분. 멈춘 건·다음 납기를 보고 결정한 것을 저장한 뒤 카톡으로 공유합니다. 이 기록이 PILOT 4주의 근거가 됩니다
- 여럿이 쓰면: 각자 설정 > 데이터·백업에서 **내보내기** → 한 사람이 **팀 데이터 합치기**. 양쪽 기록이 모두 남습니다(실시간 공유는 아님)
- **견적서**(견적·원가 관리 → 쓰기) — 지난 견적 불러오기 · 엑셀 표 붙여넣기 · 지난 단가 한 번에 넣기. 인쇄/PDF로 내고 **보냈어요**를 누르면 단계·견적금액·소요일 KPI가 함께 맞춰집니다. 보낸 것은 잠기고, 고치면 2차가 됩니다
- **거래처** — 발주처별로 프로젝트·연락처·마지막 기록을 모아 봅니다. 따로 입력하지 않습니다. 6개월 넘게 조용한 곳을 알려 주고, 거기서 바로 전화하거나 새 프로젝트를 엽니다
- **발주서** — 제작·파트너 관리에서 발주마다 **발주서**(우리 공장이면 제작 지시서)를 만듭니다. 견적 품목을 단가 없이 가져오고, 카톡으로 보내거나 인쇄합니다
- **PILOT 결과 보고서**(증빙·리포트 → PILOT 보고서) — 쓴 날·한 일·처음과 지금의 숫자·주별 흐름을 기록에서 세어 A4 한 장으로. 한계도 함께 적힙니다
- **신호 없이 열기** — 실데이터로 쓰는 기기에는 AX 화면이 저절로 담깁니다. 지하 현장에서도 열리고, 기록·사진·견적이 그대로 저장됩니다 (설정 > 앱으로 설치)
- **현장 사진** — 프로젝트를 열고 **사진**을 누르면 카메라·앨범이 바로 열립니다. 종류는 단계에 맞춰 골라져 있고, 준공 때 **사진대지**(A4 2·4·6컷)로 인쇄합니다. 기기를 옮길 때는 설정 > 데이터의 **사진까지 백업(zip)**
- **프로젝트 검색** — 초성(`ㅎㄴㄷㅅ`), 메모에 적은 말, 전화번호로도 찾습니다. 담당자 필터는 다른 화면에 다녀와도 유지됩니다
- 잘못 눌렀으면 화면 위 **↩ 되돌리기**(7초) 또는 Ctrl+Z
- 설정 > PILOT > **데이터 모드** — '실데이터만'은 시연 시드를 숨기기만 합니다. 언제든 '시연 데이터 포함'으로 되돌릴 수 있습니다

## 데모 포인트

1. 홈 우하단 **DEMO 바 → Business AX 보기** (관리자 역할일 때)
2. 최초 AX 진입 시 5단계 튜토리얼 자동 시작
3. 고객 **프로젝트 문의** 접수 → AX 파이프라인 "문의" 단계 자동 유입 (Data Bridge)
4. 파이프라인에서 프로젝트 **완료** 처리 → 증빙 레코드 + 고객 홈 "최근 완료" 노출
5. 입찰 **직접 등록·서류 체크·결과 입력** → 준비도·낙찰률 KPI · 낙찰은 파이프라인 프로젝트로 / 견적·원가 **원가 실입력** / 제작 **발주 등록·상태** / 파이프라인 **납기 변경(사유)** / **설치 일정** 월 캘린더 / 규칙 엔진 5(Schedule Guard)
6. 폰: 터치 목표 44px · 제작 발주 카드 목록 · 하단 탭 4개 · 모바일 가드 테스트(18라우트 × 360/390)
7. PILOT 착수(v19): 설정 > PILOT 시작하기 → 빈 프로젝트 화면 → 새 프로젝트(폰 바텀시트) / CSV 미리보기 → 대시보드 준비도 7관문
8. AX 설정 — 테마 7종 / 글자 크기 3단계 / 역할·권한 매트릭스·AX Owner / 데이터 SSOT·CSV / AI Method Matrix / 기술자산 / Demo Reset

Vercel에 바로 배포 가능(빌드 설정 기본값).

## 테스트
```bash
npm run build && npm run start -- -p 3100   # 또는 QA_BASE=http://localhost:3000
npm run qa                                   # 헤드리스 인수 테스트 — 블록별로 동시에 (qa/run.mjs → qa/qa.mjs)
npm run qa -- v20-safety v20-undo            # 고른 블록만 (블록 이름은 틀리면 목록을 보여준다)
npm run qa -- a11y-desktop a11y-phone a11y-themes   # 접근성(axe-core): 전 화면 · 폰 · 7테마
npm run qa:serial                            # 한 줄로
npm run qa:full                              # 빌드 → 서버 → QA → 종료
npm run qa:unit                              # CSV · 저장 형식 · 합치기 · 할 일 규칙 단위 테스트 (서버·브라우저 불필요)
```
브라우저는 `PLAYWRIGHT_BROWSERS_PATH` 아래 chromium을 자동으로 찾고, `PW_CHROME=/path/to/chrome`으로 지정할 수도 있습니다.
시드 데이터는 오늘 기준 상대 날짜이고, 테스트는 시계를 2026-09-15로 맞춰 돌립니다.
