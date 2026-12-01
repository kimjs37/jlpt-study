# JLPT PASS — Codex 작업 인수인계

기준일: 2026-12-01 | 기준 소스: `jlpt-pass-meaning-update.zip` | 목적: 기존 프로젝트를 이어서 보완하고 GitHub Pages + Cloudflare Workers/D1 자동 배포까지 완료

## 1. Codex에 전달할 실행 지시

이 문서와 함께 제공한 ZIP을 작업 디렉터리에 압축 해제한 후 기존 프로젝트를 이어서 개발하라. 최초에 `AGENTS.md`, `README.md`, `DEPLOY.md`, 두 package.json 및 lockfile, 실제 소스와 보고서를 읽고 현재 상태를 재현하라. 아래 확정 요구사항을 기준으로 구현·검증·배포를 진행하되 이미 구현된 기능을 처음부터 다시 작성하지 말라. 우선순위는 한국어 선택지 의미 보완 및 전체 빌드/로컬 통합테스트, 환경변수 기반 배포 자동화, 실제 운영 반영 순이다. 작업 범위와 영향, 검증 결과를 명확히 기록하고, 수행하지 못한 작업은 완료로 처리하지 말라.

## 2. 프로젝트 및 배포 대상

| 항목 | 값 / 상태 |
|---|---|
| GitHub 대상 (가장 최근 명시) | https://github.com/kimjs37/jlpt-study |
| 반영 브랜치 | `main` (직접 반영 요청) |
| 목표 Pages 주소 | https://kimjs37.github.io/jlpt-study/ |
| FE | React 19 + Vite 7, GitHub Pages |
| BE | NestJS 11 + TypeScript, Cloudflare Workers |
| DB | Cloudflare D1, 바인딩 `DB` |
| Worker/D1 기본 이름 | `jlpt-study-progress` |
| 최초 대화의 D1 ID (참고용, 자동 적용 금지) | `d8747db7-4156-4c48-992e-0f1977383acd` |
| 신규 Cloudflare Account ID / D1 ID / Worker URL | 미확정 |
| GitHub/Cloudflare 인증 정보 | 미설정·미제공 |

이전에는 GitHub와 Cloudflare 계정을 변경한다고 했으나, 이후 GitHub는 최초 저장소 `kimjs37/jlpt-study`의 main에 반영하라고 명시했다. 최신 명시를 GitHub 대상 기준으로 삼되, 실제 원격 인증 계정·권한 및 브랜치 상태를 검증한다. Cloudflare는 새 계정 사용 예정이며 정확한 대상은 확정되지 않았다. 과거 D1 ID를 그대로 쓰지 말고 사용자에게 실제 계정 선택/인증이 필요한 경우에만 요청한다. 최초 계정에서 users/sessions/account_study_progress 생성 완료했다는 사용자 진술은 있으나 현재 원격 스키마 및 Worker 상태는 직접 검증하지 않았다. 기존 DB와 학습 기록을 삭제·초기화하지 말 것. 기존 DEPLOY.md는 신규 저장소/수동 배포 안내이므로 최신 대상과 자동화 요구에 맞춰 갱신할 것.

## 3. 확정 요구사항 / 완료 기준

