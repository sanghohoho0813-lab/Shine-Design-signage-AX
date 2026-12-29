# PROJECT_STATE

기준: Unified v3.0 (2026-09-02). 현재 Stage **DEMO** (설정 > PILOT 시작하기로 전환. v19부터 실데이터 입력·시드 숨김·준비도 계산이 앱 안에 있음). Score A **100** / Score B **100** / P0 **0** (QA_REPORT.md). 100점은 설계·구조 품질이며 실제 ROI는 PILOT 이후.

## STRATEGIC GATES (v3.0 §22)
| Gate | 상태 | 근거 |
|---|---|---|
| PRIMARY CONSTRAINT STATUS | **LOCKED** | PROJECT_SPEC — 견적·승인 대기 / 원가 누락 / 문의 누락. 핵심기능 6/9 직결 |
| MONEY KPI / BASELINE STATUS | **DEFINED · BASELINE UNKNOWN · 5/5 측정 가능** | `lib/kpi.ts` 5개 — v14부터 낙찰률(입찰 결과)·Margin 미달(원가 실입력)까지 입력 지점 있음. Baseline 스냅샷, DEMO에서는 변화량 숨김 |
| DATA FOUNDATION | **SSOT 정의됨 · 백업 가능 · 입력 지점 10곳 · 실데이터 모드** | `lib/dictionary.ts` 10 Entity · schemaVersion 9 · 탭 동기화·복구 사본·백업 알림(v20) · 문의/원가/입찰 등록·체크·결과/발주 등록·상태/납기 변경 + **프로젝트 직접 등록·정보 수정·CSV 가져오기(v19)** · 시드 숨김(삭제 아님) · 내보내기/가져오기 |
| AI / LOGIC STATUS | **RULE ×5 · LLM 0** | `lib/ai.ts` Method Matrix(+Schedule Guard) · L2 · 오류비용 · 승인 · AI Ready 모달 |
| PROOF STATUS | **PREPARE NOW → PILOT 착수 가능** | Evidence Log 7 type(+BID·SCHEDULE) · CSV/복사 · Action Lifecycle · Baseline 스냅샷 · 인쇄 Evidence Pack · Event 21종 + sink · **PILOT 준비도 7관문 · PILOT 시작 이후만 집계(v19)** |
| ADOPTION READINESS | **준비됨 · 온보딩 경로 있음** | AX Owner 필드 · 팀 목록(1인당 KPI 분모) · 담당자 빠른 배정 · PILOT 시작 마법사(백업 → 시드 처리 → 팀 → 시작) |
| RISK / GOVERNANCE | **정리됨** | Inquiry 민감도 높음/1년 · HIGH 오류비용 사람 승인 · Provenance 전 화면 |
| PLATFORM READINESS | **LOW (2/5)** | Industry SaaS 권고 안 함 · 고객 Portal = 내 문의 현황 수준 |
| EVIDENCE STATUS | **구조 완료 · 값 없음** | 12주 Pack 재료 준비. Demo 값 미사용 |
| RED TEAM FINDINGS | **2회 실행 · 20건 조치** | QA_REPORT.md 표 (1차 10 · 2차 10) |

## 데이터 출처
- 「(주)샤인디자인 지명원_2026」 — `lib/company.ts` / `lib/records.ts` (337건)
- 사업자등록증 · 실제 현장 사진 47장

## v24 — 현장 사진 · 사진대지 · 사진까지 백업 (최신)
- **올리기**: 프로젝트에서 한 번에 여러 장 · 종류 자동 선택 · 1600px로 줄이고 위치정보 제거 · 되돌리기 ✅
- **보기**: 좌우로 넘기기 · 설명·종류 바로 고치기 · 원본 저장 ✅
- **사진대지**: 준공 사진부터 골라 A4 2·4·6컷 인쇄/PDF, 증빙 화면에서 바로 열기 ✅
- **안전**: 사진까지 zip 백업·되살리기·합치기, 깨진 zip 거절, 지운 파일은 하루 뒤, 완전 삭제는 즉시 ✅
- schemaVersion 9 (Project.photos · deletedPhotos) · QA 546/546 · 단위 210/210 ✅

