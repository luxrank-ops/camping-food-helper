# 캠핑음식 도우미

나 혼자 쓰는 캠핑 요리 도우미 웹앱과 기획안입니다.

- **바로 접속 주소 (Vercel)**: https://camping-food-helper.vercel.app/
- **로그인 없이 바로 사용**: 앱은 게스트로 바로 쓸 수 있습니다. 로그인은 '선택'이며, 로그인하면 내 정보·일지가 계정에 저장되고 플랜·구독이 붙습니다(아래 '회원 · 유료화 구조').
- `캠핑음식앱_기획안.md`: 개인용 앱 기획안 (v0.4)
- `camp-kitchen.html` / `index.html`: 캠핑 요리 도우미 웹앱 (인원·장비 입력 → 맞춤 메뉴 추천 → 준비물 체크리스트, 요리 직접 지정)

## 캠핑 방명록

하단 **방명록** 탭에서 캠핑 이야기를 닉네임과 함께 공유할 수 있습니다. 글은 최대 300자이며, 작성 시 지정한 비밀번호로 본인 글을 삭제할 수 있어요. 비밀번호는 scrypt 해시로만 저장되고 공개 API 응답에는 포함되지 않습니다. 게시물 생성은 IP 기준으로 제한합니다.

- 로컬 개발(`npm run dev`): `data/guestbook_posts.json`에 저장됩니다(저장소에서 제외).
- Vercel: `FIREBASE_SERVICE_ACCOUNT`가 설정되면 Firestore의 `guestbookPosts` 컬렉션을 사용합니다. 운영 환경에 Firestore가 설정되지 않으면 방명록 API는 503 오류를 반환합니다.
- API: `GET/POST /api/guestbook`, `DELETE /api/guestbook/:id`

## 회원 · 유료화 구조 (2026-11-14 추가)

앱은 **로그인 없이 바로** 쓸 수 있고, 로그인은 **선택**입니다. 무료(FREE)·유료(PRO) 플랜 구조는 그대로 유지되어
로그인한 계정에 플랜·사용량이 붙고, 결제를 연결하면 바로 유료화됩니다.
전체 설계·스키마·유료화 체크리스트는 [`docs/PAID-PLAN.md`](docs/PAID-PLAN.md)에 정리했습니다.

- **게스트(비로그인)**: 메뉴 추천·준비물·식단표·캠핑장·비밀정원·방명록 모두 바로 사용. 내 정보·일지는 이 기기(localStorage)에 저장.
  AI 추천은 하루 10회, 요리 사진은 하루 3장까지 무료 체험(아이피 기준, 서버 메모리 베스트 에포트).
- **회원(선택)**: 상단 `로그인` 칩이나 [내 정보] 카드에서 로그인/회원가입. 로그인하면
  내 정보·일지가 `users/{uid}.appData` 에 저장되어 폰을 바꿔도 이어지고(기기 값 우선 병합), 플랜 배지·오늘 사용량이 표시됩니다.
- **서버 API**: 모든 `/api/*` 는 게스트 요청도 정상 처리합니다. `Authorization: Bearer <세션 토큰>` 이 오면
  그 회원의 플랜·하루 사용량(`users/{uid}.usage`)을 적용·기록합니다. 회원 본인 API(`/api/auth/me`·`profile`·`password`·`data`·`account`)와
  결제 세션(`/api/billing/checkout`·`portal`)만 로그인을 요구합니다(비로그인 시 `401 auth_required`).
- **회원 문서**: Firestore `users/{uid}` — `plan`(free/pro) · `status`(active/trial/canceled/expired/past_due) · `role`(user/admin) · `usage`(하루 사용량) ·
  `billingProvider` · `customerId` · `subscriptionId` · `currentPeriodEnd` · `appData`(내 정보·일지 스냅샷).
- **요금제 한 곳 정의**: `lib/plans.js` (`PLANS`, `GUEST_LIMITS`). 무료 AI 10회/일·사진 5회/일, PRO AI 100회/일·사진 30회/일.
- **결제 연결 자리**: `lib/billing/provider.js`(어댑터 계약) + `lib/billing/apply-subscription.js`(웹훅 → 회원 문서). 연결 전에는
  `POST /api/billing/checkout` 이 `503 billing_not_configured` 로 답하고 화면에는 '준비 중' 안내만 보입니다(가짜 결제 없음).
- **화면**: 상단 플랜 배지(`GUEST`/`FREE`/`PRO`)와 게스트용 `로그인` 칩, [내 정보]의 게스트 안내/로그인·회원가입 버튼,
  회원용 내 플랜 카드(오늘 사용량·PRO 구독 시작·구독 관리)·계정 설정(닉네임·비밀번호 변경·로그아웃).
- **서버리스 함수 11개**: Vercel Hobby 플랜의 함수 수 제한(배포당 12개) 때문에 `/api/auth/*`·`/api/billing/*`·`/api/secret-gardens/*` 는 캐치올 파일 하나씩으로 묶었습니다.
- **회귀 테스트**: `scripts/test-auth.mjs`·`scripts/test-guest-mode.mjs` — 토큰 위조/만료, 중복 가입, 로그인 실패 제한, 한도 초과,
  게스트 허용·게스트 한도, 플랜 다운그레이드, 웹훅 반영, 계정 데이터 저장, 게스트 화면 구성을 검증합니다.
- **로컬 개발**: `FIREBASE_SERVICE_ACCOUNT` 가 없으면 회원 정보는 `data/users.local.json`(저장소 제외)에 저장되어 `npm run dev` 로 가입·로그인까지 시험할 수 있습니다.

### 헬스체크 점검 대상 변경 (2026-11-14)

로그인 필수로 바뀌면서 `Uptime check` 점검 대상이 아래처럼 바뀌었습니다.

