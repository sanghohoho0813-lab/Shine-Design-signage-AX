# QA_REPORT — Unified v3.0 Dual Acceptance

Date: 2026-09-06 · Stage: **DEMO** (설정에서 PILOT/PRODUCTION 선언 가능) · Model handoff: Opus 5 → Fable 5.1 (Regression QA 선행 후 기능 추가)

> v13 재채점: Strategy **100** / Product **100** / Strategic P0 **0** / Product P0·P1 **0**. 아래 표는 v11→v12→v13 변화를 함께 적는다. 100점은 "설계·구조 품질" 기준이며, 실제 ROI·개선률은 v3.0 §7 VALIDATE LATER 그대로 PILOT 이후에만 확정한다.

## SCORE A — AX STRATEGY / BUSINESS QUALITY

| 영역 | 배점 | v11 | v12 | **v13** | v13에서 채운 것 |
|---|---:|---:|---:|---:|---|
| Problem / Constraint | 15 | 7 | 14 | **15** | Why AX §04에 Constraint → Feature 맵(세 손실 × 기능 × 측정 KPI) 가시화 |
| Process Redesign | 10 | 2 | 9 | **10** | 단계 진입 시각(stageLog)이 쌓여 "승인 대기" 구간이 데이터로 잡힘 |
| Data Foundation / Asset | 15 | 8 | 14 | **15** | 쌓인 데이터 카운터, 전체 내보내기/가져오기(검증·실패 시 무변경), schemaVersion 2 |
| AI Fit / Explainability | 10 | 7 | 10 | **10** | — |
| Proof / KPI Design | 15 | 5 | 14 | **15** | Baseline 스냅샷 메커니즘 + Delivery Stage 게이트(DEMO에서 변화량 숨김), 문의→견적 소요일 실측(stageLog), 인쇄물에 KPI·Evidence Log |
| Customer / Partner / Platform Fit | 10 | 8 | 10 | **10** | 재문의(Repeat) 경로 — U-2 #8 |
| Scale / Unit Economics | 10 | 3 | 8 | **10** | Unit Economics 8항목(누가·무엇에·반복·변동비·CAC·CM·LTV·Payback) 측정 항목 정의 — 값은 미기재 |
| Moat / Asset | 5 | 3 | 5 | **5** | — |
| Adoption / Risk | 5 | 3 | 5 | **5** | Tutorial 5단계(오늘 할 일 처리 방식 교육) |
| Financeability / Growth Logic | 5 | 3 | 5 | **5** | — |
| **합계** | **100** | **49** | **94** | **100** | |

**Strategic P0 (13항목) → 0건** — Primary Constraint ○ / 핵심기능 연결 ○ / KPI 3종 ○ / Demo→Live 표현 없음 ○ / Baseline 없는 개선율 없음 ○(QA 자동 검사) / 고객행동↔Workflow 연결 ○ / 억지 AI 없음 ○ / AI 근거 ○ / HIGH 승인 ○ / Provenance ○ / Future≠현재 ○ / 보장 표현 없음 ○ / Capital Independence ○

## SCORE B — PRODUCT / IMPLEMENTATION QUALITY

| 영역 | v11 | v12 | **v13** | v13에서 채운 것 |
|---|---:|---:|---:|---|
| Theme (Canonical 9 · Residual 0 · Neutral 고정) | 6 | 10 | **10** | — |
| Responsive (8폭 × 9라우트 + 360/XL) | 7 | 10 | **10** | — |
| Primary Journey / Closed Loop | 8 | 10 | **10** | 재문의 프리필, 시연 모드에 문의 현황 단계 |
| Interaction Completeness | 9 | 10 | **10** | Overlay 포커스 복귀, 뒤로가기 시 백드롭·스크롤 잠금 잔존 0 (히스토리 push는 Next 라우터와 충돌해 채택 안 함 — DECISIONS) |
| Settings Completion | 6 | 10 | **10** | Delivery Stage 선언, 백업·이관, 쌓인 데이터 |
| AI Ready / Explainability UI | 7 | 10 | **10** | — |
| Evidence / Provenance / Demo-Live | 7 | 10 | **10** | Provenance·배지가 단계를 따라감(Demo/Pilot/Live Data), Baseline 스냅샷이 BASELINE evidence로 |
| Story (Why AX 15섹션) | 9 | 10 | **10** | Constraint 맵, Unit Economics |
| Customer Data Loop / Event Ready | 5 | 9 | **10** | Analytics sink adapter(`NEXT_PUBLIC_ANALYTICS_ENDPOINT`, 없으면 no-op), `.env.example` |
| Project Memory / Handoff | 6 | 10 | **10** | — |
| **합계** | **85** | **98** | **100** | |