## v23 — 견적서 작성 · 인쇄/PDF · 보냄 기록
- **`/ax/quotes/sheet`** 품목·할인·부가세·조건 → A4 견적서(한글 금액·직인) → 인쇄/PDF → '보냄' 기록 → 수정본(2차) ✅
- **빨리 쓰기**: 지난 견적 불러오기 · 엑셀 표 붙여넣기 · 지난 단가(보낸 견적에서만) · 자동 저장 ✅
- **챙기기**: 견적서 현황판(안 쓴 것 → 쓰는 중 → 답 기다림) · 할 일(5일째 답 없음, 2일째 초안, 유효기간 지남) · 주간 점검 연동 ✅
- **KPI**: '문의 → 견적 제출 소요일'이 단계 클릭이 아니라 실제 보낸 날을 잰다 · 놓친 문의는 전환율 분모에 남는다 ✅
- schemaVersion 8 (Project.quotes · deletedQuotes) · 직인은 이 기기에만 · QA 507/507 · 단위 190/190 ✅

## v22 — 실사용 규모 · 접근성 · 코드 리뷰 21건
- **찾기**: 초성·메모·전화번호·담당자 검색, 담당자 필터(화면을 옮겨도 유지), 완료 접기, 할 일 급한 순 8건 + 담당만 보기 ✅
- **접근성**: 글자색/면색 토큰 분리, 7테마 × 20화면 대비 위반 0, axe 0, 기기 '동작 줄이기' 따름 — QA에 상시 포함 ✅
- **코드 리뷰**: v20~v22 변경분 재검토 21건 발견·수정, 각각 재현 테스트 추가 ✅
- QA 437/437 · 단위 140/140 · 회귀 0 ✅

## v21 — 주간 점검 · 팀 데이터 합치기
- **`/ax/weekly`** 먼저 볼 것 → 앞으로 7일 → 담당자별 → 결정 저장 → 카톡 공유. 새 입력은 한 칸 ✅
- **4주 조건** 날짜 28일 → 28일 + 기록이 있는 주 4주 ✅
- **사용 근거** 쓴 날 · 할 일 확인률(30% 기준) · 문의 첫 응대 시간 · 기록한 사람 · ADOPTION 증빙 ✅
- **주별 흐름** PILOT 이후 점검만, Baseline과 나란히(개선율 계산 안 함) ✅
- **팀 데이터 합치기** 다른 기기에서 내보낸 파일을 미리보기 후 합침 · 필드별로 마지막에 고친 쪽 · 같은 이름 중복 알림 ✅
- schemaVersion 7 (weeklyReviews) · QA 398/398 · 단위 118/118 ✅

## v20 — 4주 운영 키트: 데이터 안전 · 실수 복구 · 기록
- **저장**: 형식을 `lib/state.ts` 하나로 · 탭 간 동기화 · 동시 변경 합치기 · 저장 실패 배너 · 손상 원문 보존 · 복구 사본 3개 · 7일 백업 알림 ✅
- **되돌리기**: 토스트(7초, Ctrl+Z) · 단계 바로 이동/되돌리기(사유) · 보관함 · CSV 묶음 되돌리기 · 발주·입찰 지우기 ✅
- **기록**: 메모·통화·현장·회의 + 단계·납기·금액·발주 통합 타임라인 · 발주처 연락처 바로 전화 · 작성자 ✅
- **할 일**: 규칙을 `lib/todo.ts`로 분리 · 멈춘 프로젝트(7일) · 완료 증빙 · 백업 · 다음 날 재노출 · 해당 프로젝트로 바로 열기 ✅
- **정직성**: 완료 증빙은 체크한 것만 · 인쇄물에서 시연 건 제외 · 직원 역할 금액 숨김 · 근거 없는 문구 제거 ✅
- schemaVersion 6 (actionLog · me · lastBackupAt · deletedIds + Project 기록·연락처·보관·증빙) ✅
- QA 369/369 · 단위 102/102 · 회귀 0 ✅