| 대상 | 정상 기준 |
|---|---|
| https://camping-food-helper.luxrank.workers.dev/ | HTTP 200 |
| `GET /api/health` | HTTP 200 + `ok:true` + `storage` 값(Firestore 연결 확인) |
| `POST /api/sample`, `POST /api/generate-image` | 빈 요청에 HTTP 400 (게스트도 호출 가능, 프롬프트 없음 → Gemini 미호출) |
| `GET /api/secret-gardens` | HTTP 200 + 공개 스팟 배열 (게스트 공개 목록, 비밀번호 필드 없음) |
| `GET /api/auth/me` | 토큰 없는 요청에 HTTP 401 `auth_required` (회원 API 가드 점검) |
| Open-Meteo 날씨 API | HTTP 200 + 현재 기온 값 존재 |

## UI 디자인 쇼케이스 (2026-10-16 추가)

화면 구성을 보여 주는 디자인 이미지입니다. 원본 6종은 `design/` 폴더에 있습니다(`ui-ux-showcase.png`는 영문 컨셉 원본).

**기능 흐름 시리즈** — 추천 → 캠핑지 날씨 → 준비물

| 추천 | 캠핑지 찾기 · 날씨 | 준비물 · 조리 |
|---|---|---|
| <img src="design/series-1-menu-budae.png" alt="추천 화면: 비 날씨 맞춤 추천 부대찌개" width="250"> | <img src="design/series-2-campsite-weather.png" alt="캠핑지 찾기 · 날씨 화면" width="250"> | <img src="design/series-3-prep-checklist.png" alt="준비물 · 조리 화면" width="250"> |

**추천 화면 레시피 변형**

| 김치참치찌개 · 비 날씨 | 옥수수버터구이 · 맑은 날씨 |
|---|---|
| <img src="design/ui-ux-showcase-ko.png" alt="추천 화면: 김치참치찌개" width="250"> | <img src="design/menu-variant-corn.png" alt="추천 화면: 옥수수버터구이" width="250"> |

## 캠핑지 날씨 · 인근 캠핑장 찾기 (2026-10-13 추가)

추천 탭의 **[캠핑지 찾기]** 카드에서 씁니다.

- **캠핑장 자동완성**: 이름·지역·초성(`ㅈㄹㅅ` → 자라섬)을 치면 캠핑장 후보를 제안합니다. [📍 내 위치]를 누르면 GPS 기준 반경 30km의 캠핑장을 **가까운 순서**로 보여주고, OpenStreetMap(실시간)에서 주변 야영지를 더 찾아 함께 붙여 줍니다. 목록에는 내 위치에서의 거리가 표시됩니다.
- **캠핑지 날씨**: 고른 캠핑지(또는 현재 위치)의 현재 기온·체감·강수확률·풍속·습도·일몰, 12시간 예보, 4일 예보를 가져옵니다. 키가 필요 없는 Open-Meteo를 씁니다.
- **날씨 맞춤 메뉴 자동 제안**: 비·눈·추위·쌀쌀·강풍·무더위·더위·좋음 8가지로 분류해 국물/한 냄비/짧은 조리 메뉴를 골라 줍니다. 메뉴를 누르면 준비물 목록까지 만들어지고, AI 추천·준비물 프롬프트에도 캠핑지와 날씨가 함께 들어갑니다(내 정보 탭에서 끌 수 있어요).
- **날씨 대비 준비물**: 타프·방수포·핫팩·방풍판·얼음 등을 체크리스트에 한 번에 추가합니다.
- **인터넷·위치가 막혀도**: [지금 날씨를 직접 고르기]로 조건만 골라 같은 맞춤 메뉴를 쓸 수 있고, 준비물 탭에는 저장된 예보가 남습니다.
- **접기·펼치기 기준**: 추천 탭의 [캠핑지 찾기]·[쿨러백 털기] 카드는 처음에 접혀 있어요. [캠핑지 찾기] 제목 영역이나 [열기 ▼]/[접기 ▲] 버튼으로만 캠핑지 카드 본문을 토글하고, [전국 4,000+ 탐색 →]은 캠핑장 탐색 탭으로 이동합니다. 접힌 상태에는 제목과 선택한 캠핑지/접힘 안내만 남고 검색·GPS·직접 날씨 선택은 숨겨집니다. 캠핑지를 직접 고르면 카드는 자동으로 펼쳐집니다.
- **캠핑지 날씨 카드**: 추천 탭의 [캠핑지 날씨]도 처음에는 접혀 있어요. 접힌 상태에는 캠핑지·현재 기온·날씨·강수확률 한 줄 요약만 보이고, [캠핑지 날씨] 제목 영역이나 [열기 ▼]/[접기 ▲] 버튼으로 예보·날씨 맞춤 메뉴를 펼치거나 접습니다. 캠핑지를 골라도 이 카드는 자동으로 펼쳐지지 않아요.

### 데이터 출처

| 쓰임 | 자료 | 비고 |
|---|---|---|
| 캠핑장 이름·좌표 4,018곳 (`data/campgrounds.js`) | 한국관광공사 **고캠핑** 정보 (공공데이터포털) | 2024-09 스냅샷, `이름\|시군구\|시도코드\|위도,경도\|시설코드` 형식으로 압축 |
| 날씨 예보·지역 검색 | Open-Meteo | API 키 필요 없음 |
| 주변 야영지 실시간 보강 | OpenStreetMap Overpass API | 12시간 캐시, 실패해도 번들 데이터로 동작 |

`index.html`을 파일로 직접 열 때도 `data/campgrounds.js`가 같은 폴더에 있으면 자동완성이 동작합니다(없으면 실시간 검색과 직접 입력만 가능).

## 선택한 캠핑장 소개 (2026-10-16 추가)

추천 탭 **[캠핑지 찾기]**에서 캠핑지를 고르면 **선택한 캠핑장 소개 카드**가 바로 아래에 나타납니다. 캠핑장 탐색 탭의 [날씨·상세 ☀️] 모달에도 같은 소개가 요약으로 들어갑니다.