**Product P0 → 0건 · P1 → 0건.** 

## Whole-Hybrid Acceptance (U-7) — 헤드리스 실행 결과
`scratchpad/qa.mjs` **204/204 PASS** (v1~v13 누적) → v14에서 236/236. 포함: Fresh Load → Tutorial → 고객 홈 → 문의 5단계 → 접수번호 → 내 문의 현황 → AX 파이프라인 반영 → 상태 변경 → 고객 화면 반영 → Evidence Log → 브리핑 AI 근거/모달 → Action 승인·처리 → 설정(Theme/Font/Role/Owner) → Why AX 15 → 시연 모드 → PC↔Mobile Preview → Overlay Escape → Demo Reset → 재확인.

- Responsive tested widths: 360 / 390 / 430 / 768 / 1024 / 1280 / 1440 / 1920 (× 9 routes) + 360 with Font XL
- v13 추가 검증: Tutorial 5단계 · 시연 11단계 · DEMO 스냅샷 '실증 아님' 표기 · PILOT 선언 후 MEASURING · stageLog → 소요일 0.0일 실측 · 재문의 프리필 · 잘못된 백업 파일 거부/유효 파일 적용 후 새로고침 유지 · 뒤로가기 후 오버레이 잔존 0 · 포커스 복귀
- Theme status: 전부 실제 동작 · shell 상이(v16 기준 7종) · 본문 Neutral 고정 · 사이드바 White 계열 · 카드 #FFFFFF
- Primary Journey: PASS (closed loop 왕복)
- Data / AI / Proof: SSOT 8 · AI RULE 4 (LLM 0) · KPI 5 BASELINE UNKNOWN · Evidence 9 type

## Devil Checklist (§20) — 자기 공격 결과
- BUSINESS: 가장 큰 병목(견적·승인·문의 누락)에 6/9 기능이 붙어 있다. 직원 이익 3개(전화 감소·재입력 제거·우선순위 자동) 있음.
- DATA: Outcome은 Action 완료·프로젝트 완료로 남는다. SSOT 정의됨. 12개월 가치 명시. 개인정보 보관 1년.
- AI: 4개 모두 RULE이라고 표기. LLM 미사용. 근거(WHY) 표시. HIGH 오류비용은 사람 승인. Output → Action 연결.
- PLATFORM: 고객이 쓸 이유 = 실적 확인 + 상태 확인. 수기 재입력 없음(브릿지). Primary Conversion 완료경로 있음. Future는 시각 분리 + 근거.
- GROWTH: Industry SaaS 주장 안 함(Readiness LOW). 자금 인과 과장 없음.
- PRODUCT: 상세 템플릿 아님(PROJECT SIGNATURE 4). 모바일 핵심 기능 동일. Overlay 안정. 설정·튜토리얼·Why AX 사이드바 노출.

