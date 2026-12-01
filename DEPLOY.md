# JLPT PASS 배포

운영 대상은 기존 GitHub 저장소 `kimjs37/jlpt-study`의 `main`이다. GitHub Pages는 React 빌드를 `/jlpt-study/`에서, `dev` 브랜치가 있으면 개발 화면을 `/jlpt-study/dev/`에서 제공한다. Cloudflare Workers에서 NestJS를 실행하고 D1을 `DB`로 연결한다. [GitHub Pages 소스 설정](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 최초 환경 설정

1. 기존 저장소의 이력을 사용한다. ZIP에서 시작한 경우 원격 저장소를 복제하고 최신 `main`과 파일 차이를 검토해 반영한다. Pages Settings에서 배포 소스를 **GitHub Actions**로 선택한다.
2. 새로 사용할 Cloudflare 계정을 확인하고 해당 계정의 Workers & Pages에서 `workers.dev` 서브도메인을 확인한다. D1에서 사용할 기존 데이터베이스의 이름과 ID를 확인한다. 새 데이터베이스가 필요한 경우 해당 계정에 한 번만 만든다. 기존 기록 이관은 소유권 검증과 백업을 갖춘 별도 작업이다.
3. GitHub **Settings → Secrets and variables → Actions → Variables**에 다음 값을 등록한다. 작업의 `production`과 `github-pages` 환경은 `main`에서 배포할 수 있도록 설정한다.

| 변수 | 값 |
| --- | --- |
| `PAGE_ORIGIN` | `https://kimjs37.github.io` |
| `CLOUDFLARE_ACCOUNT_ID` | 대상 Cloudflare 계정 ID |
| `D1_DATABASE_NAME` | 실제 운영 DB 이름. 예를 들어 `jlpt-study-progress` |
| `D1_DATABASE_ID` | 해당 계정에서 확인한 운영 DB ID |
| `WORKER_NAME` | 실제 운영 Worker 이름. 예를 들어 `jlpt-study-progress` |
| `JLPT_PRODUCTION_API_URL` | `https://<WORKER_NAME>.<계정-서브도메인>.workers.dev` |
| `JLPT_PREVIEW_API_URL` | Vite 기반 `dev`가 있을 때 같은 계정의 별도 Worker HTTPS Origin |

4. 해당 Cloudflare 계정에 범위를 한정한 토큰을 발급한다. Workers Scripts 편집과 D1 편집 권한이 필요하다. GitHub **Settings → Environments → production → Environment secrets**에 `CLOUDFLARE_API_TOKEN`을 등록한다. `VITE_JLPT_API_URL`은 프런트엔드로 공개되는 URL이다. 토큰은 비밀 저장소에만 저장한다.
5. Vite 기반 `dev`를 사용하는 경우 개발 Worker에서 별도의 D1을 `DB`에 바인딩하고 `PAGE_ORIGIN`을 운영과 같은 Origin으로 설정한다. 워크플로가 개발 API·CORS와 D1 분리를 검증한다. 정적 레거시 `dev`는 원래 HTML과 동반 정적 파일을 게시한다. `dev`에서 푸시로 배포를 시작하려면 `dev` 브랜치에도 `.github/workflows/dev.yml`을 반영한다.

## 배포 실행과 확인

사용자의 배포 요청 후 검토한 변경을 작업 브랜치로 푸시하고 `main` 대상 PR을 생성하거나 갱신한다. GitHub CLI의 쓰기 권한이 연결된 환경에서 `npm run release -- <PR 번호>`를 실행하면 **Release checks**를 기다린 뒤 검사받은 PR 커밋을 병합하고 운영 배포 완료까지 확인한다. 같은 명령을 이미 병합한 PR에 실행하면 배포 상태와 게시 커밋을 다시 확인한다. GitHub의 `main` 규칙은 PR과 필수 검사를 요구한다.

운영 배포는 PR 병합 후 `main`에 반영되면 자동으로 시작한다. 같은 버전을 재배포할 때는 GitHub **Actions → Deploy JLPT PASS → Run workflow**에서 `main`을 선택한다. `dev` 푸시는 **Validate dev Pages**를 실행한다. 성공하면 운영 배포 워크플로가 두 Pages 경로를 함께 게시한다. 배포는 한 번에 한 실행으로 진행하며 운영 빌드에 사용한 커밋을 Worker와 Pages 작업에도 사용한다. [GitHub Actions 워크플로 트리거](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)

1. 잠금 파일로 의존성을 설치하고 단위 테스트, 전체 한국어 해설 엄격 감사, React·NestJS 빌드를 실행한다.
2. 게시할 운영 및 개발 파일을 준비하고 각 브랜치의 SHA를 `release.txt`에 기록한다.
3. 공개 환경값에서 임시 Wrangler 설정을 만들고 Worker 번들과 로컬 D1 마이그레이션을 검증한다.
4. 실제 계정의 Workers 서브도메인, 운영 D1의 이름·ID 및 기존 스키마를 확인한다. D1 Time Travel 복구 북마크를 기록한 뒤 미적용 마이그레이션을 실행하고 적용된 스키마를 다시 확인한다. 기존 테이블 정의가 호환 기준과 다르면 멈춘다. 이 검사는 공백과 대소문자 등 표기 차이를 일부 정규화한 SQL 정의를 비교하므로 정의를 다르게 작성한 기존 DB는 검토가 필요하다. [D1 마이그레이션](https://developers.cloudflare.com/workers/wrangler/commands/d1/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)
5. Worker를 배포한 뒤 `DB` 바인딩과 CORS preflight, 미인증 응답 및 비허용 Origin 차단을 확인한다. 이 검증에 성공하면 Pages를 게시한다.
6. 실제 운영 URL에서 Worker 응답, Pages 진입·정적 파일·문제은행 출처와 게시 커밋을 확인한다. 개발 브랜치가 있으면 개발 경로도 확인한다. 운영 통합 검증 시 별도 테스트 계정으로 가입·재로그인, 두 계정의 기록 분리, 100→101번째 문제 전환과 보기 해설을 확인한다.

원격 변경 단계가 실패하면 이후 단계는 중단된다. Worker 또는 DB가 먼저 변경된 경우 Actions 로그와 실제 버전을 확인한다. Worker 복구는 Cloudflare Deployments에서 이전 정상 버전을 선택한다. Pages 복구는 검증된 커밋으로 되돌린 뒤 워크플로를 실행한다. D1 복원은 복구 북마크 이후 기록에 영향을 주므로 데이터 보존 범위를 확인한 별도 작업으로 처리한다.

운영 D1의 기존 `0001_accounts.sql` 정의를 유지하고 `0002_auth_limits.sql`에서 요청 제한 테이블을 추가한다. 새 계정은 Workers의 PBKDF2 구현과 호환되는 100,000회 해시를 기록한다. 이전 Worker의 150,000회 해시가 있는 계정을 이관할 때는 대상 런타임의 지원 여부를 먼저 확인한다. [workerd PBKDF2 제한](https://github.com/cloudflare/workerd/issues/1346)

## 로컬 검증

```sh
npm ci
npm --prefix api ci
npm run verify:release
```

`.env.example`을 참고해 `.env.local`에 형식에 맞는 로컬 검증값을 넣는다. 번들링 및 임시 D1 검증에는 형식이 유효한 임의의 계정 ID와 D1 UUID를 사용할 수 있다. 아래 명령은 원격 접속과 토큰 없이 같은 배포 스크립트를 검증한다.

```sh
node --env-file=.env.local scripts/deploy-worker.mjs --dry-run
```

브라우저까지 확인하려면 터미널을 나누어 실행한다.

```sh
cd api
npx wrangler d1 migrations apply DB --local
npx wrangler dev --port 8787 --var PAGE_ORIGIN:http://localhost:5173
```

```sh
npm run dev
```

`http://localhost:5173`에서 계정 생성·인증, 학습 기록 저장·복구, 강제 새로고침 후 재로그인, 계정 분리와 풀이 흐름을 확인한다. 로컬 D1은 운영 D1과 별도로 유지된다.
