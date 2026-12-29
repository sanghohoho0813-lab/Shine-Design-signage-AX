# DATA_DICTIONARY — SSOT (Unified v3.0 §5.1)

소스: `lib/dictionary.ts` (설정 > 데이터 화면과 동일). 필드 상세는 코드가 기준이며 이 문서는 요약이다.

| Entity | System of Record (Demo → Next) | 입력 주체 | 업데이트 | 민감도 | 보관 | AI |
|---|---|---|---|---|---|---|
| Inquiry 고객 문의 | localStorage `shine-ax-state-v1.inquiries` → Supabase `inquiries` | 고객(양식) | AX 담당자 axStatus | 높음 | 상담 종료 후 1년 | 집계만 |
| Project 프로젝트 | localStorage `projects` → Supabase `projects` | AX 담당자(직접 등록·CSV 가져오기, v19) · 브릿지(문의·낙찰) | 단계 이동 · 원가 · 정보 수정 · 담당자 배정 · 기록 · 보관 | 보통 (단, `contact`·`notes`는 **높음**) | 영구, 연락처는 요청 시 보관함에서 완전 삭제 | 연락처·메모 제외하고 가능 |
| ProductionOrder 제작 발주 | `lib/data.ts` 시드 → Supabase `production_orders` | AX 담당자 | 상태 5종 | 보통 | 프로젝트와 동일 | 가능 |
| Bid 입찰 | `lib/data.ts` 시드 + localStorage `customBids`(직접 등록) · `bidChecks`(서류 체크) · `bidStates`(상태·결과·이력) → Supabase `bids` + 나라장터(NEXT) | AX 담당자 | 등록 · 서류 체크 · 상태 · 결과 | 보통 | 영구 | 가능 (유사실적 건수 RULE) |
| Action 추천 Action | localStorage `actionStates` → Supabase `actions` | 시스템(생성)·사람(상태) | todo→confirmed→doing→done / hold / skip(reason) | 낮음 | 영구 | 가능 |
| Evidence 증빙 | 파생(Project 완료 + Action + Inquiry) → Supabase `evidence` (append-only) | 시스템 | 추가만 | 보통 | 영구 | 가능 |
| Record 수행 실적 | `lib/records.ts` (337건) → Supabase `records` | 회사 | 연 1회 | 낮음 | 영구 | 가능 |
| Event 행동 이벤트 | localStorage `shine-ax-events-v1` (200) → GA4/PostHog/Supabase | 시스템 | 추가만 | 낮음 | 90일 | 집계만 |

## 저장 키 (브라우저)
- `shine-ax-state-v1` — theme / fontScale / role / reducedMotion / projects / inquiries / actionStates / doneActions(호환) / axOwner / updatedAt / baselines / deliveryStage / bidStates / readAlerts / customBids / bidChecks / customOrders / orderStates / deadlineLog / team · dataMode · pilotStartedAt (v19) / actionLog · me · lastBackupAt · deletedIds (v20) / **weeklyReviews (v21)** / schemaVersion(7)
- `shine-ax-recovery-v1` — 되돌리기 사본(v20). 큰 변경 직전 상태와 읽지 못한 원문, 최근 3개 `{at, reason, raw}`
- `shine-ax-events-v1` — 행동 이벤트 링 버퍼. 메모 본문·납기 사유·연락처는 넣지 않는다
- `shine-recent-works` — 최근 본 포트폴리오 id
- `shine-ax-tutorial-seen`, `shine-inquiry-draft` — 튜토리얼·문의 초안

## 마이그레이션 규칙
- 저장 키는 바꾸지 않는다. 필드는 더하기만 한다.
- 테마 id: `navy→navy-gold`, `teal→deep-teal`, `forest→forest-sage`, `copper→steel-platinum`, `burgundy·burgundy-slate→shine`, `indigo·plum-indigo→navy-blue` (store + pre-hydration script 동시 적용)
- `doneActions[]` → `actionStates{id: done}` 자동 변환, `doneActions`는 파생값으로 계속 저장
- schemaVersion 4 → 5 (v19): `team`(없으면 권유진·박실장·이팀장), `dataMode`(없으면 `demo`), `pilotStartedAt`(없으면 null). 기존 필드는 그대로.
- `dataMode: "real"`은 시드를 **숨기기만** 한다. 시드 판별: 시드 프로젝트 id와 시드 입찰에서 전환된 `pb-b<n>`. 사람이 만든 id는 `pc-`(직접·CSV), `pi-`(문의), `pb-bc…`(직접 등록 입찰의 낙찰).

