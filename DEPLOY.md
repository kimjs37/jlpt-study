# JLPT PASS 배포

운영 대상은 GitHub 저장소 `kimjs37/jlpt-study`의 `main`이다. GitHub Pages는 React 빌드를 `/jlpt-study/`에서, `dev` 브랜치가 있으면 개발 화면을 `/jlpt-study/dev/`에서 제공한다. Cloudflare Workers에서 NestJS를 실행하고 D1을 `DB`로 연결한다. [GitHub Pages 소스 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 최초 환경 설정

1. 기존 저장소의 이력을 사용한다. ZIP에서 시작한 경우 원격 저장소를 복제하고 최신 `main`과 파일 차이를 검토해 반영한다. Pages Settings에서 배포 소스를 **GitHub Actions**로 선택한다.
2. 새로 사용할 Cloudflare 계정을 확인하고 해당 계정의 Workers & Pages에서 `workers.dev` 서브도메인을 확인한다. D1에서 사용할 기존 데이터베이스의 이름과 ID를 확인한다. 새 데이터베이스가 필요한 경우 해당 계정에 한 번만 만든다. 기존 기록 이관은 소유권 검증과 백업을 갖춘 별도 작업이다.
3. GitHub **Settings → Secrets and variables → Actions → Variables**에 다음 값을 등록한다. `production`은 `main`, `development`는 `dev`, `github-pages`는 두 브랜치에서 배포할 수 있도록 환경의 브랜치 정책을 설정한다.

| 변수 | 값 |
| --- | --- |
| `PAGE_ORIGIN` | `https://kimjs37.github.io` |
| `CLOUDFLARE_ACCOUNT_ID` | 대상 Cloudflare 계정 ID |
| `D1_DATABASE_NAME` | 실제 운영 DB 이름. 예를 들어 `jlpt-study-progress` |
| `D1_DATABASE_ID` | 해당 계정에서 확인한 운영 DB ID |
| `WORKER_NAME` | 실제 운영 Worker 이름. 예를 들어 `jlpt-study-progress` |
| `JLPT_PRODUCTION_API_URL` | `https://<WORKER_NAME>.<계정-서브도메인>.workers.dev` |
| `JLPT_PREVIEW_API_URL` | 번들 빌드 기반 `dev`가 있을 때 같은 계정의 별도 Worker HTTPS Origin |

4. 해당 Cloudflare 계정에 범위를 한정한 토큰을 발급한다. Workers Scripts 편집과 D1 편집 권한이 필요하다. GitHub **Settings → Environments → production → Environment secrets**에 `CLOUDFLARE_API_TOKEN`을 등록한다. `PUBLIC_JLPT_API_URL`은 프런트엔드로 공개되는 URL이다. 토큰은 비밀 저장소에만 저장한다.
5. `development` 환경에 `DEV_CLOUDFLARE_ACCOUNT_ID`, `DEV_D1_DATABASE_NAME`, `DEV_D1_DATABASE_ID`, `DEV_WORKER_NAME`과 환경 Secret `CLOUDFLARE_API_TOKEN`을 등록한다. 번들 빌드 기반 `dev`는 개발 Worker의 `DB`가 지정한 개발 D1에 바인딩돼 있어야 한다. `JLPT_PREVIEW_API_URL`과 `PAGE_ORIGIN`은 저장소 Variables에서 읽는다. 운영·개발 Pages는 같은 Origin을 사용한다.
6. 로컬 운영 설정은 `kimjs37`용 `.env`를 사용한다. 개발 환경을 연결할 때는 운영과 별도 Worker 및 D1을 사용한다. GitHub Actions는 환경별 Variables와 Secrets를 읽는다.

## 배포 실행과 확인

사용자의 배포 요청 후 검토한 변경을 작업 브랜치로 푸시하고 지정한 브랜치 대상 PR을 [v0.2 제목·본문 규격](STANDARDS.md#템플릿-기반-pr-생성)에 따라 생성하거나 갱신한다. GitHub CLI의 쓰기 권한이 연결된 환경에서 `npm run release -- <PR 번호> main` 또는 `npm run release -- <PR 번호> dev`를 실행하면 PR 형식 검사를 포함한 **Release checks**를 기다린 뒤 검사받은 PR 커밋을 병합하고 해당 환경 배포 완료까지 확인한다. 환경 인자를 생략하면 `main`을 사용한다. 같은 명령을 이미 병합한 PR에 실행하면 배포 상태와 게시 커밋을 다시 확인한다. GitHub의 `main` 규칙은 PR과 필수 검사를 요구한다.

대상 환경을 지정해 작업을 요청하면 합의한 범위에서 검사·병합·배포를 이어서 진행한다. `main`과 `dev`에 반영된 각각의 커밋은 같은 **Deploy JLPT PASS** 워크플로를 실행한다. 수동 재배포는 **Actions → Deploy JLPT PASS → Run workflow**에서 해당 브랜치를 선택한다.

두 경로는 GitHub Pages 아티팩트를 함께 사용한다. 워크플로는 한 번에 한 실행을 처리하며 반대쪽 경로를 마지막으로 게시한 커밋으로 조립한다. `dev` 배포에서는 개발 D1·Worker를, `main` 배포에서는 운영 D1·Worker를 처리한다. 처음 게시하는 경우 `main`을 먼저 배포한다. 레거시 정적 `dev`는 운영 아티팩트에 정적 파일로 함께 게시할 수 있다. [GitHub Actions 동시 실행 제어](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)

1. 잠금 파일로 의존성을 설치하고 단위 테스트, 전체 한국어 해설 엄격 감사, React·NestJS 빌드를 실행한다.
2. 게시할 운영 및 개발 파일을 준비하고 각 브랜치의 SHA를 `release.txt`에 기록한다.
3. 공개 환경값에서 임시 Wrangler 설정을 만들고 Worker 번들과 로컬 D1 마이그레이션을 검증한다.
4. 실제 계정의 Workers 서브도메인, 대상 D1의 이름·ID 및 기존 스키마를 확인한다. 원격 D1의 적용 이력이 저장소 마이그레이션의 순차적인 앞부분과 일치하는지 확인하고, 해당 버전의 로컬 스키마와 대조한다. D1 Time Travel 복구 북마크를 기록한 뒤 미적용 마이그레이션을 실행하고 적용된 스키마를 다시 확인한다. 기존 테이블 정의가 호환 기준과 다르면 멈춘다. 이 검사는 공백과 대소문자 등 표기 차이를 일부 정규화한 SQL 정의를 비교하므로 정의를 다르게 작성한 기존 DB는 검토가 필요하다. [D1 마이그레이션](https://developers.cloudflare.com/workers/wrangler/commands/d1/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
5. Worker를 배포한 뒤 `DB` 바인딩과 학습 기록·건의게시판·어휘공부 API의 CORS preflight, 미인증 응답 및 비허용 Origin 차단을 확인한다. 이 검증에 성공하면 Pages를 게시한다.
6. 대상 Worker 응답과 두 Pages 경로의 정적 파일·문제은행 출처·게시 커밋을 확인한다. 운영 통합 검증 시 별도 테스트 계정으로 가입·재로그인, 두 계정의 기록 분리, 100→101번째 문제 전환과 보기 해설을 확인한다.

원격 변경 단계가 실패하면 이후 단계는 중단된다. Worker 또는 DB가 먼저 변경된 경우 Actions 로그와 실제 버전을 확인한다. Worker 복구는 Cloudflare Deployments에서 이전 정상 버전을 선택한다. Pages 복구는 검증된 커밋으로 되돌린 뒤 워크플로를 실행한다. D1 복원은 복구 북마크 이후 기록에 영향을 주므로 데이터 보존 범위를 확인한 별도 작업으로 처리한다.

운영 D1의 기존 `0001_accounts.sql` 정의를 유지하고 `0002_auth_limits.sql`에서 요청 제한 테이블을 추가한다. 새 계정은 Workers의 PBKDF2 구현과 호환되는 100,000회 해시를 기록한다. 이전 Worker의 150,000회 해시가 있는 계정을 이관할 때는 대상 런타임의 지원 여부를 먼저 확인한다. [workerd PBKDF2 제한](https://github.com/cloudflare/workerd/issues/1346)

`0003_suggestions.sql`과 `0004_suggestion_images.sql`은 건의글과 이미지를 각 환경의 기존 D1에 저장한다. 이미지당 5,000,000바이트, 첨부 전체 원본 기준 50,000,000바이트 한도를 적용한다. 이미지는 행당 크기 제한에 맞게 나눠 저장한다. 첨부 공간이 차면 새 이미지 첨부 요청을 거절하고 텍스트 건의를 계속 받는다. 게시물을 삭제하면 연결된 이미지 행을 함께 삭제한다. [D1 한도](https://developers.cloudflare.com/d1/platform/limits/)

`0005_study_daily.sql`은 계정별 날짜 집계를 추가하고, 기존 학습 상태에 남아 있는 날짜와 풀이 수를 이관한다. 날짜별 정답을 확인할 수 없는 기존 기록은 미기록으로 표시한다. 채점과 날짜별 집계는 같은 revision을 확인하는 D1 트랜잭션에서 저장하며, 학습현황은 `GET /api/progress/daily`에서 30일씩 조회한다. 풀이 기록 초기화에는 해당 계정의 날짜별 기록도 포함된다.

`0006_vocabulary.sql`은 어휘 마스터와 계정별 기록 테이블을 추가한다. `0007_seed_vocabulary.sql`은 초기 어휘를, `0008_vocabulary_ko_reviewed.sql`은 한국어 뜻을 대조한 추가 어휘를 등록한다. `npm run dev`에서 로컬 시드를 적용한다. 어휘공부 배포 전에 `python3 scripts/vocabulary_data.py audit --strict`로 목표 수량을 확인한다. 현재 등록 및 검증 현황은 [어휘공부 문서](VOCABULARY.md)에 기록했다. 운영 D1 적용과 배포는 별도 승인 후 기존 배포 절차를 따른다. 배포 후 대상 Pages 경로의 `#vocabulary`와 `vocabulary-notice.txt`, 대상 Worker의 `/api/vocabulary/summary`, 테스트 계정 두 개의 어휘 학습 기록을 확인한다.

### dev 배포 후 브랜치 정리

1. 대상 PR이 `dev`에 병합됐고 검사·개발 배포·Pages 게시 SHA 검증을 통과했는지 확인한다. 배포 검증이 실패하거나 진행 중이면 작업 브랜치를 유지한다.
2. 작업 트리가 깨끗한지 확인하고 로컬 `dev`를 체크아웃한다. 최신 `origin/dev`를 가져와 fast-forward로 반영하고 PR 병합 커밋의 포함 여부를 확인한다.
3. 해당 PR의 `feature/` 브랜치만 정리한다. 로컬·원격 브랜치 끝이 각각 병합된 PR의 마지막 작업 커밋과 일치하는지 확인하고, 원격은 그 커밋을 조건으로 삭제한다. 스쿼시 병합에서는 병합 커밋과 작업 커밋이 달라질 수 있으므로 이 확인 뒤 로컬 브랜치를 삭제한다. 추가 커밋이 있거나 브랜치가 보호돼 있으면 보존하고 사유를 기록한다.
4. 현재 브랜치가 `dev`인지와 해당 작업 브랜치의 로컬·원격 삭제 결과를 확인한다.

## 로컬 검증

```sh
npm ci
npm --prefix BE ci
npm run verify:release
```

`.env.example`을 참고해 `.env.local`에 형식에 맞는 로컬 검증값을 넣는다. 번들링 및 임시 D1 검증에는 형식이 유효한 임의의 계정 ID와 D1 UUID를 사용할 수 있다. 아래 명령은 원격 접속과 토큰 없이 같은 배포 스크립트를 검증한다.

```sh
node --env-file=.env.local scripts/deploy-worker.mjs --dry-run
node --env-file=.env.dev scripts/deploy-worker.mjs --dry-run
```

로컬에서 두 서비스를 함께 시작하려면 저장소 루트에서 다음 명령을 실행한다.

```sh
npm run dev
```

로컬 D1에 미적용 마이그레이션을 적용한 뒤 React(`http://localhost:5173`)와 Worker(`http://localhost:8787`)를 함께 시작한다. 한 프로세스가 실패하거나 `Ctrl+C`로 종료하면 함께 실행된 프로세스도 종료한다. 기존 로컬 D1 저장 파일은 `BE/.wrangler/`에 두며 원격 D1과 분리된다.

건의게시판 검증에서는 테스트 계정 두 개로 20개 단위 페이지네이션, 5 MB 첨부 저장·조회, 첨부 전체 용량 도달 시 텍스트 등록, 작성자 삭제와 공간 회수, 로그아웃 후 목록·이미지 차단, 학습 화면 복귀를 확인한다.

학습현황 검증에서는 등급 선택 시 저장 요청이 없는지, 채점 시 저장 요청 한 번으로 누적 진도와 당일 집계가 반영되는지 확인한다. 날짜 전환, 동일 revision의 동시 저장, 30일을 넘는 기록 조회, 초기화 후 계정별 기록 분리도 확인한다.

개별 실행이 필요하면 각각 다음 명령을 사용한다.

```sh
npm run dev:fe
npm run dev:be
```

Bun 1.3.6은 저장소 루트에서 환경 설정을 읽는다. `npm run dev`는 로컬 Worker 주소를 사용한다. FE 단독 실행이나 빌드에서 API를 지정하려면 루트 환경 파일 또는 실행 환경에 공개 변수 `PUBLIC_JLPT_API_URL`을 설정한다. 기존 `VITE_JLPT_API_URL`도 호환값으로 읽는다. 로컬 환경 파일은 Git에서 제외하며 공유할 변수 목록은 `.env.example`에 기록한다.

`http://localhost:5173`에서 계정 생성·인증, 학습 기록 저장·복구, 강제 새로고침 후 재로그인, 계정 분리와 풀이 흐름을 확인한다.