## Red Team (PASS 3, 1회) — 발견 → 조치
| # | 역할 | 발견 | 등급 | 조치 |
|---|---|---|---|---|
| 1 | QA | `/ax/pipeline` 모바일 가로 overflow 406px (PageHeader `shrink-0` + Provenance nowrap) | P0 | PageHeader 우측 그룹 wrap 허용, Provenance 반응형 축약 |
| 2 | UX | 1024px에서 고객 헤더 인라인 메뉴가 423px 넘침 | P1 | 인라인 메뉴 `xl:`부터, 1024~1279는 Drawer |
| 3 | UX | 360px + 매우 크게: 로고·상단바·Margin 카드·권한 표·버튼 넘침 | P1 | 로고 축소 CSS, 상단바 wrap, 카드 wrap, 표 래퍼 min-w-0, 버튼 줄바꿈 |
| 4 | 회의적 대표 | "AI 브리핑"이 규칙인데 AI처럼 보임 | P1 | 엔진마다 `규칙 · L2 추천 · 승인` 표기 + 모달에서 현재/향후 분리 |
| 5 | 직원 | 추천을 체크만 하면 "무시했는지 못 봤는지" 안 남음 | P1 | Action Lifecycle 보류/무시 + 사유 |
| 6 | 고객 | 문의 넣고 나면 상태를 알 길이 없음 | P0(전략) | `/inquiry/status` + statusLog 타임라인 |
| 7 | 심사자 | 정책환경·특허 언급 없거나 과장 위험 | P1 | Why AX 13·14 — 보유 확인서만, 특허 "없음" 명시, 보장 금지 문구 |
| 8 | 투자 | 개선율 숫자 요구 | — | 거부: BASELINE UNKNOWN 유지 (P0 회피) |
| 9 | QA | 테마 스윕에서 eyebrow가 accent라 오탐 | — | 테스트 셀렉터 수정 (제품 이상 없음) |
| 10 | 직원 | 구버전 테마 id 저장값이 남으면? | P1 | 매그레이션 맵(store + 초기 스크립트) + 테스트 |

P2 아이디어는 RECOMMENDATIONS.md로 이동.

## Red Team 2차 (v13, 다른 렌즈로 1회)
| # | 역할 | 발견 | 등급 | 조치 |
|---|---|---|---|---|
| 11 | 심사자 | "Baseline UNKNOWN"이라고만 쓰고 잡을 방법이 없음 — PREPARE NOW가 문서뿐 | P1 | Baseline 스냅샷 버튼 + Delivery Stage 게이트. DEMO 스냅샷은 "실증 아님"으로 남고 변화량은 PILOT 이상에서만 |
| 12 | QA | KPI "문의→견적 소요일"이 영원히 "—" | P1 | Project.stageLog(단계 진입 시각) 기록 → 실측. 파이프라인 상세에 단계 이력 |
| 13 | 대표 | 브라우저 지우면 다 날아감 | P1 | 전체 내보내기/가져오기(JSON, 형식 검증, 실패 시 무변경) + schemaVersion |
| 14 | 투자 | Unit Economics 질문에 답이 없음 | P1 | 8항목 측정 정의(값 없음). Industry SaaS 권고 안 함 유지 |
| 15 | 직원 | 튜토리얼이 체크박스 시절 설명 | P2→수정 | 5단계로 "추천은 처리돼야 끝난다" 추가 |
| 16 | 고객 | 같은 조건으로 또 문의하려면 처음부터 | P1 | "이 조건으로 다시 문의" → 초안 프리필 |
| 17 | UX | 오버레이 열고 뒤로가기 → 페이지는 바뀌는데 스크롤 잠금이 남을 위험 | P1 | popstate 시 즉시 닫기 + cleanup. 히스토리 push 방식은 Next 라우터 내비게이션을 abort시켜(ERR_ABORTED 재현) 폐기 |
| 18 | QA | Device Preview가 열리자마자 닫힘 (Overlay effect가 onClose 참조 변경마다 재실행) | P0(회귀) | onClose를 ref로, effect는 마운트 1회. 회귀 스위트가 잡아냄 |
| 19 | 심사자 | 인쇄 제출물에 KPI 상태가 없음 | P2→수정 | 인쇄 영역에 KPI 계약(단계·Baseline 상태)·Evidence Log 포함 |
| 20 | 성장 | 이벤트가 브라우저에만 | P2→수정 | sink adapter — env 있으면 sendBeacon, 없으면 no-op |

