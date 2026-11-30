# 키프 Keep

친구·지인과의 약속(돈 빌려주기, 물건 대여, 역할 분담, 경비 정산)을 **약속증서**로 남기고, 기한이 지나면 **단계적으로 재촉**하도록 돕는 모바일 웹앱(PWA)입니다. 멀티모달콘텐츠 수업 MVP를 실제 사용 가능한 수준으로 고도화하는 중입니다.

- 배포 주소: https://qkrwpgns-prog.github.io/keep/
- 이전 버전(이 기기에만 저장): https://qkrwpgns-prog.github.io/keep/legacy/ — 원본은 `legacy/`에 그대로 보존
- 진행 계획: [`docs/PLAN.md`](docs/PLAN.md)

> 키프는 약속의 증거를 남기고 이행을 돕는 도구입니다. 법률 자문이 아니며, 증서는 공증·강제집행력이 있는 문서가 아닙니다.

## 구조

| 위치 | 내용 |
|---|---|
| `src/` | React + TypeScript 프론트엔드 (해시 라우터 `#/p/공유코드`, PWA) |
| `supabase/functions/_shared/domain/` | 증서·금액 한글 표기·조사·날짜(KST)·규칙 기반 추출·확인코드 등 **프론트와 서버가 함께 쓰는** 순수 함수 |
| `supabase/functions/_shared/actions.ts` | 상태 변경(서명·요청·신고·확인 등) 핵심 로직 |
| `supabase/functions/*/index.ts` | Edge Function: `promise-action`(유일한 쓰기 경로), `promise-public`(로그인 전 미리보기), `account`(탈퇴), `cron-daily`(매일 09:00 단계 점검), `notify-flush`(15분마다 알림 큐 발송) |
| `supabase/migrations/` | 스키마·RLS·해시 체인 트리거·서버 전용 함수 |
| `tests/unit` · `tests/db` | 단위 테스트 · 로컬 PostgreSQL로 RLS와 두 계정 흐름 통합 테스트 |
| `legacy/` | 기존 단일 파일 버전 |

### 보안 설계 요약
- 클라이언트는 **읽기만** 합니다(RLS: 약속 당사자만). 상태 변경·서명은 모두 Edge Function → `keep_commit()` 한 트랜잭션.
- `events`는 INSERT만 가능하고, 해시 `sha256(prev_hash + JCS(payload) + created_at)`를 DB 트리거가 계산합니다. 서버 권한으로도 수정·삭제가 막혀 있습니다.
- 상대의 IP·UA·서명 파일 경로는 열 권한으로 가려져 있고, 서명 파일은 비공개 버킷에서 서버만 읽습니다.
- 이자·연체이자는 연 20% 초과 입력을 프론트·서버·DB CHECK에서 3중으로 막습니다.

## 로컬 개발

```bash
npm ci
```

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

`http://localhost:5173/keep/` 에서 열립니다. 로그인·서명은 Supabase 프로젝트가 설정돼 있어야 동작합니다(아래 준비물).

### 검사

```bash
npm run typecheck && npm run lint && npm test
```

DB·RLS 통합 테스트는 로컬 PostgreSQL 16이 필요합니다(기본 `postgres://postgres:postgres@localhost:5432/postgres`, `TEST_PG_ADMIN_URL`로 변경). 테스트용 DB `keep_test`를 매번 새로 만들고 Supabase 흉내 장치(`supabase/tests/supabase_shim.sql`)와 마이그레이션을 올립니다.

```bash
npm run test:db
```

Edge Function 타입 검사(Deno):

```bash
npm run check:functions
```

## 환경 변수

**프론트 (`.env.local`, 공개 값만)**

| 이름 | 설명 |
|---|---|
| `VITE_SUPABASE_URL` | Supabase Project URL |
| `VITE_SUPABASE_ANON_KEY` | publishable(anon) 키. **service_role 키는 절대 넣지 마세요** |
| `VITE_PUBLIC_BASE_URL` | 공유 링크·QR 기준 주소 `https://qkrwpgns-prog.github.io/keep/` |
| `VITE_VAPID_PUBLIC_KEY` | (2단계) Web Push 공개키 |

**Edge Function (Supabase secrets)** — `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`는 자동 주입됩니다.

