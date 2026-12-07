# JLPT Study 기술 스택과 구현 기준

루트와 `BE/`에 각각 npm 잠금 파일을 둔다. CI는 Node.js 24와 Bun 1.3.6을 사용한다. 로컬 Node.js 지원 범위는 루트 [package.json](package.json)의 `engines`를 따른다.

| 영역 | 구성 및 기준 설정 |
| --- | --- |
| 프런트엔드 | React 19, JavaScript/JSX, Bun 1.3.6 번들링, GitHub Pages. [번들 설정](FE/build.mjs) |
| 백엔드 | NestJS 11, strict TypeScript, Cloudflare Workers. [컴파일 설정](BE/tsconfig.json) · [Worker 설정](BE/wrangler.toml) |
| 저장소 | Cloudflare D1, Wrangler 버전별 SQL 마이그레이션, 로컬 SQLite 테스트. [마이그레이션](BE/migrations/) |
| 어휘 데이터 도구 | Python, 표준 라이브러리와 SQLite. [재생성 및 감사](VOCABULARY.md#데이터-재생성) |
| 검증과 배포 | GitHub Actions, GitHub CLI를 호출하는 릴리스 스크립트. [PR 검사](.github/workflows/release.yml) · [배포 워크플로](.github/workflows/pages.yml) |

## React

- 화면은 `FE/pages/`, 공통 UI는 `FE/components/`, 학습 규칙은 `FE/domain/study/`에 둔다. `FE/App.jsx`의 해시 라우팅과 `FE/api/`의 요청 흐름을 재사용한다.
- 함수형 컴포넌트와 Hook을 사용한다. 지역 상태는 화면에 두고 여러 기능이 공유하는 상태는 공통 상위 컴포넌트에서 관리한다. 렌더 중 계산 가능한 값은 기존 상태에서 계산하고 외부 동기화는 Effect로 처리한다.
- 기존 스타일과 폼 패턴을 따른다. 화면 변경 시 PC·모바일에서 상태 표시와 키보드 조작을 확인한다.

## NestJS와 Workers

- 기능별 Controller, DTO, Service를 `BE/src/modules/`에 둔다. Controller는 HTTP 계약과 입력 처리, Service는 업무 규칙과 저장을 담당한다. 기존 모듈의 검증 함수 및 공통 인증·응답 방식을 재사용한다.
- Worker의 요청 진입과 CORS는 `BE/src/platform/cloudflare/worker.ts`를 따른다. 기존 `/api` 경로, Bearer 세션, 응답 형식과 상태 코드에 의존하는 React 호출부를 함께 확인한다.
- 서비스에서 D1 바인딩과 매개변수화한 SQL을 사용한다. 공유 인증 또는 예외 처리 흐름을 바꿀 때는 영향을 받는 API를 함께 검증한다.

## D1과 배포 환경

- SQL 변경은 `BE/migrations/`에 순번을 올려 추가한다. PK·FK, 기본값, 상태 규칙은 스키마에 명시하고, 기존 기록과 마이그레이션 적용 순서를 확인한다.
- 기존 학습 기록의 `revision` 충돌 처리와 어휘 학습 이벤트 재시도의 중복 방지를 해당 기능에서 유지한다. 일간 학습 집계는 기능별 업무 날짜 기준을 따른다.
- `main`은 운영 `/jlpt-study/`, `dev`는 개발 `/jlpt-study/dev/`에 게시한다. 환경별 Pages·Worker·D1의 연결과 원격 적용 절차는 [DEPLOY.md](DEPLOY.md)에 있다.

## 검증 명령

| 명령 | 범위 |
| --- | --- |
| `npm test` | 학습 모델, 문제은행, 어휘 SQL 및 데이터 보존 회귀 검사 |
| `npm run verify:release` | 전체 테스트, 문제 보기 한국어 해설 엄격 감사, React 번들, NestJS 타입 검사 |
| `python3 scripts/vocabulary_data.py audit` | 어휘공부 시드의 읽기·한국어 등록·출처·중복·묶음·재적용 검사 |
| `python3 scripts/vocabulary_data.py audit --strict` | 어휘 데이터 감사와 등급별 목표 수량 검사. 현재 충족 여부는 [어휘공부 문서](VOCABULARY.md)를 따른다. |