무한 루프 종료. 남은 P2는 RECOMMENDATIONS.md.

## v14 — 실측 확대 (100점 유지 · 회귀 0)
목표를 "새 화면"이 아니라 "아직 입력 지점이 없는 KPI"로 잡았다. v13 기준 5개 Money KPI 중 낙찰률은 결과 필드가 없어 영원히 "—", Margin 미달은 시드 원가만 보고 있었다.

| # | 목표 | 반영 | 검증 |
|---|---|---|---|
| 1 | 낙찰률 KPI "—" 제거 | 입찰 상태 진행 + 결과(낙찰/유찰/미참여) 기록, 미참여 분모 제외, Evidence BID, 낙찰→파이프라인 '승인' 프로젝트(Bridge 4) | 낙찰 1·유찰 1 → 50% · 새로고침 유지 · 파이프라인 반영 · Evidence BID 2건 |
| 2 | Margin 미달 KPI 실입력화 | 원가 7항목+견적금액 입력·수정 폼, "원가 미입력" 목록(문의·낙찰 유입) | 입력 후 목록 이탈 · 새로고침 Margin 40.0% 유지 · 수정 후 6.7% |
| 3 | 향후 확장 NEXT 1순위(설치 일정) 기본 반영 | `/ax/schedule` 월 캘린더 · 겹침 경고 · 지난 납기 · 30일 목록 — 기존 납기만 사용, 배차·장비는 향후 확장에 유지 | grid 7열 · 다음 달 이동 · 메뉴/⌘K 노출 · 360/768/1024 overflow 0 |
| 4 | Evidence Pack 재료 반출 | CSV 내보내기 + 클립보드 복사(KPI 현재값 포함) | 복사 토스트 · CSV 헤더/BID/kpi 표 |
| 5 | 알림 읽음 유실 | readAlerts를 store에 저장 | 모두 읽음 → 새로고침 후 0건 |
| 6 | 저장 형식 | schemaVersion 3 — bidStates·readAlerts 추가, 없으면 빈 값 | v2 저장값 로드 → doneActions·테마 마이그레이션 유지 |

Red Team 3차(짧게): QA — 설치 일정 360px에서 grid 항목이 `min-width:auto`로 679px 넘침 **P1 → 섹션 `min-w-0`로 수정**. QA — 헤드리스에서 하이드레이션 직후 단축키·튜토리얼 타이밍 오탐 3건 → 테스트를 "사람이 누르는 간격"으로 보정(제품 이상 없음). 대표 — "입찰 건을 새로 못 넣는다" → RECOMMENDATIONS(나라장터 수집과 함께).

`scratchpad/qa.mjs` **236/236 PASS** (v1~v14 누적).

## v15 — 운영 완결 (4시간 분량 · 100점 유지 · 회귀 0)
목표: "시드 위에 기록만 얹는" 구조에서 "사람이 직접 등록·체크·변경하는" 구조로. 시드는 고정하고 기록은 별도 키(schemaVersion 4).

| # | 목표 | 반영 | 검증 |
|---|---|---|---|
| 1 | 입찰을 새로 넣을 수 없음 | 새 입찰 등록 폼 · 발주기관 토큰으로 지명원 실적 매칭(유사실적 n건, RULE) · 기본 체크리스트 12항목 | 보령시 입력 → 유사실적 ≥1건 · 등록 후 5건 · 준비도 67% |
| 2 | 서류 체크가 저장되지 않음 | bidChecks 저장 → 준비도 = 확인 ÷ 전체 재계산(시드 포함) | 체크 → 75% · 시드 b4 44%→83% · 새로고침 유지 |
| 3 | 제작 발주가 시드뿐 | 새 발주 등록 · 상태 흐름 버튼 · 검수 토글 · 이력 | 등록 → 7건 · 발주 전→제작중 · 새로고침 유지 · 설치 일정 10-14 표시 |
| 4 | 납기를 바꿀 수 없고 이유가 안 남음 | 파이프라인 상세 납기 변경(사유 필수) · deadlineLog · Evidence SCHEDULE | 09-05→10-20 이력 · 대시보드 late- 할 일 제거 · Evidence 로그 |
| 5 | 일정 판단이 엔진에 없음 | Schedule Guard(RULE L2 MID) — 겹침·지난 납기·제작납기>납기 | 브리핑 5엔진 · 처리 상태 5 · 설정 매트릭스 5행 |
| 6 | 오늘 할 일이 시드 조건만 | 입찰 D-7 전부 · 지난 납기 · 원가 미입력 · 검수대기(실입력) | 낙찰 → "원가 입력" 할 일 · D-day 표기 |
| 7 | 고객이 예정일을 모름 | 문의 현황 프로젝트 단계 옆 예정 납기 | 렌더 확인(반응형 스윕) |

