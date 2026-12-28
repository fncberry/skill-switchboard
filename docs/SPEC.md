# Skill Switchboard 요구사항

Claude Code, Codex, Antigravity에 설치된 스킬을 한 화면에서 보고 켜고 끄는 데스크톱 앱.
특정 PC 전용이 아니라 누구나 설치해서 쓸 수 있어야 한다. 관리하는 사람이 Rust에 익숙하지 않으므로 Rust 코드는 얇고 읽기 쉽게 짠다.

처음 요구사항에서 바뀐 부분은 본문에 바로 반영했고, 무엇이 왜 바뀌었는지는 맨 아래 [바뀐 결정](#바뀐-결정)에 적었다.

## 스택

- Tauri 2, Rust (파일 읽기/쓰기만 담당)
- TypeScript, React, Vite, Tailwind CSS
- TOML 수정은 `toml_edit`, JSON 수정은 `jsonc-parser` (둘 다 필요한 부분만 고치고 서식을 보존)
- 테스트는 `cargo test`와 Vitest
- 대상 OS: Windows, macOS, Linux. 개발은 Windows에서 한다.

## 화면

처음에 받은 그림은 배치 참고용이다. 왼쪽에 도구 탭이 세로로 있고, 오른쪽에 제목 줄과 스킬 목록이 있으며, 각 행은 이름과 설명, 오른쪽 끝의 켜기/끄기로 이루어진다. 색과 모양은 만들면서 바꾼다.

- 왼쪽: 전체 / Claude Code / Antigravity / Codex 탭
- 상단 바: "12개 중 8개 켜짐" 같은 개수, 이름·설명 검색, 새로고침
- 도구 탭: 한 행에 스킬 이름, 설명, 출처 배지(개인/공유/계정/플러그인/시스템), 토글 스위치. "계정"은 claude.ai에서 동기화된 스킬이다. 꺼진 행은 흐리게.
- 전체 탭: 행은 스킬, 열은 도구인 표. 칸마다 토글, 그 도구에 없는 스킬은 "-".
  - 폴더 이름이 같으면 같은 스킬로 묶는다.
  - 폴더 이름은 같은데 `SKILL.md` 내용이 다르면 "내용 다름" 표시를 붙인다.
- 설치되지 않은 도구는 오류가 아니라 "설치되지 않음"으로 표시
- 디자인 값(색, 간격, 글자 크기)은 한 파일에 모은다
- 한국어/영어 지원, 기본은 OS 언어. 키보드 조작과 스크린 리더도 되게.

## 도구별 동작

2026년 12월 문서를 기준으로 하고, 문서가 모호한 부분은 가짜 스킬만 넣은 임시 홈에서 실제 CLI로 확인했다 (Claude Code 2.1.358, Codex 0.179.0, Antigravity CLI 1.6.4, Windows).

- Claude Code: https://code.claude.com/docs/en/skills
- Codex: https://learn.chatgpt.com/docs/build-skills
- Antigravity: https://antigravity.google/docs/skills/ , https://antigravity.google/docs/customization-discovery

### Claude Code

- 위치: `~/.claude/skills/<폴더>/SKILL.md`
- 끄기: 사용자 `settings.json`의 `skillOverrides`에 `"<폴더 이름>": "off"`. 켜기: 원래 값으로 복원하고, 원래 값이 없었으면 그 키를 삭제.
- **키는 폴더 이름이다.** frontmatter의 `name`을 키로 쓰면 무시된다 (확인함). 공백이나 한글이 든 폴더 이름도 된다 (확인함).
- `"name-only"`, `"user-invocable-only"` 상태는 "부분 켜짐"으로 표시하고, 껐다가 다시 켜면 원래 값으로 복원
- 계정에서 동기화된 스킬은 `~/.claude/skills/synced/<계정>/<스킬>/SKILL.md`에 있다. 끄기 키를 확인하지 못했으므로 v1에서는 읽기 전용.
- 플러그인 스킬은 `skillOverrides`가 안 먹으므로 v1에서는 읽기 전용. 이유를 툴팁으로 보여준다.
- 프로젝트 설정(`.claude/settings.json`, `.claude/settings.local.json`)이 전역 설정보다 우선한다. Claude Code의 `/skills` 메뉴도 프로젝트 설정에 저장한다. 이 안내를 Claude Code 탭에 한 줄로 보여주고 README에도 적는다.

### Codex

- 위치: `~/.agents/skills`, `~/.codex/skills` (있을 때만). 하위 폴더 안쪽의 스킬도 읽는다 (확인함). 시스템 스킬(`~/.codex/skills/.system`)은 v1에서 읽기 전용.
- `~/.codex/skills`는 공식 문서의 위치 표에는 없지만 실제로 읽힌다 (확인함).
- 끄기: `~/.codex/config.toml`의 `[[skills.config]]`에 `path`(SKILL.md 경로)와 `enabled = false`
- 켜기: 해당 `path` 항목을 삭제. `name` 규칙 때문에 그래도 꺼져 있으면 맨 뒤에 `path`와 `enabled = true` 항목을 추가.
- 여러 항목이 겹치면 마지막 항목이 이긴다. 다음도 확인했다.
  - 한 항목에 `path`와 `name`이 같이 있으면 그 항목은 무시된다.
  - `path`는 링크 경로와 원본 경로 어느 쪽을 써도 맞고, Windows에서는 대소문자와 `/`, `\`를 구분하지 않는다. `SKILL.md`를 뺀 폴더 경로는 맞지 않는다.
- 켜고 끄기를 반복해도 항목이 쌓이지 않아야 한다.
- 사용자가 직접 쓴 `name` 규칙은 지우거나 고치지 않는다.
- 기존 주석, 순서, 줄 배치를 그대로 보존
- frontmatter가 없거나 `description`이 없는 스킬은 Codex가 불러오지 않는다 (확인함). 그 상태를 그대로 표시한다.
- 바꾼 뒤 "Codex를 재시작해야 적용돼요" 안내

### Antigravity

- 위치: `~/.gemini/config/skills`, `~/.agents/skills`
- 끄기: `~/.gemini/config/skills.json`의 최상위 `exclude` 배열에 폴더 이름 추가. 켜기: 그 이름만 삭제.
- `exclude`는 폴더 이름으로, 대소문자를 구분해서, **모든 위치에** 적용된다. frontmatter의 `name`은 맞지 않는다 (확인함).
  - 같은 폴더 이름이 여러 위치에 있으면 한 행으로 묶고, 함께 꺼진다고 표시한다. 그중 하나라도 `~/.agents/skills`에 있으면 "공유" 배지를 단다.
  - 같은 이름의 프로젝트 스킬도 숨겨진다. 이 점을 툴팁과 README에 적는다.
- `exclude`가 앱과 IDE에서도 먹는지는 아직 모른다. **3단계에서 실제 설정에 쓰는 기능을 켜기 전에** 사용자가 앱과 IDE에서 직접 확인할 방법을 알려준다. 안 먹는 쪽이 있으면 화면에 "CLI에서만 적용"처럼 표시한다.
- 레거시 및 CLI 전용 폴더는 v1에서 읽기 전용: `~/.gemini/antigravity/skills`, `~/.gemini/antigravity-cli/skills`, `~/.gemini/skills`
  - CLI 전용 두 곳은 문서에는 `exclude`가 안 먹는다고 되어 있지만 CLI 1.6.4에서는 숨겨졌다. 문서와 실제가 달라 쓰기 기능을 두지 않는다.
- `~/.agents/skills`는 Codex 등 다른 도구도 읽는다. 여기 있는 스킬(링크로 이어진 것 포함)은 "공유" 배지를 단다. 도구마다 설정으로 끄므로 한 도구에서 꺼도 다른 도구에는 영향이 없다.

## 누구나 쓸 수 있게

- 사용자 이름이나 절대 경로를 코드에 넣지 않는다. 홈 폴더는 OS API로 찾는다.
- `CLAUDE_CONFIG_DIR`, `CODEX_HOME` 같은 환경 변수가 있으면 우선 적용
- 자동으로 못 찾으면 설정 화면에서 폴더를 직접 지정
- 도구마다 "감지 / 목록 / 켜기 / 끄기"를 구현하는 어댑터로 나눠서, 새 도구는 어댑터 하나만 추가하면 되게
- v1은 전역(개인) 스킬만. 아래는 만들지 말고 README의 "나중에 할 것"에만 적는다.
  - 프로젝트별 스킬, WSL, 스킬 설치·삭제, 도구 추가 UI
  - Codex와 Antigravity의 플러그인 스킬, Codex 관리자 폴더(`/etc/codex/skills`)
  - Claude Code 동기화 스킬과 Antigravity 레거시 폴더의 켜기/끄기
  - Antigravity의 버전별 폴더(`<패키지>/<버전>/SKILL.md`)와 `skills.json`의 `entries`, `inherits`로 불러온 스킬

## 안전 규칙

- 설정 파일은 쓰기 전에 앱 데이터 폴더에 백업(파일마다 최근 10개)하고, 임시 파일에 쓴 뒤 교체
- 설정 파일을 파싱할 수 없으면 절대 쓰지 말고 이유를 보여준다
- 쓰기 직전에 파일을 다시 읽어서, 다른 프로그램이 바꾼 내용을 덮어쓰지 않게
- 스킬 삭제 기능은 넣지 않는다. 스킬 폴더, 심볼릭 링크, 정션은 옮기거나 고치지 않는다. 앱이 쓰는 것은 설정 파일뿐이다.
- 프런트엔드는 임의의 경로를 넘기지 못하고, 백엔드가 만든 스킬 ID만 넘길 수 있다. Tauri 권한은 최소로.
- `SKILL.md` 내용은 텍스트로만 표시하고 실행하지 않는다. 네트워크 요청과 사용 기록 수집은 없다.
- 테스트와 개발 중 확인은 전부 임시 홈 폴더로 한다. 사용자의 실제 스킬과 설정은 허락 없이 수정하지 않는다.

## 꼭 있어야 할 테스트

- 도구가 없음, 폴더가 비었음, `SKILL.md`가 깨졌거나 설명이 없음
- 껐다 켜면 설정 파일이 원래 의미로 돌아오고, TOML 주석이 남아 있음
- 깨진 JSON/TOML은 건드리지 않음
- 한 도구에서 꺼도 다른 도구의 상태, 정션, 원본 폴더가 그대로임
- Codex에서 켜고 끄기를 반복해도 항목이 쌓이지 않음
- Codex에서 사용자가 직접 쓴 `name` 규칙이 지워지지 않음
- 이름 충돌, 심볼릭 링크, 한글이나 공백이 들어간 경로

## Git

- 이 폴더에는 이미 `.git`이 있다. Tauri 프로젝트를 생성할 때 폴더를 비우거나 덮어쓰지 말고, 임시 폴더에 만든 뒤 옮긴다.
- 코드를 만들기 전에 `.gitignore`부터 만든다 (`node_modules`, `dist`, `src-tauri/target`, `.env` 등). `Cargo.lock`과 패키지 락 파일은 커밋한다.
- 이 요구사항 전체는 `docs/SPEC.md`에, `CLAUDE.md`에는 핵심 규칙과 SPEC.md 위치만 짧게 적는다.
- 단계마다 브랜치를 만들어 작업하고, 작은 단위로 커밋한다. main 병합과 push는 사용자가 확인한 다음에 한다.
- 이 레포는 나중에 MIT 라이선스로 공개한다. 커밋에 실제 설정, 스킬 내용, PC 경로, 키를 넣지 말고 테스트 데이터는 전부 가짜로 만든다.

## 진행 순서

단계가 끝날 때마다 테스트를 돌리고, 결과와 사용자가 직접 확인할 방법을 알려준 다음 멈춘다.

1. 문서 확인, 설계와 폴더 구조 제안 (완료)
2. 프로젝트 생성, 세 도구의 스킬을 읽기만 하는 화면
3. 임시 폴더에서 켜기/끄기와 백업. 실제 설정에 쓰는 기능을 켜기 전에 Antigravity 앱과 IDE 확인 방법 안내
4. 전체 탭, 검색, 함께 꺼지는 스킬 표시, 설정 화면
5. README(한/영), LICENSE(MIT), 세 OS용 설치 파일을 만드는 GitHub Actions

## 바뀐 결정

2026-12-28, 1단계 조사 뒤에 합의했다.

| 처음 요구 | 바뀐 결정 | 이유 |
|---|---|---|
| Antigravity 스킬은 `skills-disabled`로 폴더를 옮겨서 끈다 | `skills.json`의 `exclude`로 끈다 | 공식 끄기 설정이 있다. 폴더를 옮기면 그 폴더를 링크로 쓰는 다른 도구도 깨진다. |
| 공유 스킬을 끄기 전에 다른 도구에서도 꺼진다고 확인받는다 | 확인 창을 없앤다 | 도구별로 따로 꺼지므로 다른 도구에 영향이 없다. |
| Antigravity 레거시·CLI 전용 폴더도 켜고 끈다 | 읽기 전용 | 문서와 실제 동작이 다르거나 확인하지 못했다. |
| Claude Code 동기화 스킬도 켜고 끈다 | 읽기 전용 | 끄기 키를 확인하지 못했다. |
| Codex 켜기는 항목 삭제 | 삭제 후에도 꺼져 있으면 켜기 항목 추가 | `name` 규칙으로 꺼진 경우 삭제만으로는 켜지지 않는다. |