- **데이터 요약 소개**: 이름·지역·시설 구분(일반야영장/자동차야영장/글램핑/카라반/캠프닉)·내 위치에서의 거리·차로 걸리는 대략 시간·반경 25km 안의 다른 캠핑장 수를 묶어 소개합니다. 여기에 하이라이트 3~4개, 어울리는 캠핑 스타일, 이 캠핑지에서 먹기 좋은 메뉴 3개, 가기 전 확인할 것, 현장 팁을 함께 보여 줍니다. 날씨를 불러온 캠핑지라면 오늘 날씨에 맞춘 팁으로 바뀌고 추천 메뉴도 날씨 기준으로 바뀝니다.
- **AI 소개**: 서버에 `GEMINI_API_KEY`가 있으면 같은 정보를 AI가 한 번 다듬어 줍니다(카드 배지가 `📊 데이터 요약` → `✨ AI 소개`). AI가 없거나 신호가 약해도 데이터 요약 소개는 그대로 쓸 수 있고, 결과는 캠핑지별로 저장해 다시 열 때 재사용합니다(`cc.campIntro`, 최대 12곳).
- **지어내지 않기**: 공공데이터에는 편의시설·요금·예약 정보가 없어서 샤워장·전기·매점·반려견 동반·요금은 단정하지 않고 "[확인 필요]"로 안내합니다. 이름에 들어 있는 고유명사만으로 실제 경관을 단정하지 말라는 규칙도 프롬프트에 넣어 두었습니다.
- **바로 이어지는 행동**: 추천 메뉴를 누르면 준비물 목록이 만들어지고, [📋 소개 복사]로 카톡 공유용 텍스트를 복사합니다. [🌤️ 날씨·상세 보기]·[🧭 길찾기]로 상세 모달·지도로 이어집니다.
- **추천에도 반영**: 캠핑지가 정해져 있으면 AI 메뉴 추천·준비물 프롬프트에 캠핑지 이름·시설 구분과 특징 한 줄이 함께 들어갑니다.
- **GPS 현재 위치**: GPS로 잡은 현재 위치는 캠핑장 이름이 아니라서 AI 소개를 만들지 않고, 주변 캠핑장·날씨 기준 안내만 보여 줍니다.
- **호출을 아끼는 기준**: 추천 탭 소개 카드는 캠핑지를 고를 때만 AI를 한 번 호출하고(이미 받아 둔 캠핑지면 호출 없음), 탐색 탭 상세 모달은 [✨ AI 소개 받기]를 누를 때만 호출합니다.

### 함께 고친 것 (2026-10-16)

- 상세 모달의 닫는 `</div>` 하나가 문자열 연결에서 빠져 있던 문제(`'</div>';+` → `'</div>'+`)를 고쳤습니다.
- 모달 내용에 걸려 있던 `onclick="event.stopPropagation()"` 때문에 내용 안의 ✕·취소 버튼이 눌러도 동작하지 않던 문제를 고쳤습니다. 이제 바깥(백드롭)을 누르면 닫히고, 내용 안쪽을 누르면 닫히지 않습니다.

## 첫 화면 · 추천 카드 개선 (2026-10-16)

추천 탭의 첫 화면 구성과 추천 카드 비교를 정리했습니다.

- **첫 화면 정리**: 인원·장비·끼니 선택 카드를 캠핑지 찾기·캠핑장 소개·날씨·쿨러백 털기 등 부가 기능보다 위에 배치했습니다. 추천 결과와 [만들 요리가 정해져 있다면] 바로 아래에 부가 기능 카드가 이어집니다.
- **입력 간소화**: 끼니는 바로 고르고, 스타일·조리 시간·원하는 분위기는 **[세부 조건 설정]** 접이 영역에 접어 표시합니다(기본 접힘). 접힌 상태에는 현재 선택을 한 줄 요약으로 보여 줍니다.
- **주요 버튼 명확화**: 추천 요청 버튼 문구를 **[이 조건으로 메뉴 추천받기]**로 바꿨습니다.
- **추천 카드 비교 개선**: 모든 추천 카드가 `⏱️ 예상 조리시간`·`📊 난이도`·`추천 이유`를 같은 라벨·형식으로 보여 줍니다. 값이 없으면 `미정`으로 표시해 카드끼리 비교하기 쉽게 했습니다.
- **모바일 제목 개선**: 480px 이하에서 제목 글자 크기를 화면 폭에 맞춰 줄이고 단어 중간 줄바꿈을 막았으며, 배경 그림(씬) 투명도를 낮춰 글자 읽기를 방해하지 않게 했습니다.

### 첫 화면·추천 카드 자동 테스트 (`scripts/test-ui.mjs`)

위 변경이 회귀하지 않는지 확인하는 `node:test` 기반 테스트 4개를 추가했습니다. 로컬 실행은 `npm test`, CI와 Firebase 배포 워크플로에서도 함께 돌립니다.

1. 첫 화면: 인원·장비·끼니 선택이 캠핑장 등 부가 기능보다 위에 배치
2. 입력 간소화: 스타일·조리시간·분위기가 기본 접힌 [세부 조건 설정]에 존재
3. 추천 카드: 예상 조리시간·난이도·추천 이유 라벨 통일
4. 모바일 제목: 글자 크기·줄바꿈·배경 그림 간섭 완화 스타일과 `index.html`/`camp-kitchen.html` 동기화

> 실제 모바일 브라우저에서의 화면·터치 동작 확인은 후속 검증으로 남겨 두었습니다. 오프라인 지원, 재료 합산 로직 개선도 후속 작업 범위입니다.

## 비밀의 정원 등록 오류·입력 초기화 개선 (2026-10-17)