Red Team 4차(짧게): QA — 새 폼 3종 360px overflow 0. 대표 — "발주 상태를 잘못 눌렀다" → 되돌림은 RECOMMENDATIONS(사유 필수). 심사자 — "유사실적 매칭이 AI인가" → 규칙·건수로 표기, 근거 실적명 예시 노출.

`scratchpad/qa.mjs` **264/264 PASS** (v1~v15 누적).

## v16 — 테마 정리 · 메뉴 색 체계 · 폰 우선순위 (회귀 0)
사용자 요청(테마 2종 삭제 · 목차별 톤 색)에 UI/UX 감사 3건을 붙였다.

| # | 목표 | 반영 | 검증 |
|---|---|---|---|
| 1 | 안 쓰는 테마가 선택지만 늘림 | Burgundy Slate·Plum Indigo 삭제 → 7종. 저장값은 shine / navy-blue로 이동(store + 첫 페인트 스크립트) | 4개 옛 id 모두 마이그레이션 · 삭제 블록 잔존 0 · 7종 셸 상이 · 7×5 스윕 |
| 2 | 메뉴 아이콘 색이 항목마다 제각각 | 목차 4개 = 색 4개, 항목은 톤만(`--mg-*`, MenuIcon이 배경에 맞춰 톤 계산) | 목차 안 hue 편차 ≤ 25° · 톤 차이 ≥ 0.06 · 업무 목차 3색 상이 · 시스템 무채색 |
| 3 | 메뉴가 길어 지금 목차를 놓침 | 그룹 머리말 sticky + 목차 색 점 | position: sticky |
| 4 | 폰에서 '오늘 할 일'이 화면 두 개 아래 | KPI 폰 2열(`.kpi-grid`), order로 할 일 먼저(데스크톱 순서 유지) | 폰 todo < KPI · KPI 2열 · 데스크톱은 KPI 먼저 |
| 5 | 폰에서 할 일 제목이 잘려 무슨 일인지 모름 | 제목 truncate 제거, 처리 버튼은 아랫줄 | text-overflow ≠ ellipsis · 가로 overflow 0 |

Red Team 5차(짧게): QA — 시스템 목차 슬레이트가 '오늘' 파랑과 hue가 겹쳐 목차 구분이 사라짐 **P1 → 무채색으로 분리**(테스트를 느슨하게 하지 않고 디자인을 고침). 대표 — "테마를 쓰고 있었는데 사라지면?" → 자동 이동 + 설정 화면에 한 줄 고지.

`scratchpad/qa.mjs` **281/281 PASS** (v1~v16 누적).

## v17 — 모바일 최우선 감사 (회귀 0)
눈이 아니라 수치로: 18라우트 × 360/390을 헤드리스로 열어 다섯 기준을 쟀고, 같은 검사를 QA 가드로 남겼다.