## v19 — PILOT 착수 키트: 실데이터 온보딩
- **프로젝트 직접 등록·정보 수정·빠른 담당자 배정**: 필수 2칸(발주처·사업명), 폰 바텀시트, `/ax/pipeline?new=1` ✅
- **CSV 가져오기**: 미리보기 후 적용 · 중복 건너뜀 · 한글 엑셀 EUC-KR / 셀 복사(탭) 자동 감지 · 4,500만·1.2억·2026. 11. 20.·'제작 중' 읽기 ✅
- **팀 목록**: 담당자 선택지 = 1인당 KPI 분모 ✅
- **데이터 모드 '실데이터만'**: 시드 숨김(삭제 아님) · 빈 상태 7곳 · 지어낸 추이·파트너 통계 제거 ✅
- **PILOT 시작 마법사 + 준비도 7관문**: 대시보드·설정에 표시, 관문마다 '하러 가기' ✅
- **정직성**: Margin은 원가 입력 건만으로 계산("원가 입력 n/m건 기준", 없으면 —) · 증빙은 PILOT 시작 이후만 · 출처 칩 '실데이터' ✅
- schemaVersion 5 (team · dataMode · pilotStartedAt 추가, 기존 값 유지) ✅
- QA 290/290 · CSV 단위 48/48 · 회귀 0 ✅

**다음 한 걸음 (사람이 할 일)**: 설정 > PILOT 시작하기 → 지금 진행 중인 실제 프로젝트 5건을 등록(또는 엑셀 CSV) → 담당자·원가 채우기 → 증빙에서 Baseline 스냅샷 → 4주 운영.

## v18 — 현장 모바일 + 테스트 자산 리포 편입
- **QA 스위트 리포 편입** `qa/qa.mjs` · `npm run qa` / `qa:full` · 시계 고정(2026-09-15) · 브라우저 자동 탐색 — 스크래치패드 유실 사고 재발 방지 ✅
- **시드 날짜 상대화** `lib/data.ts rel()` — 오늘 기준 간격 유지, 반년 뒤 시계로도 같은 시나리오 검증 ✅
- **설치 일정** 날짜 탭 → 그날 패널 · 주간 아젠다(폰 기본) · 화살표/Home/End 키보드 이동 ✅
- **알림 규칙 6종** 리스크 · 지난 납기 · 검수 대기 · 제작 납기 지남 · 입찰 마감 D-3 · 신규 문의 (읽음 유지) ✅
- **Overlay** 폰 바텀시트(손잡이·쓸어내려 닫기) · 포커스 트랩 · 첫 포커스 ✅
- **PWA** manifest · 아이콘 4종 · 설정 '앱으로 설치' 카드(beforeinstallprompt / iOS 안내) — 오프라인 캐시 없음(명시) ✅
- 문의 폼 type=tel·autocomplete·enterKeyHint · 폰 상단바 시계 초 제거 · 문의 연락 카드 360+XL 넘침 수정 ✅
- QA 228/228 · 회귀 0 ✅

## v17 — 모바일 최우선 감사·수정 + 상시 가드
- **자동 감사** 18라우트 × 360/390: 가로 넘침 · 36px 미만 터치 · 11.5px 미만 글자 · 이름 없는 버튼 · 하단 바 가림 → 전부 0 ✅ (QA 가드로 편입)
- 포트폴리오 상세 이전/다음 카드 454px 넘침(P0) 수정 ✅
- **터치 목표 44px** 전역 규칙(`button.tap`·radio·tab·switch) + 인라인 링크 `.tap-pad` ✅ · 배지 글자 최소 12px ✅
- **제작 발주** 폰에서 카드 목록(표는 sm부터) ✅ · **DemoBar** 폰에서 "AX →" 알약로 축소(폼 버튼 가림 해소) ✅
- 설정 Motion 스위치 접근 가능한 이름 · 44px ✅ · AX 본문 하단 safe-area 여백 ✅
- 폰 실제 조작 테스트: 발주 카드 상태 처리 · 문의 5단계 터치 완주 · 문의 현황 반영 ✅
- QA 298/298 · 회귀 0 ✅

