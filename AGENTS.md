# Skill Switchboard

Claude Code, Codex, Antigravity의 스킬을 한 화면에서 보고 켜고 끄는 Tauri 2 데스크톱 앱.
전체 요구사항과 도구별로 확인한 동작은 `docs/SPEC.md`에 있다. 도구 동작을 건드리기 전에 먼저 읽는다.

## 규칙

- 사용자의 실제 스킬과 설정은 허락 없이 수정하지 않는다. 테스트와 확인은 임시 홈 폴더로 한다.
- 앱이 쓰는 것은 세 도구의 설정 파일과 앱 데이터 폴더뿐이다. 디스크에 쓰는 코드는 `safe_write.rs`에만 둔다. 스킬 폴더와 링크는 옮기거나 지우지 않는다.
- 파싱할 수 없는 설정 파일에는 쓰지 않는다.
- 화면은 백엔드가 만든 스킬 ID와 플러그인 ID, 그리고 도구, 언어, 테마의 이름만 넘긴다. 경로를 받는 명령을 만들지 않는다. 폴더 선택 창도 Rust가 연다.
- 네트워크 요청과 사용 기록 수집은 없다.
- Rust는 얇고 읽기 쉽게. 도구별 차이는 `src-tauri/src/adapters/` 안에만 둔다.
- 색, 간격, 글자 크기는 `src/styles/tokens.css`에만 둔다. 화면 문구는 `src/i18n/`에 한국어와 영어를 함께 넣는다.
- 소개 사이트는 `site/`에 있다. main에 push하면 GitHub Pages에 바로 공개된다. 다운로드 링크는 배포할 때 `scripts/site.mjs`가 최신 릴리스로 바꾼다. 외부 요청, 쿠키, 외부 글꼴과 스크립트를 넣지 않는다.
- 공개될 레포다. 실제 설정, 스킬 내용, PC 경로, 키를 커밋하지 않는다.
- 단계마다 브랜치에서 작업한다. main 병합과 push는 사용자가 확인한 뒤에 한다.

## 명령

- `npm run app`: 앱 실행 (개발 모드). **실제 설정이 바뀐다.** 사용자만 실행한다.
- `npm run app:demo`: 가짜 임시 홈으로 실행. 개발 중 확인은 이것으로 한다. `broken`, `empty`, `links`, `moved`를 붙이면 설정 파일이 깨진 경우, 도구가 없는 경우, 설정 폴더가 링크인 경우, Codex 폴더를 설정에서 직접 골라야 하는 경우를 본다.
- `npm test`: 화면 테스트
- `npm run test:rust`: Rust 테스트
- `npm run licenses`: 의존성을 바꾼 뒤 `THIRD-PARTY-LICENSES.txt`를 다시 만든다.
- `npm run check`: 타입 검사, clippy, 라이선스 고지 검사, 모든 테스트