| ID | 요구사항 | 수용 기준 | 현재 상태 |
|---|---|---|---|
| R01 | N1~N5 / 어휘·문법·독해 | 등급당 1,000 / 500 / 500, 총 10,000문제 보존. 이전 5,500문제 기준은 폐기 | 코드 반영·테스트 통과 |
| R02 | 실제 JLPT에 가까운 문제 형식 | 4지선다, 등급별 실제 지시문 형식, 필요한 밑줄 표시, 영어 보기 대신 일본어/한국어 맥락에 맞는 보기 | 기존 구현 유지, 전체 문항 검수 필요 |
| R03 | 후리가나 | N3~N5 표시, N1~N2 기본 미표시; 읽기 평가 정답을 미리 노출하지 않음 | 렌더링 구현, 브라우저 검증 필요 |
| R04 | 100문제 묶음 | 15개 등급×분류 조합 각각 독립 관리. 어휘 10묶음, 문법·독해 각 5묶음. 전체 100묶음 | 코드 반영·테스트 통과 |
| R05 | 무작위 문제 구성 | 조합별 전체 문제를 무작위 순열로 생성, 한 회차 내 중복 없이 100문제씩 순차 진행, 묶음 완료 후 다음 묶음, 전체 소진 후 재셔플 | 코드 반영·테스트 통과 |
| R06 | 선택지 랜덤 | 정답 및 오답의 표시 위치를 매 출제·다시 풀기·오답노트·시험 비율 연습에서 무작위 결정. 번호 1~4는 고정. 같은 순서가 우연히 재현되는 것은 허용 | 코드 반영, 브라우저 회귀 확인 필요 |
| R07 | 학습 재개 | 로그인 후 계정별 묶음 순열/회차/묶음 번호/진도/오답/통계 복구; 등급 및 분류 변경 시 해당 진도 유지 | 모델 테스트 통과, 원격 저장 미검증 |
| R08 | 모든 선택지 의미 | 정답 확인 후 4개 선택지마다 정확한 한국어 의미/용법/문장 해석 표시. 읽기용 오답은 잘못된 독음이라는 명확한 설명, 실제 단어 뜻을 지어내지 않음. 모든 잠재 후보(5번째 후보 포함) 검증. 미등록·영어 원문·사전 링크 대체 0건 | 부분 구현, 최우선 보완 |
| R09 | 회원가입/로그인/로그아웃 | 아이디·비밀번호 기반; 유저명만으로 기록 조회 불가. 가입 중복 및 잘못된 비밀번호 처리 | UI/API 구현, 런타임 미검증 |
| R10 | 계정별 서버 기록 | 인증 세션의 user_id 기준 D1 저장/조회. 다른 계정 접근 차단, 세션 만료/로그아웃 후 접근 차단, 저장 충돌 처리 | 코드 및 SQL 구현, 통합테스트 필요 |
| R11 | 기존 학습 편의 | 다시 풀기, 오답노트, 누적 풀이·정답률, 오늘 푼 문제, 연속 학습일, 정답률 초기화, 로딩 상태, 시험 비율 연습 유지 | 구현 유지, 회귀 필요 |
| R12 | 데이터 보존 | 원본 문제 ID/순서/출처 보존; 기존 DB 데이터 삭제 금지; 이전 브라우저/JSON 기록 명시적 가져오기. 계정 간 서버 DB 이관은 소유권 검증/백업 후 별도 작업 | 기본 구현, 실제 이관 미진행 |
| R13 | 환경변수 기반 배포 | 계정별 설정값과 인증을 코드에서 분리. .env.example, 로컬 비밀값 제외, GitHub Secrets/Variables, 설정 검증 | 설계만 완료 |
| R14 | main 자동 배포 | 테스트 → FE/BE 빌드 → 비파괴 D1 migration → Worker 배포 → API 검증 → Pages 배포 → 운영 검증. 실패 시 중단 | Pages workflow만 존재, 전체 CI/CD 미구현 |
| R15 | 운영 검증 | 실제 Pages 및 Worker, 계정 A/B 분리, 재로그인/다른 브라우저 복구, 100문제 경계, 해설, 자동 배포 반복, 데이터 보존 | 미진행 |

혼합 시험 비율 연습과 오답노트는 기존 별도 모드로 유지한다. 일반 학습 묶음의 진도와 혼합 시험/재풀이 기록의 상호 영향은 현재 코드의 의도와 기존 기능을 검증하고 필요 시 명시적으로 개선한다. 이전 대화에서 요구하지 않은 기능(비밀번호 재설정, 이메일 인증, 탈퇴 등)은 이번 범위 외이다.

## 4. 현재 소스 위치 및 구현 내역