- 유형·시설·사진 선택으로 화면을 다시 그릴 때 등록 폼 입력값이 날아가던 문제를 고쳤습니다. 입력 초안을 상태로 보존하므로 선택을 바꾸거나 등록에 실패해도 다시 입력할 필요가 없습니다.
- 기존 운영 경로(Vercel)에 비밀의 정원 API가 없었습니다. Express API는 로컬 개발에서만 실행되고 Vercel에는 `/api/sample`, `/api/generate-image`만 배포되어 등록 요청이 실패했습니다. 이제 Vercel에 목록·등록·잠금 해제·수정·삭제·좋아요 API를 추가하고, 로컬 Express와 같은 처리 로직을 공유합니다.
- Vercel 서버리스 파일 시스템은 영구 저장소가 아니므로 운영 데이터는 Firebase Firestore에 저장합니다. 로컬 `npm run dev`는 기존 `data/secret_gardens.json`을 사용합니다. Firestore가 설정되지 않은 운영 환경에서는 성공으로 속이지 않고 HTTP 503과 원인을 반환합니다.
- **Vercel 최초 설정이 필요합니다**(시크릿 값은 저장소에 넣지 마세요).
  1. Firebase 콘솔에서 프로젝트의 기본 Firestore 데이터베이스를 생성합니다.
  2. 서버용 서비스 계정에 해당 프로젝트의 Firestore 읽기·쓰기 권한(`Cloud Datastore User`)을 부여합니다.
  3. Vercel 프로젝트의 Environment Variables에 `FIREBASE_PROJECT_ID`(프로젝트 ID)와 `FIREBASE_SERVICE_ACCOUNT`(서비스 계정 JSON 전체)를 등록합니다. 이 값은 GitHub Actions의 배포 시크릿과 별도로 Vercel에도 등록해야 합니다.
  4. 사진 파일 업로드도 쓸 경우 Firebase Storage 버킷을 생성하고 서비스 계정에 `Storage Object Admin` 권한을 준 뒤 `FIREBASE_STORAGE_BUCKET`(예: `project-id.firebasestorage.app`)도 등록합니다. 사진 저장소를 설정하지 않은 경우에도 프리셋 사진이나 이미지 URL로 스팟 등록은 가능합니다.
  5. 환경 변수를 등록한 뒤 Vercel에서 새 배포를 실행합니다. 최초 API 조회 시 기존 샘플 스팟이 Firestore에 한 번 초기화됩니다.
- Vercel 빌드는 `dist/`의 정제된 정적 자산만 배포하므로 공개 JSON에 비밀번호나 비공개 상세 주소가 포함되지 않습니다. 사진 포함 여부와 관계없이 비밀글 상세 주소는 서버에서 비공개 처리합니다.
- `index.html`과 `camp-kitchen.html`은 같은 앱 진입점이며, 두 파일 모두 같은 수정이 반영됩니다. Firebase Hosting 워크플로는 현재 정적 파일만 배포하므로, 등록 API가 필요한 운영 앱은 Vercel 배포 주소를 사용해야 합니다.

## 방문자 카운터 · 플로팅 위젯 (2026-10-19 추가)

모든 화면 오른쪽 아래에 **오늘 방문자 · 누적 방문자**가 떠 있는 플로팅 위젯입니다. 하단 알약 탭바를 가리지 않도록 탭바 위에 배치했고, 탭 이동·모달 열기와 무관하게 계속 보입니다(화면을 통째로 다시 그리는 `#app` 밖에 따로 두어 상태가 유지됩니다).

- **표시**: `오늘 방문자`(형광 라임) · `누적 방문자`(본문 색) 두 줄과, 숫자가 어디 기준인지 알려 주는 배지(`전체` / `이 기기`). 숫자가 바뀔 때는 짧게 카운트업 애니메이션이 돕니다(움직임 최소화 설정이면 바로 표시).
- **접기·펼치기**: 위젯 오른쪽 `−` 버튼을 누르면 `👣 오늘 3 · 누적 42` 알약 하나로 접힙니다. 알약을 누르면 다시 펼쳐지고, 상태는 기기에 저장됩니다(`cc.visitFabOpen`).
- **위치 옮기기**: 제목 왼쪽 점 손잡이(⠿)를 잡고 끌면 화면 안에서 자유롭게 옮길 수 있고, 화면 크기가 바뀌어도 보이지 않는 위치로 튀지 않도록 다시 계산됩니다(`cc.visitFabPos`).
- **드래그와 클릭 구분**: 5px 미만 움직임은 드래그로 보지 않아 접기 버튼·알약 클릭과 충돌하지 않습니다.

### 세는 기준

| 구분 | 기준 |
|---|---|
| "오늘" | 한국 시간(KST, UTC+9) 날짜. 서버 타임존이 UTC여도 기준이 같습니다 |
| 방문 1회 | 브라우저(기기)당 하루 1회. `localStorage`의 `cc.visitLogged`로 같은 날 재방문은 다시 세지 않습니다 |
| 부풀리기 방지 | 서버가 같은 아이피+방문자 아이디의 60초 이내 반복 요청과 아이피당 하루 24회를 넘긴 요청은 `counted:false`로 무시합니다(인메모리 베스트 에포트) |
| 자정 통과 | 페이지를 계속 열어 두어도 1분마다 날짜를 확인해 새 날 방문으로 다시 셉니다 |

### API · 저장소

```
GET  /api/visitor-stats   → { success, date, today, total, counted:false }   (읽기만, 카운트 증가 없음)
POST /api/visitor-stats   → { success, date, today, total, counted:true }    (이번 방문 카운트)
```