## v16 — 테마 정리 · 메뉴 색 체계 · 폰 우선순위
- **Theme 7종** — Burgundy Slate·Plum Indigo 삭제. 저장값은 가장 가까운 테마로 자동 이동(store + 첫 페인트 스크립트 동일 맵) ✅
- **메뉴 색 = 목차 색** — 목차 4개에 색 하나씩, 항목은 톤만 다르게(`--mg-*` + `MenuIcon` 톤 계산). 시스템 목차는 무채색 ✅
- 사이드바 그룹 머리말 sticky + 목차 색 점 ✅
- **폰 대시보드** — KPI 2열, '오늘 할 일'을 KPI보다 먼저, 할 일 제목 잘림 제거(데스크톱 순서는 그대로) ✅
- QA 281/281 · 회귀 0 ✅

## v15 — 운영 완결
- **입찰 직접 등록** + 발주기관 토큰으로 지명원 실적 매칭(유사실적 n건 · RULE) · **서류 체크 저장** → 준비도 = 확인 ÷ 전체로 재계산(시드도 체크하면 재계산) ✅
- **제작 발주 실입력** 새 발주 등록(프로젝트·파트너·품목·납기·제작비) · 상태 흐름(발주 전→제작중→검수대기→완료→설치대기) · 검수 토글 · 이력 → 설치 일정·오늘 할 일·브리핑에 반영 ✅
- **납기 변경 + 사유** 파이프라인 상세에서 변경, deadlineLog 이력 · Evidence SCHEDULE ✅
- **Schedule Guard** 5번째 규칙 엔진(겹침·지난 납기·제작납기>프로젝트납기) · 설정 AI 매트릭스 5행 ✅
- **오늘 할 일 확장** 입찰 마감 D-7 전부 · 지난 납기(late-) · 원가 미입력(cost-) · 검수대기(실입력 기준) ✅
- 고객 문의 현황에 예정 납기 표시 · 인쇄 Evidence Pack에 입찰 결과 표 ✅
- QA 264/264 · 회귀 0 ✅

## v14 — 실측 확대
- **입찰 결과 기록** 발굴→검토→준비→제출→결과대기 진행 + 낙찰/유찰/미참여(메모) → **낙찰률 KPI 실측**(미참여는 분모 제외) · Evidence BID · 낙찰은 파이프라인 '승인' 프로젝트로(Bridge 4) ✅
- **원가 실입력** 견적·원가 관리에서 7항목+견적금액 입력·수정, "원가 미입력" 목록(문의·낙찰 유입 건) → Margin 미달 KPI가 실입력 기준 ✅
- **설치 일정** `/ax/schedule` 월 캘린더(납기·제작 납기), 겹침 경고, 지난 납기, 30일 목록 — 새 데이터 없이 기존 날짜만 사용 ✅
- Evidence Log **CSV 내보내기 + 복사**(KPI 현재값 포함) · 알림 읽음 상태 저장 · schemaVersion 3(추가 필드만) ✅
- QA 236/236 · 회귀 0 · 신규 P1 1건(설치 일정 360px overflow) 수정 ✅

## v13 — 100점 마감
- **Delivery Stage** DEMO/PILOT/PRODUCTION 선언 (설정>데모, confirm) — 상단 배지·DemoBar·Provenance가 따라감 ✅
- **Baseline 스냅샷** (증빙) — DEMO 스냅샷은 "실증 아님", PILOT 이상에서만 Baseline 대비 라벨 ✅
- **stageLog** — 단계 진입 시각 → 문의→견적 소요일 실측, 파이프라인 상세 단계 이력 ✅
- **백업·이관** — 전체 JSON 내보내기/가져오기(검증, 실패 시 무변경), schemaVersion 2, 쌓인 데이터 카운터 ✅
- Why AX §04 Constraint→Feature 맵, §15 Unit Economics 8항목 ✅
- 재문의 프리필 · Tutorial 5단계 · 시연 11단계(문의 현황) · 인쇄물에 KPI·Evidence Log ✅
- Overlay 포커스 복귀 + 뒤로가기 cleanup · Analytics sink adapter + `.env.example` ✅

