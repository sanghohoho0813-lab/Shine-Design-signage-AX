# DATA_DICTIONARY — SSOT (Unified v3.0 §5.1)

소스: `lib/dictionary.ts` (설정 > 데이터 화면과 동일). 필드 상세는 코드가 기준이며 이 문서는 요약이다.

| Entity | System of Record (Demo → Next) | 입력 주체 | 업데이트 | 민감도 | 보관 | AI |
|---|---|---|---|---|---|---|
| Inquiry 고객 문의 | localStorage `shine-ax-state-v1.inquiries` → Supabase `inquiries` | 고객(양식) | AX 담당자 axStatus | 높음 | 상담 종료 후 1년 | 집계만 |
| Project 프로젝트 | localStorage `projects` → Supabase `projects` | AX 담당자(직접 등록·CSV 가져오기, v19) · 브릿지(문의·낙찰) | 단계 진행 · 원가 · 정보 수정 · 담당자 배정 | 보통 | 영구 | 가능 |
| ProductionOrder 제작 발주 | `lib/data.ts` 시드 → Supabase `production_orders` | AX 담당자 | 상태 5종 | 보통 | 프로젝트와 동일 | 가능 |
| Bid 입찰 | `lib/data.ts` 시드 + localStorage `customBids`(직접 등록) · `bidChecks`(서류 체크) · `bidStates`(상태·결과·이력) → Supabase `bids` + 나라장터(NEXT) | AX 담당자 | 등록 · 서류 체크 · 상태 · 결과 | 보통 | 영구 | 가능 (유사실적 건수 RULE) |
| Action 추천 Action | localStorage `actionStates` → Supabase `actions` | 시스템(생성)·사람(상태) | todo→confirmed→doing→done / hold / skip(reason) | 낮음 | 영구 | 가능 |
| Evidence 증빙 | 파생(Project 완료 + Action + Inquiry) → Supabase `evidence` (append-only) | 시스템 | 추가만 | 보통 | 영구 | 가능 |
| Record 수행 실적 | `lib/records.ts` (337건) → Supabase `records` | 회사 | 연 1회 | 낮음 | 영구 | 가능 |
| Event 행동 이벤트 | localStorage `shine-ax-events-v1` (200) → GA4/PostHog/Supabase | 시스템 | 추가만 | 낮음 | 90일 | 집계만 |

## 저장 키 (브라우저)
- `shine-ax-state-v1` — theme / fontScale / role / reducedMotion / projects / inquiries / actionStates / doneActions(호환) / axOwner / updatedAt / baselines / deliveryStage / bidStates / readAlerts / customBids / bidChecks / customOrders / orderStates / deadlineLog / **team · dataMode · pilotStartedAt (v19)** / schemaVersion(5)
- `shine-ax-events-v1` — 행동 이벤트 링 버퍼
- `shine-recent-works` — 최근 본 포트폴리오 id
- `shine-ax-tutorial-seen`, `shine-inquiry-draft` — 튜토리얼·문의 초안

## 마이그레이션 규칙
- 저장 키는 바꾸지 않는다. 필드는 더하기만 한다.
- 테마 id: `navy→navy-gold`, `teal→deep-teal`, `forest→forest-sage`, `copper→steel-platinum`, `burgundy·burgundy-slate→shine`, `indigo·plum-indigo→navy-blue` (store + pre-hydration script 동시 적용)
- `doneActions[]` → `actionStates{id: done}` 자동 변환, `doneActions`는 파생값으로 계속 저장
- schemaVersion 4 → 5 (v19): `team`(없으면 권유진·박실장·이팀장), `dataMode`(없으면 `demo`), `pilotStartedAt`(없으면 null). 기존 필드는 그대로.
- `dataMode: "real"`은 시드를 **숨기기만** 한다. 시드 판별: 시드 프로젝트 id와 시드 입찰에서 전환된 `pb-b<n>`. 사람이 만든 id는 `pc-`(직접·CSV), `pi-`(문의), `pb-bc…`(직접 등록 입찰의 낙찰).

## CSV 형식
설정 > 데이터 > CSV 샘플 (`projects.csv`, `inquiries.csv`, `production.csv`) — 헤더가 곧 필드명.

### 프로젝트 CSV 가져오기 (v19, `lib/csv.ts`)
- 위치: 프로젝트 관리 ⬆ CSV · 설정 > 데이터. 적용 전 미리보기, 같은 발주처+사업명은 건너뜀.
- 파일: UTF-8(BOM 포함) 또는 한글 엑셀 기본 EUC-KR(자동 감지). 구분자: 쉼표 · 탭(엑셀 셀 복사) · 세미콜론(자동 감지).
- 머리글(영문/한글): client·발주처·고객·기관 / name·사업명·프로젝트명·건명 / category·분야 / stage·단계 / deadline·납기·마감 / budget·견적금액·금액 / owner·담당자 / risk·리스크 / riskNote·메모·비고 / 원가 7항목(디자인비·자재비·외주제작비·직접제작비·운송비·설치비·기타). 필수는 발주처·사업명.
- 값: 금액 `45,000,000` `4,500만` `1.2억` `1억 2천만` · 날짜 `2026-11-20` `2026.11.20` `2026. 11. 20.` `2026/11/20` `2026년 11월 20일` · 단계 8단계 이름 + `제작 중` `디자인단계` `시공→설치` `계약→승인` `준공→완료` `현장실사→현장·요구사항` · 리스크 `높음/보통/낮음` `상/중/하` `high/medium/low`.
- 판정: 발주처·사업명 빈칸, 중복, 숫자가 아닌 금액·원가 → 건너뜀(✕). 모르는 단계 → 문의, 읽을 수 없는 날짜 → 미정, 팀에 없는 담당자, 원가는 있는데 견적금액 없음 → 경고(!)와 함께 가져옴.