- 로컬 `npm run dev`와 Vercel 서버리스가 **같은 로직·저장소 선택 규칙**을 씁니다(`lib/visitor-stats-api.js`, `lib/visitor-stats-store.js`). 비밀의 정원과 같은 방식입니다.
- **운영(Vercel)**: Firebase Firestore 문서 하나(`_visitorStats/global`)에 `total`과 일자별 카운트를 저장합니다. 동시 방문이 서로 덮어쓰지 않도록 트랜잭션으로 읽고, 문서가 계속 커지지 않게 최근 400일만 남깁니다. **새로운 시크릿은 필요 없고**, 비밀의 정원이 쓰는 `FIREBASE_SERVICE_ACCOUNT`·`FIREBASE_PROJECT_ID`를 그대로 사용합니다.
- **로컬 개발**: `data/visitor_stats.json`에 저장합니다(실행 중에 쌓이는 값이므로 `.gitignore`에 넣어 커밋되지 않습니다).
- **Firestore 미설정 운영 환경**: 성공한 것처럼 속이지 않고 HTTP 503과 원인을 반환합니다.
- **클라이언트 폴백**: Firebase Hosting처럼 정적만 배포된 곳에서는 `/api/*`가 `index.html`로 rewrite되어 카운터를 읽을 수 없습니다. 이때 위젯은 **이 기기 기준**으로 세고 배지를 `이 기기`(주황)로 바꿔 전체 방문자인 것처럼 보이지 않게 합니다. 오늘 서버에서 받아 둔 숫자가 있으면 오프라인이어도 그 값을 캐시로 보여 줍니다.
- 헬스체크(`.github/workflows/uptime-check.yml`)에 `GET /api/visitor-stats`(HTTP 200 + `today`·`total` 숫자)를 추가했습니다.

### 회귀 테스트 (`scripts/test-visitor-stats.mjs`)

KST 날짜 계산·파일 저장소 카운트·API 중복/한도 무시·405/503·라우트 등록·위젯 마크업 검사와 함께, `index.html`의 위젯 블록을 잘라 최소 DOM 스텁으로 실행하는 **동작 테스트**를 넣었습니다(서버 카운트 성공 / 같은 날 읽기만 / 정적 호스팅·오프라인 폴백 / 캐시 표시 / 접기·펼치기). `npm test`에 포함되어 CI와 배포 워크플로에서 함께 돕니다.

## 앱 점검 · 보안 강화 (2026-10-19)

저장소 전체(프런트·서버·서버리스·CI·배포·운영 환경변수)를 점검하고 코드로 고칠 수 있는 부분을 처리했습니다. 상세 결과와 운영자 조치 목록은 `점검_보고서_2026-10-19.md`를 참고하세요.

- **비밀번호 평문 저장 제거**: 비밀의 정원 비밀번호는 이제 scrypt 해시로만 저장되고, 어떤 API 응답에도 비밀번호/해시가 포함되지 않습니다. 기존 평문 비밀번호는 작성자 확인·수정 때 해시로 자동 교체됩니다.
- **마스터 키 하드코딩 제거**: 코드에 있던 기본 마스터 키를 없앴습니다. 마스터 인증은 서버 환경변수 `MASTER_KEY`가 있을 때만 동작하며, 쿼리스트링이 아니라 `x-master-key` 헤더로만 전달합니다. **운영에서 마스터 기능을 쓰려면 Vercel Production에 `MASTER_KEY`를 등록하세요**(미등록 시 작성자 비밀번호만 동작합니다).
- **비공개 주소 누출 수정**: 정적 배포 번들(`dist/data/secret_gardens.json`)에 비공개 스팟의 전체 주소가 남던 문제를 API와 같은 정제 규칙으로 고쳤습니다.
- **비밀번호 확인 남용 방지**: 확인 실패 10회(10분)를 넘으면 잠시 잠기고, 등록·좋아요에도 요청 횟수 제한을 두었습니다. 새 비밀번호는 4자 이상이어야 합니다.
- **업로드·AI 호출 정리**: 사진 업로드는 파일 시그니처까지 검증하고(SVG 등 차단), `/api/sample` 중복 구현을 `lib/sample.js`로 합치며 프롬프트 길이 상한을 두었습니다.
- **Express 정적 서빙 축소**: 저장소 전체를 내려주던 `express.static`을 허용 목록 방식으로 바꾸어 서버 소스가 열람되지 않게 했습니다. Vercel/Firebase/Express 공통 보안 헤더를 추가했습니다.
- **Firestore/Storage 규칙 추가**: 클라이언트 직접 접근을 전부 차단하는 `firestore.rules`·`storage.rules`를 추가했습니다(적용: `firebase deploy --only firestore:rules,storage` 최초 1회).
- **재현 가능한 빌드**: `package-lock.json`을 고정하고 CI를 `npm ci`로 전환했습니다. `npm run lint`가 서버 코드 전체 문법을 검사합니다.

## 제미나이 노트북(Gemini Notebook) 활용 점검 (2026-12-04)

제미나이 노트북(구 NotebookLM)으로 이 앱을 어떻게 업그레이드할 수 있는지 점검한 결과는 [`docs/제미나이노트북_활용점검_2026-12-04.md`](docs/제미나이노트북_활용점검_2026-12-04.md)에 정리했습니다.

- **결론**: Gemini API로 생성하는 계층은 이미 있으므로, 노트북은 생성 엔진이 아니라 **근거 있는 지식 저장소 + 앱 밖 발행물(오디오·슬라이드·인포그래픽·퀴즈) + 검수 루프**로 씁니다.
- **바로 가능**: ① 저장소 문서로 운영 지식 노트북(인용 답변) ② 요리 일지 → 시즌 리뷰 오디오 오버뷰 ③ 캠핑지 소개 "지어내지 않기" 검수.
- **앱에 넣지 않음**: 노트북 공개 프리뷰 API는 노트북/소스만 다루고(채팅·산출물 생성 없음) OAuth 사용자 토큰·개인 계정 전용·Pre-GA라서, 앱 런타임 의존은 보류합니다(비공개 스팟 좌표·회원 정보 업로드 금지).

## 자동화 · 품질 검증

푸시와 PR마다 GitHub Actions가 검사를 돌리고, Vercel 배포는 `main` 머지 시 자동으로 실행됩니다. Firebase Hosting 배포·재실행 방법은 아래 배포 절을 참고하세요.

### CI (`.github/workflows/ci.yml`)