- schemaVersion 5 → 6 (v20): 최상위 `actionLog`(처리할 때마다 한 줄) · `me`(이 기기를 쓰는 사람) · `lastBackupAt` · `deletedIds`. Project에 `updatedAt` · `contact` · `notes` · `changeLog` · `archived` · `closeout` · `stageLog[].by/back/reason`. 전부 선택 필드.
- 읽기·쓰기·백업·가져오기·초기화는 모두 `lib/state.ts normalizeState`를 지난다. 필드를 더할 때 고칠 곳은 이 파일 하나다.
- 옛 버전 탭이 저장한 값(schemaVersion이 낮음)은 그대로 받지 않고 합친다 — 새 필드가 지워지지 않게.
- 손대지 않은 시연 시드의 납기 · 받을 돈 · 시안 날짜는 열 때마다 오늘 기준으로 다시 계산한다. 예시 줄의 id는 `demo-`로 시작하고, `at`이 `SEED_AT` 그대로면 사람이 손대지 않은 줄이다.

- schemaVersion 6 → 7 (v21): `weeklyReviews[] {week(월요일), at, by, decision, stage, use{days, handled, rate, notes}, values}` — 주마다 하나, 그 시점 숫자를 고정.

- v22 (번호 그대로, 전부 선택 필드): Project에 `deletedNotes[]`(지운 메모 id) · `closeoutOff{서류: 시각}`(체크를 푼 시각) — 합칠 때 지운 것이 되살아나지 않게. `changeLog[].field`에 발주처·사업명·분야·연락처 추가. **연락처는 바뀐 사실만 남기고 번호는 남기지 않는다.**
- 활동 기록(`lib/activity.ts`)의 `external`은 고객이 한 일(문의 접수), `money`는 금액이 들어간 줄. 앞엣것은 '쓴 날'에서, 뒤엣것은 직원 역할 화면·CSV에서 뺀다.
- 완전 삭제는 프로젝트와 함께 고객 문의 원본·딸린 발주를 지우고 세 id를 모두 `deletedIds`에 남긴다. 개인정보 삭제 요청이면 설정 > 데이터의 '사본 지우기'까지 해야 이 기기에서 사라진다.

- schemaVersion 7 → 8 (v23): Project에 `quotes[]`(견적서) · `deletedQuotes[]`. 규칙은 `lib/quote.ts` 한 곳에 있다.
  - 합계는 저장하지 않는다. `공급가액 = Σ round(수량×단가) − 할인`, 부가세는 원 미만 버림. 단가가 부가세 포함이면 `공급가액 = round(합계 ÷ 1.1)`.
  - 프로젝트의 `budget`(견적금액)은 **공급가액**이다. 원가도 부가세 별도라 Margin이 맞는다.
  - '보냄'을 기록하면 한 번에: 견적서 잠금 · 단계가 '견적' 앞이면 '견적'으로 · `budget` = 공급가액(변경 이력 남음). 되돌리기도 한 번에.
  - 합치기: 같은 견적서면 보낸 쪽이 이긴다. 단 `unsentAt`(보낸 기록 취소)이 더 나중이면 취소가 이긴다. 둘 다 초안이면 `updatedAt`이 나중인 쪽.
- schemaVersion 8 → 9 (v24): Project에 `photos[]`(설명만) · `deletedPhotos[]`. 사진 파일은 IndexedDB `shine-ax-photos`에 id로 둔다.
  - 저장 전에 긴 변 1600px JPEG로 다시 그린다. 이때 EXIF(GPS·기종)가 사라진다. 목록용 360px 그림을 함께 둔다.
  - JSON 백업에는 사진 파일이 없다. 설정 > 데이터의 **사진까지 백업(zip)**에는 `shine-ax-data.json` + `사진/발주처_사업명/종류_날짜_설명 (id).jpg`. 가져오기·합치기 모두 zip을 받는다. 한 바이트라도 깨졌으면 전체를 거절한다.
  - 지운 사진 파일은 하루 뒤, 저장값과 되돌리기 사본 어디에도 id가 없을 때만 치운다. 프로젝트 '완전 삭제'는 즉시.
  - '준공' 사진을 올리면 완료 증빙의 '준공 사진'이 체크된다. 사진을 지워도 체크는 사람이 푼다.
