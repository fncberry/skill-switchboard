# Skill Switchboard

Claude Code, Codex, Antigravity에 설치된 스킬을 한 화면에서 보고 켜고 끄는 데스크톱 앱입니다.

아직 만드는 중이라 설치 파일은 없습니다. 영어 README는 설치 파일과 함께 추가합니다.

## 실행

[Node.js](https://nodejs.org) 22 이상, [Rust](https://rustup.rs), 그리고 운영체제별로 [Tauri가 요구하는 것](https://tauri.app/start/prerequisites/)이 필요합니다.

```sh
npm install
npm run app:demo   # 가짜 스킬이 든 임시 홈으로 실행. 처음에는 이걸로 써 보세요.
npm run app        # 내 실제 스킬로 실행. 스위치를 누르면 실제 설정이 바뀝니다.
```

왼쪽 아래(창이 좁으면 위쪽)에 지금 임시 홈을 쓰는지 실제 설정을 쓰는지 항상 나옵니다.

## 화면

목록에서 스킬을 고르면 오른쪽에 설명, 폴더, 스위치가 나옵니다.

- **전체**: 세 도구의 스킬을 모두 모은 목록입니다. 도구마다 따로 켜고 끕니다. 폴더 이름이 같으면 같은 스킬로 묶고, `SKILL.md` 내용이 다르면 "내용 다름"이라고 표시합니다.
- **도구별 탭**: 그 도구의 스킬 목록입니다. 목록에서 바로 켜고 끌 수 있고, 아래쪽에서 설정 파일을 최근 백업으로 되돌릴 수 있습니다.
- **설정**: 언어, 색 테마, 도구 폴더를 바꿉니다. 테마는 VS Code에서 많이 쓰는 Modern, Solarized, Monokai, Nord, Dracula, Gruvbox의 색을 글자가 잘 보이게 조금 고친 것과 이 앱의 잉크 블루입니다. 밝은 색과 어두운 색 중 무엇을 쓸지는 운영체제를 따릅니다.

스킬은 만든 곳에 따라 모아서 보여줍니다: 직접 추가한 스킬, Anthropic 제공 스킬, claude.ai 계정 스킬, 플러그인, Codex 기본 스킬. 직접 만든 스킬과 내려받은 스킬은 파일만 보고 구분할 수 없어서 둘 다 "직접 추가한 스킬"에 들어갑니다. 자물쇠가 붙은 스킬은 이 앱에서 바꿀 수 없고, 어디서 바꾸는지는 오른쪽에 나옵니다.

도구를 찾지 못하면 설정에서 폴더를 직접 고르세요. 앱은 직접 고른 폴더, 환경 변수(`CLAUDE_CONFIG_DIR`, `CODEX_HOME`), 기본 위치 순서로 찾습니다. 환경 변수를 셸 설정 파일에만 적었다면 아이콘으로 실행한 앱에는 보이지 않습니다.

## 무엇을 바꾸나요

스위치를 누르면 그 도구의 설정 파일 하나만 바뀝니다. 스킬 폴더와 링크는 옮기거나 지우지 않습니다.

| 도구 | 바꾸는 파일 | 바꾸는 곳 |
|---|---|---|
| Claude Code | `~/.claude/settings.json` | `skillOverrides` |
| Codex | `~/.codex/config.toml` | `[[skills.config]]` |
| Antigravity | `~/.gemini/config/skills.json` | `exclude` |

- `CLAUDE_CONFIG_DIR`이나 `CODEX_HOME`으로 폴더를 옮겼거나 설정에서 폴더를 직접 골랐다면 그곳의 파일을 씁니다.
- 설정 파일이 없으면 스킬을 끌 때 새로 만듭니다.
- 설정 파일에 문법 오류가 있으면 쓰지 않고, 어디가 잘못됐는지 보여줍니다.
- 설정 파일이 링크면 연결된 실제 파일을 고치고 링크는 그대로 둡니다. 홈 폴더 밖으로 이어지는 링크면 쓰지 않고 이유를 보여줍니다.

알아둘 점:

- Claude Code는 프로젝트 설정(`.claude/settings.json`, `.claude/settings.local.json`)을 이 앱이 바꾸는 전역 설정보다 우선합니다. 앱에서 껐는데 어떤 프로젝트에서만 켜져 있다면 그 프로젝트의 설정을 보세요.
- Codex는 재시작해야 바뀐 설정을 읽습니다.
- Antigravity는 폴더 이름으로 스킬을 숨깁니다. 이름이 같은 스킬은 프로젝트 안에 있는 것까지 함께 숨겨집니다. CLI와 앱에서 확인했고, VS Code 확장은 아직 확인하지 못했습니다.

## 백업과 되돌리기

설정 파일을 바꾸기 직전에 그때의 파일을 앱 데이터 폴더에 복사해 둡니다. 파일마다 최근 10개까지 남습니다.

앱이 처음 바꾸기 직전의 원본은 이 10개와 별도로 하나 더 두고, 지우거나 덮어쓰지 않습니다. 이름으로 구분할 수 있습니다.

| 파일 이름 | 내용 |
|---|---|
| `original.json`, `original.toml` | 앱이 처음 바꾸기 직전의 원본 |
| `original-no-file.txt` | 원래 설정 파일이 없어서 앱이 새로 만들었다는 표시 |
| `2026-01-31T09-30-00.000000Z.json` | 그 시각에 바꾸기 직전의 파일 (최근 10개) |

- **최근 백업으로 되돌리기**: 설정 파일 전체를 가장 최근 백업의 내용으로 바꿉니다. 백업 뒤에 다른 프로그램이 바꾼 내용도 함께 사라지지만, 되돌리기 직전의 파일도 백업하므로 한 번 더 되돌리면 방금 전으로 돌아갑니다.
- **백업 폴더 열기**: 원본이나 더 오래된 백업으로 돌아가거나 설정 파일에 문법 오류가 있어 앱이 되돌리지 못할 때는 이 폴더의 파일을 직접 복사하세요. 파일 이름의 시각은 세계 표준시(UTC)입니다.

> **백업에는 비밀 값이 들어 있을 수 있습니다.** 백업은 설정 파일을 그대로 복사한 것이라서, `settings.json`의 `env` 등에 적어둔 API 키도 함께 들어갑니다. 백업은 이 PC에만 저장되고 앱은 어디로도 전송하지 않습니다. 다만 PC 전체를 백업하거나 동기화하는 다른 프로그램을 쓰면 그 프로그램이 이 폴더도 복사할 수 있습니다. 문제를 신고할 때 백업 파일을 그대로 첨부하지 마세요.

백업 폴더의 위치:

| 운영체제 | 위치 |
|---|---|
| Windows | `%LOCALAPPDATA%\io.github.fncberry.skillswitchboard\backups` |
| macOS | `~/Library/Application Support/io.github.fncberry.skillswitchboard/backups` |
| Linux | `~/.local/share/io.github.fncberry.skillswitchboard/backups` |

## 개인정보

네트워크 요청을 하지 않고 사용 기록을 모으지 않습니다. `SKILL.md`의 내용은 글자로만 보여주고 실행하지 않습니다.

## 개발

`npm run check`가 타입 검사, clippy, 모든 테스트를 돌립니다. 테스트는 임시 폴더만 쓰고 실제 설정을 건드리지 않습니다. 요구사항과 도구별로 확인한 동작은 [docs/SPEC.md](docs/SPEC.md)에 있습니다.

## 나중에 할 것

- 프로젝트별 스킬, WSL, 스킬 설치와 삭제, 도구 추가 화면
- Codex와 Antigravity의 플러그인 스킬, Codex 관리자 폴더(`/etc/codex/skills`)
- Claude Code 동기화 스킬과 Antigravity 레거시 폴더의 켜기/끄기
- Antigravity의 버전별 폴더와 `skills.json`의 `entries`, `inherits`로 불러온 스킬