| 잡 | 검사 내용 | 로컬 실행 |
|---|---|---|
| 백엔드 문법 검사 | `server.js`, `api/`, `lib/`, `scripts/` 문법 (`node --check`) | `node --check server.js` |
| 클라이언트 정적 스캔 | `index.html`, `camp-kitchen.html`, `data/*.js`에서 `process.env`, `require(`, `module.exports`, `__dirname` 같은 서버 전용 참조 검출. 주석은 무시합니다. | `npm run check:client` |
| HTML 유효성 | `html-validate`로 구조 오류 검사 | `npx html-validate@8.29.0 index.html camp-kitchen.html` |
| 자동 테스트 | UI 회귀 테스트 + 비밀의 정원 API·저장소 테스트 + 방문자 카운터(API·위젯 동작) 테스트 + Firebase 배포 설정·워크플로 회귀 테스트 | `npm test` |
| 의존성 취약점 | `npm audit --omit=dev --audit-level=high` (high 이상이면 실패) | — |

- 클라이언트 코드는 브라우저에 `process`가 없습니다. `process.env`를 쓰면 앱 전체가 멈추므로, 키 유무는 서버가 판단해서 503으로 알려주도록 되어 있습니다.
- `index.html`과 `camp-kitchen.html`은 같은 내용입니다. 한쪽을 고치면 다른 쪽도 같이 고치세요.

### 의존성 자동 업데이트 (`.github/dependabot.yml`)

- 매주 월요일 오전 9시(KST)에 npm 패키지와 GitHub Actions 버전을 점검해 PR을 만듭니다.
- 마이너·패치 업데이트는 한 PR로 묶고, 메이저 업데이트는 자동 PR에서 제외합니다(예: express 5.x). 보안 경고는 별도로 올라옵니다.

### 배포 (Firebase Hosting GitHub Actions CI/CD & Vercel)

- **Firebase Hosting 자동 배포 (`.github/workflows/firebase-deploy.yml`)**:
  - `main` 브랜치에 푸시(또는 PR 머지)되면 **백엔드·스크립트 문법 검사 → 클라이언트 보안 스캔 → 자동 테스트 → HTML 유효성 검사 → 정적 번들(`dist/`) 빌드 → Firebase 설정 검증**을 거친 뒤 **Firebase Hosting(`live` 채널)**에 자동으로 배포됩니다.
  - 같은 저장소의 일반 Pull Request는 자격 증명이 있을 때 임시 프리뷰 채널(7일 유지)에 배포하고 PR 코멘트로 미리보기 URL을 남깁니다. fork·Dependabot PR은 품질 검사와 빌드만 수행합니다.
  - 배포 대상은 **`FIREBASE_PROJECT_ID` 시크릿 → 미설정 시 서비스 계정 JSON의 `project_id`** 순서로 선택하며, 검증한 값을 live·PR 배포 액션 양쪽에 명시적으로 전달합니다.
  - `main` 배포에 필요한 서비스 계정 시크릿이 없거나 설정 형식이 잘못되면 실패합니다. 일반 PR에서 시크릿이 없으면 경고와 함께 배포를 건너뜁니다. **검증만 성공한 실행과 실제 배포 성공은 다릅니다**(Actions 실행 요약 참고).
  - 빌드 단계(`npm run build:hosting`)에서 `dist/` 폴더에 클라이언트 필수 자산(`index.html`, `camp-kitchen.html`, `data/campgrounds.js`, 비밀번호·비공개 상세주소가 마스킹된 `data/secret_gardens.json`)만 추출하여 서버 전용 코드나 민감 정보가 정적 호스팅에 노출되지 않도록 보호합니다.

**Firebase Hosting 자동 배포 초기 설정 (GitHub Secrets 1회 등록)**