- v25 (번호 그대로, 선택 필드): `customOrders[]`에 `detail`(사양) · `place`(납품 장소) · `memo`(전달 사항) · `updatedAt`. 합칠 때 같은 발주는 나중에 고친 쪽.
- 발주·입찰·문의·이력 행도 읽을 때 빈 칸을 채운다(v25). id만 있는 행으로도 모든 화면이 열린다.
- schemaVersion 9 → 10 (v28): `reportNote {good, bad, next}` — PILOT 보고서에 사람이 적는 세 줄. 칸마다 고친 시각(`at`)을 두고, 합칠 때 나중에 고친 쪽을 쓴다.
- schemaVersion 10 → 11 (v29): 기록(`notes[]`)에 `due`(다시 볼 날) · `done` · `dueAt`(날짜를 정하거나 처리한 시각). 전부 선택 필드. 할 일 id는 `do-<기록 id>`.
- `shine-ax-recent-v1` (v29): 이 기기에서 최근에 연 프로젝트 id 12개. 백업·합치기에 들어가지 않는다. 적다 만 기록은 sessionStorage `shine-ui-note-<프로젝트 id>`.
- schemaVersion 11 → 12 (v30): Project에 `bills[] {id, at, by, name, amount(부가세 포함), due?, issued?, paid?, received?}` · `deletedBills[]`. 규칙은 `lib/bill.ts`. 합칠 때 같은 줄은 나중에 고친 것, 지운 줄은 되살리지 않는다.
- schemaVersion 12 → 13 (v32): Project에 `proofs[] {id, at, made, by, rev, on, how, note?, photos[]?, answer?{ok, on, at, who?, note?, by?}}` · `deletedProofs[]`. 사진 종류에 `시안`이 더해졌다(옛 버전에서는 `현장`으로 보인다). 규칙은 `lib/proof.ts`.
- schemaVersion 13 → 15 (v32): `bills[]`에 `amountAt` · `paidAt` · `issuedAt`(각각 마지막으로 바꾼 시각) · `plan`(한 번에 나눈 묶음) · `from`/`whole`(일부 입금 뒤 남은 줄의 원래 줄과 전체 금액). 전부 선택 필드. `deletedBills` · `deletedProofs`는 `id|마지막으로 본 시각|입금·답이 적힌 채로 마지막으로 본 시각` — 옛 형식(id만)도 읽는다. 합칠 때 금액·입금·계산서는 각각 나중에 적은 쪽을 쓴다.
- **직인 이미지**는 `shine-ax-seal-v1`에 따로 둔다. 이 기기에만 있고 백업·합치기·이벤트에 싣지 않는다.
- 보관 사유 중 중복 등록·잘못 입력·스팸만 문의 전환율 분모에서 뺀다. '다른 업체로 결정'·'발주 취소'는 놓친 일이라 분모에 남는다.

### 합치기 규칙 (`lib/merge.ts`)
이력(단계·납기·메모·변경·처리)은 양쪽을 모두 남긴다. 값은 필드마다 이력에서 마지막에 고친 쪽을 쓴다(단계·납기·견적금액·원가·담당·리스크·발주처·사업명·분야·연락처). 입찰 서류 체크는 시각이 없어 한 사람이라도 확인했으면 확인으로 본다. 완료 서류는 체크·해제 시각이 있어 나중 것을 쓴다. 지운 메모와 완전히 지운 id는 되살아나지 않는다. 테마·역할·'지금 쓰는 사람'은 내 것을 유지한다. 같은 파일을 두 번 합쳐도 늘어나지 않는다.

## CSV 형식
설정 > 데이터 > CSV 샘플 (`projects.csv`, `inquiries.csv`, `production.csv`) — 헤더가 곧 필드명.

### 프로젝트 CSV 가져오기 (v19, `lib/csv.ts`)
- 위치: 프로젝트 관리 ⬆ CSV · 설정 > 데이터. 적용 전 미리보기, 같은 발주처+사업명은 건너뜀.
- 파일: UTF-8(BOM 포함) 또는 한글 엑셀 기본 EUC-KR(자동 감지). 구분자: 쉼표 · 탭(엑셀 셀 복사) · 세미콜론(자동 감지).
- 머리글(영문/한글): client·발주처·고객·기관 / name·사업명·프로젝트명·건명 / category·분야 / stage·단계 / deadline·납기·마감 / budget·견적금액·금액 / owner·담당자 / risk·리스크 / riskNote·메모·비고 / 발주처담당자·고객담당자(우리 담당자와 별개) / 연락처·전화 / 이메일 / 원가 7항목(디자인비·자재비·외주제작비·직접제작비·운송비·설치비·기타). 필수는 발주처·사업명.
- 값: 금액 `45,000,000` `4,500만` `1.2억` `1억 2천만` · 날짜 `2026-11-20` `2026.11.20` `2026. 11. 20.` `2026/11/20` `2026년 11월 20일` 엑셀 일련번호 `46346` · 단계 8단계 이름 + `제작 중` `디자인단계` `시공→설치` `계약→승인` `준공→완료` `현장실사→현장·요구사항` · 리스크 `높음/보통/낮음` `상/중/하` `high/medium/low`.
- 판정: 발주처·사업명 빈칸, 중복, 숫자가 아닌 금액·원가 → 건너뜀(✕). 모르는 단계 → 문의, 읽을 수 없는 날짜 → 미정, 팀에 없는 담당자, 원가는 있는데 견적금액 없음 → 경고(!)와 함께 가져옴.