| 이름 | 단계 | 설명 |
|---|---|---|
| `APP_ORIGINS` | 1 | CORS 허용 출처(쉼표 구분). 기본값 `https://qkrwpgns-prog.github.io,http://localhost:5173,http://localhost:4173` |
| `ANTHROPIC_API_KEY` | 3 | Claude API 키(없으면 AI 없이 규칙·템플릿으로 동작) |
| `AI_MODEL_FAST` · `AI_MODEL_SMART` · `AI_DAILY_LIMIT` · `AI_GLOBAL_DAILY_LIMIT` | 3 | 선택. 기본값 `claude-haiku-5-5`(추출·재촉·캡처 판독) · `claude-opus-5-5`(촉구서) · `30`(사용자당 하루 호출 수) · `300`(서비스 전체 하루 호출 수) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | 2 | Web Push 키 쌍 |
| `SMTP_USER`, `SMTP_PASS` (`SMTP_FROM`, `SMTP_HOST`, `SMTP_PORT` 선택) | 2 | 알림 메일(Gmail 주소·앱 비밀번호, 465 포트) |
| `APP_BASE_URL` | 2 | 알림 속 링크 기준 주소(기본 `https://qkrwpgns-prog.github.io/keep/`) |
| `ADMIN_EMAILS` | 5 | 운영자 로그인 이메일(쉼표 구분). 이 계정만 설정 → '운영자 · 신고 처리' 화면(`#/admin`)을 볼 수 있어요 |

## 준비물 설정 (1단계)

### 1) Supabase 대시보드
1. **Authentication → URL Configuration**
   - Site URL: `https://qkrwpgns-prog.github.io/keep/`
   - Redirect URLs: `https://qkrwpgns-prog.github.io/keep/`, `http://localhost:5173/keep/`
2. **Authentication → Sign In / Providers → Email**: 켜기
3. **Authentication → Emails → Templates → Magic Link**: 본문에 인증 코드가 보이도록 `{{ .Token }}`을 넣어 주세요. 예)
   `<h2>키프 로그인 코드</h2><p>아래 코드를 키프 화면에 입력해 주세요.</p><p style="font-size:28px;letter-spacing:6px"><b>{{ .Token }}</b></p>`
   - 처음 로그인하는 이메일에는 **Confirm signup** 템플릿이 쓰이니 그 템플릿에도 똑같이 `{{ .Token }}`을 넣어 주세요.
   - 코드 길이는 Sign In / Providers → Email → **Email OTP Length**에서 정합니다(키프는 6~10자리 모두 받음).
   (카톡 안에서 메일의 링크를 누르면 다른 브라우저가 열려 로그인이 이어지지 않아서, 키프는 **코드 입력**을 씁니다.)
4. **Authentication → Emails → SMTP Settings** (Gmail SMTP, 무료)
   - 먼저 Google 계정 → 보안 → **2단계 인증** 켜기 → **앱 비밀번호** 만들기(16자리)
   - Host `smtp.gmail.com`, Port `465`, Username = Gmail 주소, Password = 앱 비밀번호, Sender email = 같은 Gmail 주소, Sender name `키프`
   - Gmail은 하루 발송 한도(일반 계정 약 500통)가 있어 시연·소규모 사용에 맞습니다.

### 2) 배포
- GitHub 저장소 **Settings → Pages → Source: GitHub Actions**
- `main`에 병합되면 `.github/workflows/deploy.yml`이 빌드해 Pages에 올립니다.
- Supabase 자동 배포(선택): 저장소 **Settings → Secrets and variables → Actions → Secrets**에
  - `SUPABASE_ACCESS_TOKEN`: supabase.com → 우측 상단 계정 → **Access Tokens** → Generate
  - `SUPABASE_DB_PASSWORD`: 프로젝트 만들 때 정한 DB 비밀번호
  를 넣으면 마이그레이션과 Edge Function도 함께 배포됩니다. 넣지 않으면 아래처럼 수동으로 배포하세요.

```bash
npx supabase@3.1.0 login
```

```bash
npx supabase@3.1.0 link --project-ref gwtpmwzxbxoujckhbttc
```

```bash
npx supabase@3.1.0 db push --remote
```