| 기준 | 감사 전 | 조치 | 감사 후 |
|---|---:|---|---:|
| 가로 넘침 | 1 라우트(포트폴리오 상세 454px) | grid 항목 `min-w-0` | 0 |
| 36px 미만 터치 목표 | 화면당 최대 25개 | 전역 44px 규칙 + `.tap-pad` + 스위치 재구성 + 대시보드 링크 | 0 |
| 11.5px 미만 글자 | 10곳(9px 배지) | 0.625rem(12px)로 상향 | 0 |
| 이름 없는 버튼 | 1(설정 Motion 스위치) | aria-label | 0 |
| 하단 바 가림 | 0(측정 보정 후) | safe-area 여백 추가 | 0 |

추가 UX: 제작 발주 표 → 폰 카드 목록(6건 카드, 표 숨김 검증) · DemoBar 폰 축소(문의 폼 버튼과 겹침 0 검증) · 문의 위저드 5단계 터치 완주 → 문의 현황 반영 검증.

`scratchpad/qa.mjs` **298/298 PASS** (v1~v17 누적).

## v18 — 현장 모바일 + 테스트 자산 리포 편입 (회귀 0)
**사고와 대응**: 컨테이너 재시작으로 스크래치패드의 QA 스위트(298건)가 사라졌다. 리포에 `qa/qa.mjs`로 재구축·편입했고(`npm run qa`), v14~v17 블록은 세션 기록에서 원문 복구, v1~v13은 다시 썼다. 또 시드 납기가 고정 날짜라 11월에는 "전부 지남"이 되어 7건이 깨졌다 → 시드를 오늘 기준 상대 날짜로, 테스트는 시계 고정(2026-09-15)으로.

| # | 목표 | 반영 | 검증 |
|---|---|---|---|
| 1 | 테스트가 리포 밖에 있음 | `qa/qa.mjs` + `npm run qa`/`qa:full` + 브라우저 자동 탐색 | 전체 스위트 228/228 |
| 2 | 데모 데이터가 날짜에 썩음 | `rel()` 상대 날짜 | 2027-03-01 시계에서 D-11·이번 달 일정 유지 |
| 3 | 폰 달력은 점만 보임 | 날짜 탭 패널 · 주간 아젠다(폰 기본) · 키보드(←→↑↓ Home End, 달 넘김 포커스) | 9.18 탭 → 패널 · ArrowRight/Down · 10월로 넘어감 · 주 7일 · 다음 주 +7 |
| 4 | 알림이 리스크·문의뿐 | 6규칙(지난 납기·검수 대기·제작 납기 지남·입찰 D-3 추가) | 하남시의회 납기 지남 · 빛나라사인 검수 대기 · 읽음 유지 |
| 5 | 폰에서 오른쪽 서랍이 좁고 포커스가 샘 | 바텀시트 + 쓸어내려 닫기 + 포커스 트랩 + 첫 포커스 | 시트 폭·위치 · 터치 스와이프 닫힘 · Tab 30회 내부 유지 · 첫 포커스 내부 |
| 6 | 현장에서 주소 입력 | PWA manifest·아이콘·설치 카드 | manifest 200·icons 3·display standalone · 아이콘 4종 200 |
| 7 | 폰 키보드 | 문의 폼 type=tel·autocomplete | 속성 검증 |
| 8 | 360+XL 문의 연락 카드 454px 넘침(스윕에서 발견) | grid 항목 `min-w-0` | 360+XL 5라우트 넘침 0 |

`qa/qa.mjs` **228/228 PASS** (v1~v18).

## v19 — PILOT 착수 키트: 실데이터 온보딩 (회귀 0)
**목표**: PROJECT_SPEC의 PILOT 전환 조건(실제 프로젝트 5건 입력 + 4주 운영)을 앱 안에서 끝까지 할 수 있게. 새 데이터 입력 경로 3개 + 시드 숨김 + 준비도 계산.