| 경로 | 역할 |
|---|---|
| `frontend/App.jsx` | 인증 UI, 계정 학습 기록 불러오기/저장, 로딩 및 상태 관리 |
| `frontend/study/model.js` | 100문제 묶음, Fisher–Yates 셔플, 순열/회차/진도, 오답·통계·복구 |
| `frontend/study/bank.js`, `bank-data.js` | 문제은행/ID, 등급별 유형, 기존 10,000문제 |
| `frontend/study/Question.jsx`, `question-prompt.js`, `Study.jsx` | 문제 화면, 후리가나·밑줄·해설·묶음 진행 표시 |
| `frontend/study/meanings.js`, `meanings-ko.js` | 한국어 뜻 우선 매핑, 어휘·독음·문법·독해 해설, 원문/누락 구분 |
| `frontend/study/records.js` | API 호출, Bearer 인증, 이전 브라우저 기록 읽기 |
| `api/src/auth/*` | 가입·로그인·로그아웃, PBKDF2-SHA256 해시(100,000회), 랜덤 salt, 세션 토큰 해시, 7일 만료, 요청 제한 |
| `api/src/progress/*` | 인증 계정 ID 기반 상태 저장/조회, DTO 검증, revision 충돌(409) |
| `api/src/worker.ts` | Worker HTTP 브리지 및 Origin 검사/CORS |
| `api/migrations/0000_study_progress.sql` | 기존 이름 기반 테이블 보존 |
| `api/migrations/0001_accounts.sql` | users, sessions, account_study_progress, auth_limits |
| `api/wrangler.toml` | 현재 placeholder D1 ID, PAGE_ORIGIN, DB 바인딩 및 Node 호환 설정 |
| `.github/workflows/pages.yml` | main/dev Pages 자동 배포; Worker 배포·DB 마이그레이션은 미포함 |
| `tests/study.test.mjs` | 학습·의미 매핑 자동 테스트 7건 |
| `scripts/audit-meanings.mjs` | 모든 잠재 보기 의미 검사 및 보고서 출력 |
| `reports/meaning-audit.json`, `meaning-unresolved.csv` | 의미 보완 현황 및 실제 보완 대상 |
| `frontend/public/question-bank-notice.txt` | 문제은행 출처 및 라이선스 (반드시 유지) |

API: POST /api/register, /api/login, /api/logout; GET/PUT /api/progress. 인증 토큰은 현재 브라우저 메모리에만 있으므로 새로고침 후 재로그인한다(학습 기록은 서버에 유지). CORS는 정확한 Origin 헤더를 요구하므로 CLI 통합테스트도 허용 Origin을 보내야 한다. 현재 별도 health endpoint 없음.

학습 상태는 D1 account_study_progress.state_json + revision 형태. `batches` 키는 N2:vocab 같은 등급:분류이며 sequence, cycle, set(0-based), done을 저장한다. 원본 ID/index 변경 시 복구 및 순열에 영향을 주므로 데이터 임의 재배열 금지.

## 5. 이번 인수인계 시점 실제 재검증 결과

Node v22.16.0에서 `npm test` 재실행: 7/7 PASS. `npm run audit:meanings:strict` 재실행: exit 1 (미등록/영어 원문/부분 해설 존재, 정상적인 미완료 신호).

| 분류 | 문제 | 잠재 선택지 | 한국어(ko) | 부분(partial) | 원문(original) | 미등록(missing) | 한국어 미충족 합계 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 어휘 | 5000 | 20025 | 11564 | 231 | 7326 | 904 | 8461 |
| 문법 | 2500 | 10014 | 9041 | 0 | 0 | 973 | 973 |
| 독해 | 2500 | 10007 | 10007 | 0 | 0 | 0 | 0 |
| 합계 | 10000 | 40046 | 30612 | 231 | 7326 | 1877 | 9434 |

한국어 표시율 약 76.4%. 미등록만 1,877건이나, 영어·부분 번역까지 포함한 엄격 기준 미충족은 9,434건. CSV 그룹 7,741개는 (분류, 상태, 표면형, 기존 뜻)별 그룹으로 고유 단어 수가 아니다. ko는 현재 코드가 한국어 해설로 판정했다는 의미이며 의미 정확성의 독립적 검수를 보장하지 않는다. 독해도 실제 해석의 정합성을 검증한다.

원본 ZIP → 계정/묶음 수정 ZIP → 의미 수정 ZIP의 bank-data.js SHA-256 일치:
`24a62c4616a7e38d61f5482d857eed2734604bf929c4435d4c0044997481e1bf`

전체 FE/BE 빌드, Wrangler local/remote 실행, 운영 API 호출, GitHub/Cloudflare 실제 반영은 미검증. 이전 환경에서 npm 접근 문제가 있었으며 이번 인수인계에서는 의존성 설치를 다시 시도하지 않았다. 코드 정적 확인 및 순수 Node 테스트 결과를 실제 서비스 성공으로 간주하지 않는다.

## 6. Codex 우선 작업 — 소스 보완