```bash
npx supabase@3.1.0 functions deploy --use-api
```

## 알림 설정 (2단계)

1. **Edge Function 비밀값**: Supabase → **Edge Functions → Secrets → Add new secret**
   - `SMTP_USER`: 로그인 메일에 쓴 Gmail 주소
   - `SMTP_PASS`: 같은 Gmail의 앱 비밀번호(16자리, 공백 없이)
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`: 따로 전달한 `vapid-keys.txt`의 값(공개키는 프론트에도 이미 들어 있음)
2. **예약 작업**: `main`에 병합하면 마이그레이션이 pg_cron·pg_net을 켜고 두 작업을 등록합니다. Supabase → **Integrations → Cron**에서 `keep-daily`(매일 00:00 UTC = 09:00 KST), `keep-flush`(15분마다)가 보이면 정상입니다.
3. **휴대폰 알림 받기**: 키프 → 설정 → '이 기기 알림 켜기'. iPhone은 사파리 공유 → 홈 화면에 추가 후 홈 화면 아이콘으로 열어야 켤 수 있고, 카톡 인앱 브라우저에서는 앱 알림이 안 돼서 이메일로 보냅니다.

**규칙**: D-3·D-day는 B에게 자동 알림, D+3·D+7·D+14는 A에게 "재촉할 때예요" 안내만 하고 실제 재촉은 A가 문구를 확인하고 보낼 때만 나갑니다. 같은 단계는 한 번만 보낼 수 있고(DB 고유 제약), 밤 21시~아침 9시(KST)에는 보내지 않고 9시로 미룹니다. 날짜에 맞춘 알림(3일 전·당일·재촉 안내·회차)은 받는 사람이 설정에서 고른 시각(9~20시)에 보냅니다. B는 약속별로 알림을 끄거나 신고할 수 있습니다. 욕설·협박·과장된 법적 위협 표현은 보내기 전에 막습니다.

**신고 처리**: 운영자(`ADMIN_EMAILS`)는 `#/admin`에서 신고 사유와 실제로 보낸 재촉 문구, 작성자의 누적 신고 수를 보고 ① 이 약속의 재촉·촉구서·자동 알림 멈추기 ② 작성자의 모든 약속 재촉을 n일 정지 ③ 기각 중에서 처리합니다. 멈춤·정지는 DB 트리거가 막아서 우회할 수 없고, 멈춤은 증거 기록(해시 체인)에 남습니다. 처리 결과는 신고한 사람에게, 조치했다면 작성자에게도 알림이 갑니다. 증서와 기록 자체는 지우지 않습니다.

**받을 돈·갚을 돈**: 홈 위쪽 카드와 `#/money` 화면에서 서명이 끝난 돈 약속의 남은 금액을 받을 돈(내가 작성자)·갚을 돈(내가 상대방)으로 나눠 보여 줍니다. 확인된 상환만 갚은 것으로 치고, 분할이면 다음 회차 날짜·금액, 기한 지난 금액, 사람별 순액(같은 이름끼리 받을 돈 − 갚을 돈)을 함께 보여 줍니다. 시연·서명 대기 약속은 빼고 서명 대기 금액은 따로 알려 줍니다.

**변제(이행) 완료 확인서**: 약속이 완료되면 완료 카드에서 '변제 완료 확인서 PDF'(물건은 반환, 할 일은 이행, 정산은 정산 완료 확인서)를 받을 수 있습니다. 작성자가 완료를 확인한 서버 시각, 확인된 상환 내역과 합계, 완료 기록 해시·원 증서 확인코드, 해시 사슬 검사 결과가 들어갑니다. 손글씨 서명을 다시 붙이지 않고 '작성자 계정의 완료 확인 기록으로 만든 문서'라고 밝힙니다. 다 갚은 쪽(B)이 증명용으로 보관하기 좋습니다.

**송금 바로가기**: 작성자가 설정에 토스 아이디(toss.me)나 카카오페이 송금 링크(qr.kakaopay.com)를 적어 두면, 받을 돈 약속의 상대방 화면에 '보내기' 카드가 생깁니다(보낼 금액 = 다음 회차 또는 남은 금액, 계좌 복사·금액 복사·토스(금액 자동 입력)·카카오페이 버튼). 사업자 연동이나 비공식 앱 주소 없이 공식 개인 송금 링크만 쓰고, 키프는 돈을 직접 보내거나 보관하지 않습니다. 링크는 본인만 수정할 수 있고 상대방에게는 당사자 확인 뒤 서버로만 전달됩니다.