1. **Firebase 프로젝트 준비**: [Firebase 콘솔](https://console.firebase.google.com/)에서 프로젝트를 생성하거나 기존 프로젝트 ID를 확인합니다. GitHub Actions는 등록된 서비스 계정의 프로젝트를 기본 배포 대상으로 사용합니다. `.firebaserc`의 `camping-food-helper`는 로컬 CLI용 기본값이므로, 로컬에서 직접 배포한다면 실제 프로젝트에 맞추거나 `--project`를 지정하세요.
2. **서비스 계정 키 발급 (권장 방법 A - CLI 자동 설정)**:
   로컬 터미널에서 프로젝트 루트 폴더로 이동한 뒤 아래 명령어를 실행하면 GitHub 인증과 서비스 계정 생성·시크릿 등록이 한 번에 완료됩니다.
   ```bash
   npx firebase-tools login
   npx firebase-tools init hosting:github
   ```
3. **서비스 계정 키 수동 등록 (방법 B - 콘솔에서 직접 등록)**:
   - Firebase 콘솔 → **프로젝트 설정(⚙️) → 서비스 계정 → 새 비공개 키 생성**으로 JSON 파일을 다운로드합니다(또는 Google Cloud IAM에서 `Firebase Hosting Admin` 권한이 부여된 서비스 계정 JSON 키 발급).
   - GitHub 저장소 **Settings → Secrets and variables → Actions → New repository secret**에서 아래 시크릿을 추가합니다:
     - `FIREBASE_SERVICE_ACCOUNT`: 다운로드한 서비스 계정 JSON 파일의 전체 내용 붙여넣기 (필수)
     - `FIREBASE_PROJECT_ID`: 배포할 Firebase 프로젝트 **ID** (표시 이름·프로젝트 번호가 아님). 선택 사항이며, 미설정 시 `FIREBASE_SERVICE_ACCOUNT` JSON의 `project_id`를 사용합니다. 서비스 계정 소속과 다른 프로젝트로 배포하려면 이 값을 명시하고 대상 프로젝트의 IAM 권한을 부여하세요.

#### Firebase 배포 문제 해결 (2026-10-16)

`FIREBASE_PROJECT_ID`를 안내만 하고 배포 액션에 전달하지 않던 누락을 수정했습니다. 별도 프로젝트 ID가 없으면 저장소의 예시 프로젝트 이름 대신 **서비스 계정과 같은 프로젝트**로 배포합니다. 또한 `scripts/check-firebase-config.mjs`(`npm run check:firebase`)로 JSON 형식, 서비스 계정 필수 필드, RSA 비공개 키, 배포 대상 ID를 먼저 확인합니다. 키 원문·이메일은 로그/요약에 기록하지 않습니다. 계정 소속과 배포 대상 프로젝트가 다르면 경고하되, 대상 프로젝트에 권한을 부여한 교차 프로젝트 배포는 허용합니다.

이 검사는 **설정 형식만** 확인합니다. 키의 실제 유효성·IAM 권한·Firebase/Hosting 활성화 여부는 배포 단계에서 확인해야 합니다. 설정 검사에 통과했다는 이유만으로 배포 문제가 해결됐다고 판단하지 마세요.

1. **실패 단계 확인**: Actions → **Deploy to Firebase Hosting** → 실패한 실행을 열어 설정 검사 실패인지 실제 배포 실패인지 구분합니다. `npx ... exit code 2`만으로 원인을 단정하지 말고, 실패한 배포 단계에 나온 첫 Firebase 오류를 확인합니다.
2. **프로젝트 없음/권한 거부**: `FIREBASE_PROJECT_ID`가 정확한지, 서비스 계정에 **배포 대상 프로젝트**의 `Firebase Hosting Admin` 권한이 있는지 확인합니다. 계정 소속 프로젝트의 권한만으로 다른 프로젝트에 배포할 수는 없습니다.
3. **인증 오류**: 서비스 계정 키가 삭제·비활성화되지 않았는지 확인하고, 필요하면 새 키를 발급해 GitHub Secret을 교체합니다. JSON 일부, 파일 경로, API 키를 서비스 계정 JSON 대신 넣으면 안 됩니다. **키 원문을 채팅·PR·이슈에 붙여 넣지 마세요.**
4. **Hosting 사이트 없음**: Firebase 콘솔에서 대상 프로젝트와 기본 Hosting 사이트가 준비되어 있는지 확인합니다. 다른 사이트/멀티사이트를 사용한다면 별도의 Hosting 대상 설정이 필요합니다.
5. **수정 후 재실행**: 코드 변경은 새 PR의 프리뷰 배포로 확인하고, 머지 후 `main`의 live 배포 결과를 확인합니다. 시크릿만 바꿨다면 최신 `main` 워크플로의 **Run workflow**를 사용합니다. 이전 커밋의 실행을 재실행하면 예전 워크플로가 실행되므로 코드 수정 확인에는 적합하지 않습니다. `main` 이외 브랜치의 수동 실행은 빌드·검사만 하고 live에는 배포하지 않습니다.

회귀 테스트(`scripts/test-firebase-config.mjs`)는 임시 테스트 키만 사용해 프로젝트 선택 우선순위, 잘못된 자격 증명, 비밀정보 미출력, 배포 생략/실패 구분, 워크플로 연결·브랜치 제한을 검사합니다. `npm test`에 포함되어 CI와 배포 워크플로에서 함께 실행됩니다.

> Firebase Hosting 워크플로는 현재 **정적 프런트엔드만** 배포합니다. `/api/*` 서버 기능(비밀의 정원·AI·사진 업로드)은 Vercel 서버리스 함수에서 제공되므로, Firebase Hosting URL만으로는 이 API를 사용할 수 없습니다. 운영 앱은 Vercel 주소를 사용하고, Firebase Hosting에서도 API를 제공하려면 별도 백엔드 연결이 필요합니다.

- **Vercel 병행 배포**: `main`에 머지되면 Vercel GitOps 연동 환경에서도 함께 자동 배포됩니다.

### 헬스체크 (`.github/workflows/uptime-check.yml`)

10분마다 아래 대상을 점검하고, 실패하면 텔레그램으로 알립니다.

| 대상 | 정상 기준 |
|---|---|
| https://camping-food-helper.luxrank.workers.dev/ | HTTP 200 |
| `GET /api/health` | HTTP 200 + `ok:true` + `storage` 값 (Firestore 연결 점검) |
| `POST /api/sample`, `POST /api/generate-image` | 빈 요청에 HTTP 400 (게스트도 호출 가능, Gemini 미호출) |
| `GET /api/secret-gardens` | HTTP 200 + 공개 스팟 배열 (게스트 공개 목록) |
| `GET /api/auth/me` | 토큰 없는 요청에 HTTP 401 `auth_required` (회원 API 가드 점검) |
| Open-Meteo 날씨 API | HTTP 200 + 현재 기온 값 존재 |

- 응답이 5초를 넘거나 연결이 실패하면 장애로 봅니다. 한 번 더 확인한 뒤에도 실패해야 알림을 보냅니다.
- 실패한 실행은 GitHub Actions 실패 메일도 보냅니다.

**실패 원인 확인 및 저장소 503 복구**

- 실패 대상·사유·첫 시도 결과는 Actions의 error annotation과 Job Summary에 남습니다. 로그 다운로드가 불가능해도 `gh run view <run-id>` 또는 Checks API의 annotations로 확인할 수 있습니다.
- 점검 스크립트/워크플로 변경을 push하면 스케줄을 기다리지 않고 같은 운영 대상에 점검을 실행합니다. `npm test`에는 외부 네트워크를 사용하지 않는 점검 회귀 테스트도 포함됩니다.
- `storage_not_configured`인 경우 **Vercel → camping-food-helper → Settings → Environment Variables**에서 `FIREBASE_SERVICE_ACCOUNT`를 **Production** 환경에 민감정보로 등록합니다. 값은 Firestore 접근 권한이 있는 Firebase 서비스 계정 JSON이며, 채팅/저장소/Actions 로그에 붙여넣지 않습니다.
- JSON의 `project_id`가 없으면 `FIREBASE_PROJECT_ID`도 필요합니다. 해당 프로젝트의 Firestore 데이터베이스 및 서비스 계정 권한을 확인하고, 환경변수를 적용할 **Production 재배포**를 실행합니다. Firebase Hosting 배포용 GitHub 시크릿만으로는 Vercel 함수에 인증이 전달되지 않습니다.
- 재배포 후 `GET /api/health`가 HTTP 200(`ok:true`)이고, `GET /api/secret-gardens`가 200(공개 목록)·`GET /api/auth/me`가 401을 주는지, 다음 `Uptime check`가 성공하는지 확인합니다. 저장소 오류를 HTTP 200이나 임시 파일 저장으로 우회하지 않습니다.
- 2026-10-19 진단 실행 `39257368560`에서 두 저장소 API가 재시도 후에도 503을 반환했습니다. 같은 날 Vercel Production에 `FIREBASE_SERVICE_ACCOUNT`가 등록되고 재배포된 것을 확인했습니다. 등록 이후 `GET /api/secret-gardens`·`GET /api/visitor-stats`가 HTTP 200을 반환하는지 다음 `Uptime check` 결과로 최종 확인하세요. (자세한 점검 내역: `점검_보고서_2026-10-19.md`)

**텔레그램 알림 설정 (한 번만)**

1. 텔레그램에서 `@BotFather`로 봇을 만들고 토큰을 받습니다.
2. 만든 봇에게 아무 메시지나 보낸 뒤 `https://api.telegram.org/bot<토큰>/getUpdates`에서 `chat.id` 값을 확인합니다.
3. GitHub 저장소 **Settings → Secrets and variables → Actions**에 `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`를 추가합니다.

시크릿이 없으면 점검은 계속 돌고 알림만 건너뜁니다.

## 참고

- 2026-11-14 부터 Cloudflare Workers 배포본(`https://camping-food-helper.luxrank.workers.dev`)이 운영 주소입니다. Vercel 배포본(`https://camping-food-helper.vercel.app`)은 `vercel.json` 의 `/(.*)` → 워커 주소 308 리다이렉트만 하므로, 요청·API 호출은 워커로 넘어가 처리됩니다.
- 파일을 로컬에서 그냥 열거나(`file://`) Firebase Hosting/GitHub Pages 같은 정적 전용 호스팅에서 열면 화면은 보이지만 `/api/*` 기능은 동작하지 않습니다. 로컬 실행은 `npm ci` 후 `npm run dev`(기본 `http://localhost:3000`)를 사용하세요.

## Cloudflare Workers 배포 (2026-11-14 이전)

정식 운영 주소는 **https://camping-food-helper.luxrank.workers.dev** 입니다(기존 Vercel 배포는 그대로 유지).

| 구성 | 값 |
| --- | --- |
| Worker 이름 | `camping-food-helper` (`wrangler.jsonc`) |
| 엔트리 | `worker/index.js` — 기존 `api/*.js` 핸들러를 Request/Response 로 감싸 그대로 재사용 |
| 정적 자산 | `dist/` (Workers Static Assets, `run_worker_first: ["/api/*"]`) |
| Firestore | `worker/firestore-rest.js` — firebase-admin 대신 Firestore REST + 서비스 계정 JWT(Web Crypto) |
| Storage | `worker/shims/firebase-storage.js` — Cloud Storage JSON API multipart 업로드 (KV 바인딩이 있으면 쓰지 않음) |
| 사진 저장소 | Cloudflare Workers KV 바인딩 `UPLOADS_KV`(네임스페이스 `camping-food-helper-uploads`) — `lib/upload-store.js`, 서빙은 `GET /api/uploads/<key>` |
| Gemini | `worker/gemini-rest.js` — `@google/genai` 대신 Gemini REST |
| 라우팅 별칭 | `wrangler.jsonc` 의 `alias` (firebase-admin/app·firestore·storage, @google/genai) |

- 빌드: `npm run build` (`dist/` 생성, `WORKERS_CI` 가 있으면 `SITE_URL` 기본값이 workers.dev 주소)
- 배포: `npx wrangler deploy` (Cloudflare Git Builds 로 `main` 푸시 시 자동 배포)
- 시크릿(대시보드 또는 `wrangler secret put/bulk`): `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_PROJECT_ID`,
  `FIREBASE_STORAGE_BUCKET`, `GEMINI_API_KEY`, `AUTH_SECRET`
- 로컬 검증: `npm run build && npx wrangler deploy --dry-run --outdir=.wrangler/dry && npm run test:worker`
- `SITE_URL` 환경변수로 canonical·og:url·robots.txt·sitemap.xml 의 기준 주소가 결정됩니다.

### 사진 업로드 (Workers KV)

`/api/upload-image` 는 `UPLOADS_KV`(Workers KV) 바인딩이 있으면 사진을 거기에 저장하고
`https://camping-food-helper.luxrank.workers.dev/api/uploads/secret-gardens/<파일명>` 주소를 돌려줍니다.
그 주소는 같은 워커가 `GET`/`HEAD` 로 내려 주며(1년 캐시, `nosniff`), 키는 `secret-gardens/` 아래만 허용합니다.
바인딩이 없으면(Express 로컬 실행·Vercel 함수) 기존 Firebase Storage 경로를 그대로 씁니다.

- 무료 한도(2026-11 기준): 저장 1GB, 읽기 10만 회/일, 쓰기 1,000 회/일 — 카드 등록·구독 없이 동작합니다.
- 네임스페이스: `camping-food-helper-uploads` (대시보드 Workers KV → 네임스페이스 생성)
- 바인딩: `wrangler.jsonc` 의 `kv_namespaces` → `{ "binding": "UPLOADS_KV", "id": "<네임스페이스 ID>" }`
- 나중에 R2 로 옮기려면 `r2_buckets` 에 `UPLOADS_BUCKET` 을 추가하면 됩니다(코드는 R2 바인딩을 먼저 본다).