| # | 막혀 있던 것 | 반영 | 검증 |
|---|---|---|---|
| 1 | 프로젝트를 직접 만들 수 없음 | 새 프로젝트 등록(폰 바텀시트) · `?new=1` 딥링크 · 정보 수정 | 빈 제출 aria-invalid · 저장값(owner·budget·stageLog) · 폰 시트 폭/위치 · 넘침 0 |
| 2 | '미배정' 담당자를 바꿀 UI 없음 | 빠른 배정 패널 · 오늘 할 일 '담당자 배정' 규칙 | 배정 → 패널·할 일 사라짐 |
| 3 | 1인당 KPI가 3명 고정 | 설정 > 팀 목록 → KPI 분모·담당자 선택지 | 8÷3=2.7 → 팀 4명 8÷4=2.0 |
| 4 | 엑셀 목록을 넣을 길 없음 | CSV 가져오기(미리보기 ✓/!/✕ · 중복 건너뜀) | 한글 머리글 · BOM · 따옴표 금액 · 날짜 3형식 · 모르는 단계/담당자 경고 · 숫자 아닌 금액 거부 · 재가져오기 0건 |
| 5 | 한글 엑셀 현실(EUC-KR · 셀 복사=탭) | 인코딩·구분자 자동 감지 · 4,500만/1.2억 · '제작 중'/'시공' · 상/중/하 | EUC-KR 바이트 파일 → 한글 정상 · 탭 붙여넣기 → 45,000,000 · 단위 테스트 48건 |
| 6 | 시드를 숨길 수 없음 | 데이터 모드 '실데이터만'(숨김, 삭제 아님) | 파이프라인·제작·입찰·일정·알림에서 시드 0 · 다시 켜면 총 15건 복귀 |
| 7 | 빈 데이터에서 -Infinity · 0.0% · 지어낸 추이 | 빈 상태 7곳 · 입찰 Math.max 가드 · 스파크라인 숨김 · 파트너 표 계산값 | 9라우트 NaN/Infinity 0 · 390px 넘침 0 |
| 8 | 원가 없는 건을 원가 0으로 계산 → Margin 100% | 원가 입력 건만으로 계산 · 없으면 "—" | "원가 입력 1/6건 기준" · 빈 상태 "—" |
| 9 | PILOT 시작 절차 없음 | 마법사(백업 → 시드 처리 → 팀 → 시작) · 준비도 7관문 | 백업 다운로드 · 기본=숨기기 · 지우기는 확인 후 · 시작 → PILOT·시작 시각·등록 폼 |
| 10 | 증빙에 시연 기록 섞임 | PILOT 시작 이후만 집계 | pilot-cut 안내 |
| 11 | 폰 문의 화면 DemoBar가 선택 버튼을 가림(새 Chromium에서 발견) | 폰 `/inquiry`에서 DemoBar 숨김 | 홈에서는 알약 유지(≤120px) |
| 12 | 360+XL 대시보드 파트너 표 381px 넘침(스윕에서 발견) | `table-fixed` + 이름 말줄임 | 360+XL 넘침 0 |

마이그레이션: v4 저장값 → schemaVersion 5, 기존 값 유지 + team(기본 3명)·dataMode(demo)·pilotStartedAt(null). Demo Reset은 시연 상태로 되돌린다.

`qa/qa.mjs` **290/290 PASS** (v1~v19) · `qa/csv.unit.mjs` **48/48 PASS**.

## v20 — 4주 운영 키트: 데이터 안전 · 실수 복구 · 프로젝트 기록 (회귀 0)
**목표**: 3명이 4주 동안 매일 쓴다고 가정하고, 데이터를 잃거나 되돌릴 수 없거나 사실과 다르게 보이는 지점을 없앤다.