**반복 약속**: 돈 약속(차용·정산)을 만들 때 '매주·매달 같은 금액을 반복해서 갚기'를 켜면 회당 금액·횟수(2~24회)·첫 날짜로 회차를 만들고, 총액과 마지막 날짜(기한)를 자동으로 채웁니다(매달 31일처럼 없는 날은 그 달 마지막 날). 분할과 같은 회차 구조라 회차별 D-3·당일 알림, 상환 장부, 받을 돈 현황, 마지막 회차 확인 시 완료가 그대로 동작합니다. 증서에는 '반복: 매달 25일 50,000원씩 12회'와 회차 목록이 들어가고 해시에 포함됩니다.

**전자소송 제출 준비 묶음**: 기한이 지난 진행 중 약속에서 작성자는 증서 카드의 '전자소송 제출용 묶음(ZIP)'으로 ① 증거목록(호증·증거명·작성일·입증취지 예시) ② 호증별 PDF(갑 제1호증 약속증서, 제2호증 전자서명·증거 기록 해시 사슬, 제3호증 이행 촉구 기록, 제4호증의n 송금 캡처 — 쪽마다 호증 표시) ③ 청구 내용 정리(원금·확인된 변제액·남은 금액·경과일·촉구 횟수, 참고용)를 받습니다. 법률 자문이 아니며 실제 제출은 법원 전자소송 사이트에서 직접 해야 한다는 안내와 대한법률구조공단(132) 상담 안내를 함께 넣었습니다. ZIP은 `fflate`(MIT)로 브라우저에서 만듭니다.

**이름 입력 서명(접근성)**: 손으로 서명하기 어려운 사람(손떨림, 화면 낭독기 사용 등)은 서명 칸 아래 '이름 입력으로 서명'을 골라 증서에 적힌 이름을 똑같이 입력해 서명할 수 있습니다(띄어쓰기는 무시). 서명 시각·계정·기기 정보는 손글씨와 똑같이 기록되고, 서명 파일·증거 기록·증서·PDF에는 '이름 입력 서명'으로 표시됩니다. 인터넷이 끊기면 화면 위에 안내가 뜨고, 쓰던 초안은 기기에 남습니다.

**오류 감시**: 서버 함수에서 예상치 못한 오류가 나면 `error_log`에 남기고 운영자(`ADMIN_EMAILS`)에게 메일을 보냅니다(같은 함수는 30분에 한 번, 이메일·토큰·키는 가림). 매일 9시 점검과 15분 발송 작업은 결과를 `job_runs`에 남기고, 15분 발송 끝의 감시가 '매일 점검이 26시간째 성공하지 않음', '발송이 한꺼번에 실패(SMTP·푸시 키 확인)'를 알립니다. 운영자 화면 '서비스 상태'에서 마지막 성공 시각, 최근 오류, 하루 발송 실패 수를 봅니다. 외부 유료 도구(Sentry 등) 없이 동작합니다.

**음성으로 약속 만들기**: 새 약속 1단계의 '🎤 말로 입력'을 누르고 “민수한테 30만 원 빌려줬고 다음 달 15일까지 갚기로 했어”처럼 말하면 받아 적어 `이름: 내용` 한 줄로 대화 칸에 붙입니다. 이후는 대화 붙여넣기와 같아서 AI(로그인 시) 또는 규칙 기반으로 증서를 채웁니다. 브라우저 내장 음성 인식(Web Speech API, 무료)을 쓰며, 목소리는 브라우저 회사(크롬 Google, 사파리 Apple)가 글자로 바꾸고 키프는 글자만 받습니다. 지원하지 않는 브라우저에서는 키보드 받아쓰기를 안내합니다. `node tests/e2e/voice-check.mjs`가 가짜 음성 인식기로 받아쓰기 → 추출까지 확인합니다.