- [ ] `npm ci`, `npm --prefix api ci`로 의존성 설치(권장 Node 24), lockfile 호환 검증. 필요 시 원인 분석 후 최소 변경.
- [ ] `npm test`, `npm run audit:meanings`, `npm run audit:meanings:strict`로 기준 재현.
- [ ] `reports/meaning-unresolved.csv`의 기존 원문/부분/미등록을 실제 원문 및 신뢰할 수 있는 사전/문형 자료와 대조한다. 빈도 높은 표현 우선 처리, 같은 표면형의 다의어·활용형·문맥 구분.
- [ ] `meanings-ko.js` 및 `meanings.js`에 한국어 데이터/정확한 매핑 보완. 일반적인 '뜻 확인 필요', 사전 링크, 무의미한 한국어 텍스트 등으로 엄격 검사를 통과시키지 않는다. 출처 및 라이선스 명기. 외부 번역 API 런타임 의존성을 추가하지 않는 방향을 기본으로 한다.
- [ ] 실제 단어가 아닌 독음·불완전 문법 조각, 잘못된/영어 선택지는 문맥 기반 설명 또는 원문 오류 수정. 문제 내용 수정이 필요한 경우 문제 ID와 index를 유지하고 변경 내역을 기록한다. 동일 ID의 정답 변경은 기존 기록 호환성 검토.
- [ ] 모든 잠재 선택지의 한국어 등록/정합성 검증, 어휘·문법·독해 각 등급 표본 검수, UI 정답 확인 후 실제 표시 순서 매핑 확인.
- [ ] 엄격 검사 0건 및 테스트 통과(테스트 기준 완화 금지). 소스 문제은행 총량과 ID 안정성 재검증.
- [ ] `npm run build`, `npm --prefix api run build`, Worker dry-run/로컬 실행. FE/BE 의존성 및 Worker 호환성(런타임, CPU/DB 제한, 인증 KDF, CORS)을 확인.
- [ ] 로컬 D1으로 가입·로그인·로그아웃, 세션 만료, 잘못된 비밀번호, 중복 가입, rate limit, 사용자 A/B 분리, revision 충돌, 전체 15개 묶음 상태의 요청 크기와 복구를 테스트. 선택 전 새로고침/정답 제출/다시 풀기/분류 이동/100번째와 101번째/전체 회차 종료/오답노트 확인. 테스트 데이터는 로컬 DB 또는 별도 운영 테스트 계정만 사용.

## 7. 환경변수 및 CI/CD 구축 요구사항 (아직 미구현)

실제 토큰을 소스, 프런트엔드 환경변수, 커밋, 문서, 로그에 넣지 않는다. 인증된 Codex/터미널에서 GitHub CLI/credential helper 또는 제한된 토큰으로 접근. GitHub Actions 내 자동 토큰은 기본 제공 `GITHUB_TOKEN` 사용. Cloudflare 토큰은 대상 계정에 필요한 Workers/D1 권한만 부여하고 GitHub Secrets에 보관. 토큰 발급/브라우저 로그인은 사용자에게 맡기고 채팅에 비밀값을 요구하지 않는다.

| 변수 | 관리 위치 / 역할 |
|---|---|
| GITHUB_REPOSITORY | 일반 설정, kimjs37/jlpt-study |
| GITHUB_BRANCH | 일반 설정, main |
| GITHUB_TOKEN | 필요 시 로컬 안전한 인증; Actions는 기본 자동 토큰 |
| CLOUDFLARE_API_TOKEN | 로컬 비밀 저장 또는 GitHub Actions Secret |
| CLOUDFLARE_ACCOUNT_ID | GitHub Actions Variable, 새 계정 값 |
| D1_DATABASE_NAME / D1_DATABASE_ID | Variables, 대상 DB 확인 후 지정 |
| WORKER_NAME | Variable, 기본 jlpt-study-progress |
| PAGE_ORIGIN | Variable, 실제 Pages Origin (경로 제외) |
| JLPT_PRODUCTION_API_URL | 기존 workflow가 읽는 운영 Worker URL Variable |
| JLPT_PREVIEW_API_URL | 기존 dev workflow용 선택 Variable, 별도 dev Worker/D1 권장 |
| VITE_JLPT_API_URL | 실제 FE가 읽는 공개 빌드 환경변수, 비밀값 금지 |