| # | 문제 (고치기 전 코드에서 확인) | 반영 | 검증 |
|---|---|---|---|
| 1 | **P0** 두 탭이 서로 통째로 덮어씀 | 다른 탭 변경 따라가기 · 동시 변경은 합치기 | 두 탭 교차 등록 · 잠든 탭 · 첫 저장 경합(고치기 전 빌드에서는 실패함을 확인) |
| 2 | **P0** 저장 실패가 조용히 무시됨 | 배너 + 즉시 백업 | setItem 강제 실패 → 배너 → 백업 파일에 미저장 건 포함 → 회복 시 자동 해제 |
| 3 | **P0** 깨진 저장값을 시드로 덮어씀 | 원문을 복구 사본으로 | 잘린 JSON → 안내 · 원문 보존 |
| 4 | **P0** 실데이터 중 Demo Reset 한 번에 전부 삭제 | 확인 + 복구 사본 | 취소 시 유지 · 승인 후 '이 상태로'로 복원 |
| 5 | 단계·발주·입찰·CSV 오조작을 되돌릴 수 없음 | 토스트 되돌리기(Ctrl+Z) · 단계 이동 · 보관함 | 흔적 없는 복원 · 뒤로 갈 때 사유 필수 · 손댄 행은 남김 |
| 6 | **P1** 완료 증빙 4종이 무조건 ✓ | 확인한 것만 체크 · 집계도 실제 체크 수 | 새 완료 건 0/4 → 체크 시 1 |
| 7 | **P1** 제출용 인쇄물에 시연 프로젝트 포함 | 인쇄에서 제외 | 화면에는 있고 인쇄 영역에는 없음 |
| 8 | **P1** '1.2억' → 12원 | CSV와 같은 해석기 · 못 읽으면 저장 거부 | 프로젝트·입찰·발주·원가 입력 |
| 9 | **P1** 오전 9시 전 날짜가 어제 | 기기 시간대 날짜 | 서울 08:05에 발주 → 당일 |
| 10 | 완료한 할 일이 영원히 완료 | 다음 날 조건이 그대로면 다시 | 시계 하루 이동 |
| 11 | 직원 역할에 금액 노출(목록·상세·할 일·브리핑) | 역할 규칙 적용 | 네 화면 확인 |
| 12 | 통화·현장 내용이 남을 곳 없음 | 기록 + 통합 타임라인 · 연락처 바로 전화 | tel: 링크 · 작성자 · 시간순 |
| 13 | 의미색 글자 대비 2.4~3.9:1 | `--ink-*` 5:1 이상 | 계산값 |
| 14 | 폰 상단바가 두 줄(108px) | 한 줄(69px) | 360·390 실측 |

테스트 실행기: 블록마다 브라우저를 띄워 동시에 돌린다(`qa/run.mjs`). 약 7분 → 84초, 검사 내용은 그대로. 한 줄로 돌리려면 `npm run qa:serial`.

`npm run qa` **369/369 PASS** (v1~v20) · `npm run qa:unit` **102/102 PASS** (CSV 54 · 핵심 규칙 48).

## Known Issues
- 지명원 실적 337건의 연도는 페이지 단위 기간으로만 표기(원문 레이아웃 한계).
- KPI "문의→견적 소요일"은 v13부터 stageLog로 실측 — 시드 프로젝트는 이력이 없어 새로 진행한 건부터 집계.
- 문의 현황은 같은 브라우저에서만 조회(로그인·인증 NOT BUILDING).
- 입찰 직접 등록은 v15부터 가능. 나라장터 자동 수집은 Preview.
- 발주·입찰 상태는 토스트가 떠 있는 7초 안에만 되돌릴 수 있다. 그 뒤에는 입찰 결과만 다시 입력 가능.
- 설치 일정의 "지난 납기"는 시드 납기가 오늘보다 앞이면 그대로 잡힌다(DEMO 데이터 특성, 계산은 정직).
- `<a download>`(CSV 샘플)는 일부 임베디드 미리보기 환경에서 차단될 수 있음.
- PWA 설치 가능 여부는 브라우저 정책에 따름(Chrome/Edge는 설치 버튼, iOS는 공유 메뉴). 오프라인 캐시 없음.
- CSV는 .csv/붙여넣기만 받는다(.xlsx 직접 읽기 없음). 엑셀 일련번호 날짜(46346 등)는 v20부터 읽는다.
- 실데이터 모드의 발주·입찰은 사람이 등록한 것만 보인다. 시드 프로젝트에 걸린 기존 발주는 숨겨진다.