**영수증으로 여러 명 정산**: 경비 정산의 '여러 명에게 한 번에'에서 '🧾 영수증 사진으로 채우기'를 누르면 Claude(빠른 모델)가 영수증의 최종 결제 금액·가게·날짜·품목을 읽어 총액과 제목(‘가게 정산’)을 채우고, 멤버 수대로 나눈 금액이 바로 보입니다. 카드·승인·전화번호 같은 긴 숫자는 가리고, 영수증 사진은 저장하지 않습니다. `node tests/e2e/receipt-check.mjs`가 가짜 AI 응답으로 확인합니다.

**먼저 요청하기**: 빌리는(약속하는) 쪽이 홈의 '빌리는 쪽이에요 · 먼저 요청하기'(`#/ask`)에서 내용을 정리해 요청 링크(`#/r/코드`)를 보냅니다. 받은 사람이 링크를 열어 '수락하고 증서 쓰기'를 누르면 요청 내용으로 채워진 증서 쓰기 화면이 열리고, 수락한 사람이 작성자로 서명하면 요청자에게 알림이 갑니다. 이 증서는 서버가 요청자의 로그인 이메일을 지정해 두어 요청자만 서명할 수 있습니다(클라이언트가 보낸 이메일은 무시). 거절하면 사유와 함께 요청자에게 알리고, 요청자는 답이 오기 전 취소할 수 있습니다. 요청은 하루 10개까지, 요청자 이메일은 미리보기에 나오지 않습니다.

**접근성 검수**: `npm run test:a11y`(빌드 후 `vite preview` 실행 상태)가 axe-core로 주요 화면 12개를 밝은·어두운 테마에서 WCAG 2.1 A·AA 기준으로 검사합니다. 글자 대비 4.5:1 이상, 모든 입력칸·선택 상자·진행 막대에 이름, 키보드 초점 테두리를 갖췄고 현재 위반 0건입니다. 손글씨가 어려운 사람은 이름 입력 서명을 쓸 수 있습니다. 화면 낭독기(VoiceOver·TalkBack)로 직접 써 보는 검수는 실기기에서 따로 해야 합니다.

**배포 후 자동 점검**: `main`에 병합해 배포가 끝나면 `deploy.yml`의 `smoke` 작업이 `tests/smoke/smoke.mjs`로 실제 서버를 한 바퀴 점검합니다. 웹앱 열림 → 서버 함수 응답 → 점검 전용 계정 두 개(`smoke-a/b@keep.invalid`)로 로그인 → 증서 작성·서명 → 로그인 전 미리보기 → 연결 → 서명·확정 → 확인코드·증거 기록 사슬 → 미로그인 차단까지 확인합니다. 점검 약속은 시연 약속이라 목록·통계·자동 알림에서 빠지고, 점검 계정은 이메일 알림이 꺼져 메일이 나가지 않습니다. 서버 키는 `SUPABASE_ACCESS_TOKEN`으로 그때그때 가져와 로그에서 가립니다. 결과는 운영자 '서비스 상태'의 '배포 후 자동 점검'에 보이고, 실패하면 Actions가 빨갛게 표시되며 GitHub가 저장소 주인에게 메일을 보냅니다.

**상대방 서명까지(B 진입 퍼널)**: 서명 요청 링크를 받은 사람이 ① 링크 열기 → ② 동의·인증 코드 요청 → ③ 로그인 → ④ 약속 연결 → ⑤ 서명 중 어디서 멈추는지 운영자 화면에서 7/30/90일 단위로 봅니다. 약속별로 단계 도달 시각·횟수만 남기고 누가·어디서 열었는지는 기록하지 않습니다(시연·가져온 기록 제외). 상대방 흐름은 '동의하고 인증 코드 받기' 한 번으로 동의와 로그인 시작을 합치고, 연결되면 서명 칸이 바로 열려 약 10번이던 조작을 6번으로 줄였습니다.

## AI (3단계)

Claude API는 Edge Function `ai`에서만 호출하고, 키는 Supabase Secrets(`ANTHROPIC_API_KEY`)에만 둡니다. 화면 코드와 저장소에는 키가 없습니다.

