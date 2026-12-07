# JLPT PASS

React + Bun 프런트엔드와 NestJS + Cloudflare Worker/D1 백엔드를 사용하는 일본어 학습 사이트입니다.

- N1~N5, 등급당 어휘 1,000 / 문법 500 / 독해 500 (총 10,000문제)
- 등급·분류별 전체 문제를 무작위 순열로 섞어 100문제씩 순차 학습. 모든 묶음을 소진하면 새 회차를 무작위로 구성.
- 문제 출제/다시 풀기/오답노트/시험 비율 연습의 선택지 무작위 배열
- N3~N5 후리가나 표시, N1~N2 기본 미표시
- 정답 확인 후 선택지별 한국어 뜻 또는 표현 해설 표시
- 회원가입·로그인·로그아웃, 계정별 학습 기록 및 묶음 진행률 저장
- 기존 브라우저/JSON 학습 기록 가져오기(풀이가 없는 계정에서 명시적으로 실행)

## 로컬 실행

Node.js와 Bun 1.3.6을 사용합니다. FE는 Bun으로 번들링하고 BE는 Wrangler로 실행합니다.

```sh
npm ci
npm --prefix BE ci
npm run dev
```

`npm run dev`는 로컬 D1을 준비하고 FE와 Worker를 함께 시작합니다. 브라우저에서 `http://localhost:5173`으로 접속합니다. 환경변수 목록은 [.env.example](.env.example)을 참고하세요.

## 검증

```sh
npm run verify:release
```

로컬 실행 절차에서 의존성을 설치한 뒤 실행합니다. 이 명령은 PR의 `Release checks`와 동일하게 전체 테스트, 문제 보기 한국어 해설 엄격 감사, React 번들과 NestJS 타입 검사를 실행합니다.

배포 및 환경변수 설정은 [DEPLOY.md](DEPLOY.md)를 참고하세요. 기존 데이터는 자동으로 삭제·이관하지 않습니다. 운영 대상은 기존 GitHub 저장소의 `main`이며, Cloudflare는 확인한 대상 계정과 D1을 사용합니다.

문제은행 출처: [question-bank-notice.txt](FE/public/question-bank-notice.txt)

## 개발 지침

| 문서 | 적용 범위 |
| --- | --- |
| [작업 지침](AGENTS.md) | 변경 전 범위 합의, R01~R15 합격 조건과 검증 기록 |
| [프로젝트 개발 표준](STANDARDS.md) | 개발·리뷰 기준, PR 검증과 요청별 완료 조건 |
| [기술 스택 기준](STACKS.md) | React·NestJS·Workers·D1 구성과 검증 명령 |
| [PR 템플릿](.github/pull_request_template.md) | 변경 목적, 영향 범위, 완료 조건, 검증 증빙 |
| [어휘공부](VOCABULARY.md) | 학습 기능, 어휘 출처, 시드 재생성과 감사 |

## 선택지 한국어 뜻 보완 및 검증

어휘 뜻풀이와 문법 해설은 `FE/mappings/`에 저장합니다. 채점 후 섞인 보기별로 해당 해설을 표시합니다. 한자 읽기 오답은 문제에서 평가하는 한자와 그 올바른 읽기를 표시합니다.

- `npm test`: 학습 회차·묶음·오답노트·진도 복구·선택지 해설 회귀 테스트
- `npm run audit:meanings`: 전체 잠재 선택지의 한국어 해설 상태 검사 및 보고서 생성
- `npm run audit:meanings:strict`: 한국어 해설이 미등록·원문·부분 번역 상태인 후보가 하나라도 있으면 종료 코드 1
- `reports/meaning-audit.json`: 분류별 현황
- `reports/meaning-unresolved.csv`: 남은 보완 대상과 빈도, 예시 문제 ID

현재 문제은행의 후보 40,045개는 모두 한국어 해설 등록 기준을 통과했습니다. 등록 여부는 자동 검사로 확인하고, 번역 정확도는 일본어 원문과 문맥을 대조해 검수합니다.