이전 설계에서 VITE_API_BASE_URL을 제안했으나 현재 구현 변수명은 VITE_JLPT_API_URL이다. 기존 명칭 유지 또는 전체 사용처를 일관되게 변경하라. 현재 `.gitignore`는 .env.local/.env.*.local만 제외하므로 `.env`, `.env.*`, `.dev.vars*` 등 실 비밀값 파일 차단 및 `.env.example` 허용을 확인한다. `api/wrangler.toml`의 placeholder를 안전하게 생성/치환하고 실제 계정/DB 검증 실패 시 중단한다.

- [ ] `.env.example`, 안전한 로컬 환경 로드, 설정 검증 및 생성 스크립트 작성.
- [ ] GitHub 원격 저장소 인증 및 Cloudflare 계정 인증 확인. 기존 DB/Worker 존재 여부부터 확인하고 신규 생성은 필요한 경우에만 실행. 리소스 생성과 설정 등록은 반복 실행 시 중복되지 않도록 설계.
- [ ] `scripts/setup.mjs`, `configure.mjs`, `deploy.mjs`, `verify.mjs` 또는 동등한 구조 구현(파일명은 제안이며 필수는 기능). 최초 부트스트랩과 반복 배포 분리.
- [ ] `.github/workflows/ci.yml` 및 `deploy.yml` 또는 동등한 통합 workflow 구성. 기존 pages.yml과 중복 트리거·배포 경쟁 방지, main Push/수동 실행 지원, 권한 최소화, 동시 실행 제어.
- [ ] CI는 의미 엄격 검사, 단위테스트, FE/BE 빌드 등 검증 실패 시 배포 차단.
- [ ] D1 remote schema 확인/백업 후 비파괴 pending migration 적용. 이미 생성된 테이블과 migration schema 불일치 시 자동 DROP/재생성 금지. 기존 구 서비스와 하위 호환 검토.
- [ ] Worker 배포 후 정상 응답/CORS/API 확인, 실제 Worker 주소로 Pages 빌드 및 배포. 기존 dev 경로 유지 여부 확인; dev가 존재할 경우 운영 DB에 테스트 데이터 쓰지 않도록 분리 권장.
- [ ] 새 Pages에서 회원가입/로그인/진도 저장·복구, 다른 계정 접근 차단 및 묶음 전환 등 실제 통합테스트. 배포 실패 시 이전 안정 버전 유지/복구 방법 명시. DB migration 자체는 자동 롤백된다고 가정하지 말 것.

## 8. GitHub main 반영 절차

기존 저장소에 반영하는 요청이므로 새 저장소로 만들거나 `git init`+force push로 덮어쓰지 않는다. ZIP에는 .git 이력이 없으므로 인증된 환경에서 기존 저장소를 clone/fetch 후 최신 main과 ZIP 변경사항을 비교·병합한다. 사용자 작업/원격 신규 변경사항 보존, 충돌 해결, 비밀값 검사, 전체 검증 뒤 commit 및 일반 push (`git push origin main`). 브랜치 보호/권한 제한이 있으면 우회하지 말고 보고한다. 실제 GitHub Actions 로그 및 배포 URL을 확인한다. 원격 main을 현재 ZIP과 동일하다고 가정하지 않는다.

## 9. 작업 순서 및 현재 진행도

| 단계 | 작업 | 상태 |
|---|---|---|
| 1 | 코드 보완 (한국어 의미 100%, 기능 회귀, FE/BE 빌드 및 로컬 통합) | 진행 중 |
| 2 | GitHub 접근 환경 구축 | 미진행 |
| 3 | Cloudflare 접근 환경 구축 | 미진행 |
| 4 | 환경변수·Secrets/Variables 관리 | 설계만 완료 |
| 5 | Cloudflare 초기 구축 자동화 | 미진행 |
| 6 | GitHub Actions 전체 CI/CD | 기존 Pages만 구현 |
| 7 | 원격 main 코드 반영 | 미진행 |
| 8 | 운영 통합테스트 | 미진행 |
| 9 | 반복 자동 배포 최종 검증 및 문서 갱신 | 미진행 |

최종 완료 보고에는 요구사항별 상태, 실제 변경 파일, 명령 및 결과(테스트 수/실패/미검증), 의미 감사 수치, DB 보존 확인, 커밋 SHA, Actions 실행 결과/URL, Pages와 Worker 주소, 운영 테스트 결과를 포함한다. 계정 인증 등 사용자 행동이 필요한 작업은 한 번에 하나씩 실제 메뉴/명령을 안내한다. 현재 가장 먼저 해결할 항목은 R08 및 FE/BE 전체 빌드이다.