| 기능 | 모델 | 대체 경로(키 없음·한도 초과·응답 검증 실패) |
|---|---|---|
| 대화 글·카톡 캡처 → 증서 초안 | `AI_MODEL_FAST` | 규칙 기반 추출(`ruleExtract`) |
| 재촉 메시지 3안(관계·어조·이전 메시지 반영) | `AI_MODEL_FAST` | 재촉 템플릿(`nudgeBank`) |
| 송금 완료 캡처 판독 → 약속·남은 금액과 비교 | `AI_MODEL_FAST` | 금액·날짜 직접 입력 |
| 이행 촉구서 초안(스트리밍) | `AI_MODEL_SMART` | 촉구서 템플릿(`noticeText`) |

- 모든 응답은 JSON 스키마(구조화 출력)로 받고 서버에서 다시 검사합니다. 원문에 없는 이름·인용은 비우고, 금지어가 있는 재촉 문구는 템플릿으로 바꾸고, 촉구서에는 '법률 자문 아님' 문구를 보장합니다.
- 화면에는 "AI가 채운 내용이에요, 확인해 주세요"를 표시하고, 보내기·완료 처리는 항상 사람이 확인한 뒤에만 됩니다.
- 사용자당 하루 30회(`AI_DAILY_LIMIT`), 서비스 전체 하루 300회(`AI_GLOBAL_DAILY_LIMIT`). 어느 쪽이든 넘으면 Claude를 부르지 않고 규칙·템플릿으로 채웁니다(설정 화면에 오늘 사용량 표시). 대략 비용: 추출·재촉·판독 1회 $0.001 미만, 촉구서 1회 약 $0.04.
- 촉구서는 상위 모델이 거절하면 같은 요청을 대체 모델로 이어 처리하는 서버 측 대체(fallbacks) 설정을 켜 두었습니다.

**설정**: Anthropic Console → API Keys → Create Key → Supabase → Edge Functions → Secrets에 `ANTHROPIC_API_KEY`로 저장. 지출 한도는 Console → Limits에서 낮게 걸어 두세요.

## 상환 장부·여러 명 정산·증거 PDF·캘린더 (5단계)

- **상환 장부**: 돈 약속은 확인된 상환을 건별로 쌓아 남은 금액과 진행률을 보여 줍니다. B의 이행 신고를 A가 확인하거나, A가 '직접 받은 금액 기록'으로 남길 수 있고, 다 받으면 자동으로 완료됩니다. 분할을 수락하면 회차마다 D-3·당일(B), D+3(A) 알림이 갑니다.
- **여러 명 정산**: 새 약속 → 경비 정산 확인서 → '여러 명에게 한 번에'. 총액과 멤버를 넣고 한 번 서명하면 멤버별 확인서와 공유 링크가 만들어지고, '정산 현황' 화면에서 링크·QR을 보내고 진행을 봅니다(10원 단위로 나누고 남는 돈은 내 몫 또는 첫 멤버).
- **증거 묶음 PDF**: 약속 화면 → 약속증서 → '증거 묶음 PDF'. 증서, 서명(획을 벡터로), 서명 메타데이터(시각·IP·기기·동의), 이벤트 해시 체인과 각 해시, 첨부 송금 캡처를 담습니다. 한글 폰트는 나눔명조·나눔고딕에서 파생한 Keep Serif/Sans(SIL OFL, `public/fonts`)를 내장합니다.
- **캘린더**: 진행 중 약속 화면의 '캘린더에 기한 추가'로 .ics 파일을 받습니다(분할이면 남은 회차별, 전날 오전 9시 알림).

## 데이터 백업과 복구

`.github/workflows/backup.yml`이 매주 일요일 03:17(KST)에 DB 구조(`schema.sql`)와 데이터(`data.sql`: public·auth·storage 목록·private)를 내려받아 **AES-256으로 암호화**한 뒤 Actions 아티팩트로 90일 보관합니다. 저장소가 공개라 아티팩트를 다른 사람도 받을 수 있으므로, 암호 없이는 올리지 않고 실패하게 했습니다. Actions → '주간 DB 백업' → Run workflow로 바로 실행할 수도 있습니다.

준비(무료): GitHub 저장소 Settings → Secrets and variables → Actions에 `BACKUP_PASSPHRASE`(20자 이상)를 추가합니다. **이 암호를 잃어버리면 백업을 풀 수 없으니** 비밀번호 관리자 등에 따로 보관하세요. `SUPABASE_ACCESS_TOKEN`·`SUPABASE_DB_PASSWORD`는 배포용으로 이미 있는 값을 씁니다.