## v12 — Unified v3.0 반영
- **Canonical Theme** (`lib/store.tsx`, `app/globals.css`) — 6토큰 + highlight/on-accent, neutral·semantic 별칭. 구버전 id 자동 마이그레이션(store + 초기 스크립트). 잔존색 스윕 통과 ✅ (v16에서 7종으로 정리)
- **Action Lifecycle** — 추천됨→확인→실행중→완료 / 보류 / 무시(사유). `doneActions` → `actionStates` 마이그레이션, 새로고침 유지 ✅
- **Closed Loop 완성** — `/inquiry/status` 내 문의 현황: AX 상태 변경 → 고객 화면 즉시 반영, statusLog 타임라인 ✅
- **Settings 6섹션** — 화면(테마×6도트) · 사용자/권한(매트릭스·AX Owner) · 데모(Stage) · 데이터(SSOT·CSV·이벤트) · AI(Matrix) · 기술자산(정직) ✅
- **AI Ready 모달**(16.3) + 엔진별 Method·Level·승인 표기 ✅ · **Provenance 칩** 전 AX 화면 ✅
- **증빙** — Money KPI 계약(BASELINE UNKNOWN) + Evidence Log ✅ · **Why AX 15섹션**(정책환경·기술자산·KPI) ✅
- **Event 레이어** 12종 · **최근 본 프로젝트** ✅
- 반응형 8폭×9라우트 + 360/XL overflow 0 (P0 1건·P1 2건 수정) ✅
- Handoff: PROJECT_SPEC(U-6 잠금) · QA_REPORT · RECOMMENDATIONS · EVIDENCE_PLAN · DATA_DICTIONARY ✅

## v11 향후 확장 · v10 지명원 · v9 메뉴 분류 · v8 전환 연출 — 유지 (DECISIONS.md)

## BUSINESS AX
- 10 모듈 + 향후 확장 9(접힘) · 메뉴 4그룹(목차별 톤 색) · Role 3 · Tutorial 5 · Presentation 11 · Theme 7 · 규칙 엔진 5 ✅

## CUSTOMER FRONT
- 홈 / 회사소개 / 사업분야(+카탈로그 48 +확장 10) / 포트폴리오(21 + 실적 337 + 최근 본) / 프로세스 / 문의(5단계) / **문의 현황** ✅ · 404 없음 ✅

## DATA BRIDGE
- Bridge 1: 문의 → 파이프라인 '문의' + 오늘 할 일 + 알림 ✅
- Bridge 2: 완료 → 증빙 + 고객 홈 ✅
- **Bridge 3 (v12)**: AX 응대 상태 → 고객 '내 문의 현황' ✅
- **Bridge 4 (v14)**: 입찰 낙찰 → 파이프라인 '승인' 프로젝트 → 원가 미입력 목록 ✅

## QA
- 헤드리스 인수 테스트 **228/228 PASS** (`qa/qa.mjs`, `npm run qa`, v1~v18) — 모바일 가드 18×2 라우트 · 시계 고정

## USER ACTION QUEUE
- (선택) Vercel 재배포
- (선택) PILOT 진입: 실제 진행 프로젝트 5건 · 진행 중 입찰 등록 · 발주 등록 · 원가 실입력 → 4주 Baseline 측정
- (선택) Supabase 연결 — SSOT 표 그대로 · RLS = 권한 매트릭스
- (선택) 지명원 현장 사진 추출 → 포트폴리오 확대

## KNOWN ISSUES
- PWA는 '설치'까지 — 오프라인 캐시(서비스 워커)는 없음. 네트워크가 끊기면 새 화면은 열리지 않는다.
- 지명원 실적 연도는 페이지 단위 기간 표기 (원문 레이아웃 한계)
- 시드 프로젝트에는 stageLog가 없어 '문의→견적 소요일'은 새로 진행한 건부터 집계
- 문의 현황은 같은 브라우저 조회(로그인 NOT BUILDING)