복구 순서:
1. Actions 실행 결과에서 `keep-db-날짜` 아티팩트를 내려받아 압축을 풉니다(`.tar.gz.gpg`, `.sha256`).
2. `BACKUP_PASSPHRASE='암호' scripts/restore-backup.sh keep-db-날짜.tar.gz.gpg` → 체크섬 확인 후 `restore-keep-db-날짜/`에 `schema.sql`·`data.sql`이 풀립니다.
3. 새 Supabase 프로젝트(또는 로컬 DB)에 구조 → 데이터 순서로 넣습니다. 데이터는 트리거를 끈 채로 넣어야 증거 기록의 해시가 다시 계산되지 않습니다.
   - `psql "<연결 문자열>" -f schema.sql`
   - `psql "<연결 문자열>" --single-transaction -c 'SET session_replication_role = replica' -f data.sql`
4. 넣은 뒤 앱의 '위변조 확인'이나 증거 PDF로 해시 사슬이 이어지는지 확인합니다.

한계: Storage의 파일(서명 벡터 JSON, 송금 캡처)은 이 백업에 들어가지 않습니다. 서명 파일의 SHA-256 지문은 DB에 남아 있어 증서 확인코드 검증은 되지만, 서명 그림 자체는 복구되지 않습니다.

## 이전 버전 데이터 옮기기
주소가 `ulsang4-dev.github.io` → `qkrwpgns-prog.github.io`로 바뀌어 예전 브라우저 저장소는 자동으로 넘어오지 않습니다.
1. 예전 주소에서 홈 아래 **백업 저장** → JSON 파일 저장
2. 새 키프에 로그인 → **설정 → 이전 버전 약속 가져오기**에서 파일 선택
   - 양쪽 서명이 있던 증서는 기존 확인코드를 다시 계산해 일치하면 '확인코드 일치'로 표시됩니다.
   - 가져온 약속은 내 계정에만 연결되고, 상대는 약속 화면의 공유 링크로 들어와 연결할 수 있습니다.

## 시연 방법
### 혼자 시연하기 (시연 모드)
1. 로그인 → **설정 → 시연 모드 켜기**
2. 홈의 **시연 약속** 칸에서 예시(돈 빌려주기·물건 대여·조별과제 역할·여행 경비 정산·모호한 대화)를 누르면, A·B 서명까지 끝난 진행 중 약속이 만들어집니다(같은 계정이 두 역할).
3. 약속 화면 위 **시연 도구**에서
   - **시간 되감기**: 실제 / D-3 / D-day / D+3 / D+7 / D+14 — 재촉 단계, 기본 날짜, 서버 판정이 모두 이 날짜를 따릅니다.
   - **화면 전환**: A 작성자 ↔ B 상대방
   - **오전 9시 점검 지금 실행**: 그 날짜에 맞는 알림(D-3·D-day는 B, D+3·D+7·D+14는 A)을 실제 기기·이메일로 보냅니다. 시연 약속은 밤에도 바로 보냅니다.
4. 예: D-3 → 점검 실행(알림 확인) → D+3 → 점검 실행 → A 화면에서 재촉(AI 문구) 보내기 → B 화면에서 받은 알림 확인 → D+14 → 촉구서 AI 초안 → B 화면에서 이행 신고(송금 캡처) → A 화면에서 완료.

시연 약속에는 '시연' 표시가 붙고 일반 목록·통계·전체 크론에서 빠집니다. 증거 기록에는 실제 서버 시각과 시연 날짜가 함께 남습니다.

### 두 계정으로 시연하기
서로 다른 이메일 두 개로 실제 흐름을 보여 줄 수 있습니다.
1. 계정 A: 새 약속 → 예시 → 증서 초안 만들기 → 서명 → QR/링크
2. 계정 B(다른 브라우저나 카톡 인앱): 링크 열기 → 증서 확인 → 개인정보 동의 → 로그인 → 서명
3. A 화면이 자동으로 '진행 중'으로 바뀌고 같은 확인코드가 보입니다.
4. B: 이행 완료 신고 → A: 받았어요 → 완료 카드
