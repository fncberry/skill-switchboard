# Skill Switchboard

[English](README.md) | 한국어

Claude Code, Codex, Antigravity에 설치된 스킬을 한 화면에서 보고 하나씩 켜고 끄는 데스크톱 앱입니다.

**[소개 사이트와 다운로드](https://fncberry.github.io/skill-switchboard/)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/window-ko-dark.png">
  <img src="docs/images/window-ko-light.png" width="1040" alt="세 칸으로 나뉜 화면. 왼쪽은 도구, 가운데는 고정한 스킬이 맨 위에 있고 도구마다 아이콘이 있는 목록, 오른쪽은 고른 스킬의 상세와 Claude Code, Codex, Antigravity 스위치.">
</picture>

*그림 속 스킬은 전부 가짜입니다.*

- **세 도구를 한 목록에서.** 스킬이 어느 도구에서 켜져 있는지 아이콘으로 보여줍니다. 여러 도구에 있는 스킬은 도구마다 스위치가 따로 있습니다. 한 도구에서 꺼도 다른 도구는 그대로입니다.
- **플러그인.** 세 도구의 플러그인을 통째로 켜고 끕니다. 함께 켜지고 꺼지는 스킬, 에이전트, 훅, MCP 서버 등을 먼저 볼 수 있습니다.
- **프리셋.** 지금 켜짐과 꺼짐을 이름 붙여 저장해 두고 한 번에 되돌립니다. 불러오기 전에 무엇이 바뀌는지 먼저 보여줍니다.
- **고정.** 자주 바꾸는 스킬과 플러그인을 목록 맨 위에 모아 둡니다.
- **이유.** 여기서 바꿀 수 없는 것은 왜 안 되는지, 어디서 바꾸는지 알려줍니다.

앱은 설정만 바꿉니다. 스킬을 설치하거나 옮기거나 지우지 않고, 네트워크 요청도 하지 않습니다. 화면은 한국어와 영어를 지원합니다.

Anthropic, OpenAI, Google과 관련 없는 독립 프로젝트입니다. 세 회사가 만들거나 보증하거나 지원하지 않습니다.

## 설치

[Releases](https://github.com/fncberry/skill-switchboard/releases)에서 운영체제에 맞는 파일을 받으세요.

| 운영체제 | 파일 이름의 끝부분 |
|---|---|
| Windows 10, 11 | `_x64-setup.exe` |
| macOS 13.3 이상 (Apple Silicon, Intel 모두) | `_universal.dmg` |
| Ubuntu 24.04 이상, Debian 13 이상 | `_amd64.deb` |
| Fedora | `.x86_64.rpm` |

0.1.0은 베타 사용자가 실제 Mac에서 확인했고, 그 뒤 버전은 Mac에서 자동 테스트만 통과했습니다. 어느 운영체제에서든 문제를 발견하면 [Issues](https://github.com/fncberry/skill-switchboard/issues)에 알려 주세요. 설정 파일, 백업, 키는 올리지 마세요. 설정 파일과 백업에는 키가 들어 있을 수 있습니다.

**설치 파일에 서명이 없습니다.** 인증서에 해마다 비용이 들기 때문입니다. 그래서 Windows와 macOS가 경고합니다. 경고는 처음 보는 앱이라는 뜻이고, 문제를 찾았다는 뜻은 아닙니다. 위 페이지에서 받은 파일일 때만 계속하세요.

### Windows

1. 브라우저가 파일을 막으면 계속 받는 쪽을 고르세요. Edge에서는 파일 옆의 **…** > **유지** > **더 보기** > **그래도 계속**입니다.
2. 파일을 여세요. **Windows의 PC 보호** 창이 뜨면 **추가 정보**를 누르고 **실행**을 누르세요.
3. 설치 화면을 따라가세요. 내 계정에만 설치되고 관리자 암호는 필요 없습니다. 화면을 그리는 WebView2가 PC에 없으면 설치 프로그램이 Microsoft에서 내려받습니다.

Windows 11에서 **스마트 앱 컨트롤**이 차단했다고 나오면 "실행" 버튼이 없습니다. Microsoft는 [앱 하나만 예외로 두는 방법을 제공하지 않습니다](https://support.microsoft.com/ko-kr/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions). 스마트 앱 컨트롤을 꺼야만 실행되는데, 그러면 PC의 모든 앱에 대한 보호가 함께 꺼집니다.

Microsoft 문서: [SmartScreen과 서명하지 않은 파일](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation) (영어)

### macOS

`.dmg` 파일을 열고 Skill Switchboard를 응용 프로그램 폴더로 드래그하세요. 그다음은 macOS 버전에 따라 다릅니다.

**macOS 15 이상**

1. 앱을 여세요. 열지 않았다는 창이 뜨면 **휴지통으로 이동**이 아니라 **완료**를 누르세요.
2. 시스템 설정 > **개인정보 보호 및 보안**에서 **보안**까지 내려가 앱 이름 옆의 **그래도 열기**를 누르세요. 이 버튼은 1번을 한 뒤 약 1시간 동안만 나옵니다.
3. 한 번 더 확인하고 암호를 입력하세요.

**macOS 13.3~14:** Finder에서 응용 프로그램 폴더를 열고 앱을 Control-클릭하세요. **열기**를 고른 다음 **열기**를 한 번 더 누르세요. Launchpad에서는 되지 않습니다.

처음 한 번만 하면 됩니다. Apple 문서: [알 수 없는 개발자가 만든 Mac 앱 열기](https://support.apple.com/ko-kr/guide/mac-help/mh40616/mac)

### Linux

받은 파일이 있는 폴더에서 자기 시스템에 맞는 줄을 실행하세요. 앱에 필요한 것도 함께 설치됩니다.

```sh
sudo apt install ./Skill.Switchboard_*_amd64.deb    # Ubuntu, Debian
sudo dnf install ./Skill.Switchboard-*.x86_64.rpm   # Fedora
```

다른 배포판용 파일은 아직 없으니 [직접 만들어](#직접-만들기) 쓰세요.

### 파일 확인

릴리스 페이지의 파일 옆에 SHA-256 값이 나옵니다. PowerShell에서는 `Get-FileHash <파일>`, macOS에서는 `shasum -a 256 <파일>`, Linux에서는 `sha256sum <파일>`을 실행해 비교하세요.

### 앱 제거

앱을 지워도 스킬 설정은 그대로입니다. 꺼 둔 스킬은 계속 꺼져 있습니다. 다시 켜고 싶다면 지우기 전에 앱에서 켜세요.

- **Windows:** 설정 > 앱 > 설치된 앱 > Skill Switchboard 옆의 **…** > 제거. 백업을 남기려면 **애플리케이션 데이터 삭제하기**를 체크하지 마세요. 체크하면 한 번 더 물어봅니다. **예**를 누르면 모든 백업과 처음 설정의 원본까지 지워지고, **아니요**를 누르면 백업을 포함한 앱 데이터가 모두 남습니다.
- **macOS:** 응용 프로그램 폴더의 Skill Switchboard를 휴지통으로 옮기세요. [백업 폴더](#백업-폴더의-위치)는 남습니다.
- **Linux:** `sudo apt remove skill-switchboard`나 `sudo dnf remove skill-switchboard`를 실행하세요. 백업 폴더는 남습니다.

## 무엇을 바꾸나요

스위치를 누르면 그 도구의 설정 파일 하나에서 그 스킬이나 플러그인에 해당하는 부분만 바뀝니다. 스킬 폴더와 링크는 건드리지 않습니다.

| 도구 | 바꾸는 파일 | 바꾸는 곳 |
|---|---|---|
| Claude Code | `~/.claude/settings.json` | 스킬은 `skillOverrides`, 플러그인은 `enabledPlugins` |
| Codex | `~/.codex/config.toml` | 스킬은 `[[skills.config]]`, 플러그인은 `[plugins."<이름>@<마켓플레이스>"]`의 `enabled` |
| Antigravity 스킬 | `~/.gemini/config/skills.json` | `exclude` |
| Antigravity 플러그인 | `~/.gemini/config/config.json` | `plugins` 안의 `enabled` |

`~`는 홈 폴더입니다. Windows에서는 `C:\Users\<사용자 이름>`입니다.

- `CLAUDE_CONFIG_DIR`이나 `CODEX_HOME`으로 폴더를 옮겼거나 앱 설정에서 폴더를 직접 골랐다면 그곳의 파일을 바꿉니다.
- 파일이 아직 없으면 처음 바꿀 때 새로 만듭니다.
- 파일에 문법 오류가 있으면 쓰지 않고, 어디가 잘못됐는지 보여줍니다.
- 파일이 링크면 연결된 실제 파일을 고치고 링크는 그대로 둡니다. 홈 폴더 밖으로 이어지는 링크면 쓰지 않습니다.

프리셋, 고정 목록, 언어, 테마, 직접 고른 폴더는 앱의 자체 폴더에만 저장합니다. 프리셋에는 스킬과 플러그인이 켜져 있는지만 들어가고 설정 내용이나 키는 들어가지 않습니다.

**언제 적용되나요:** Claude Code 플러그인은 이미 열린 세션에 `/reload-plugins`를 입력하거나 세션을 새로 시작해야 합니다. Codex는 재시작해야 합니다. Antigravity 플러그인은 새 대화부터 적용됩니다.

## 프리셋

하는 일에 따라 필요한 스킬과 플러그인이 다르다면 상태를 저장해 두고 바꿔 쓰세요.

1. 원하는 대로 켜고 끈 다음 **프리셋** 탭에서 **지금 상태 저장**을 고르세요. 이름을 쓰고 담을 도구를 고릅니다.
2. 나중에 그 프리셋을 고르면 도구마다 무엇이 켜지고 꺼지는지 나옵니다. **불러오기**를 누르고 한 번 더 확인하면 바뀝니다.

- 앱에서 바꿀 수 있는 스킬과 플러그인만 담깁니다.
- 저장한 뒤에 새로 설치한 것은 그대로 두고, 지금 없는 것은 건너뜁니다. 각각 몇 개인지 불러오기 전에 보여줍니다.
- 설정 파일 하나라도 문제가 있으면 아무것도 바꾸지 않습니다. 쓰는 도중에 실패하면 어느 파일까지 바뀌었는지 알려줍니다.
- 불러온 뒤 나오는 안내에서 **불러오기 전으로 되돌리기**를 누르면 이번에 바뀐 파일이 모두 한꺼번에 돌아갑니다. 그사이 바뀐 파일이 있으면 아무것도 되돌리지 않고 어느 파일인지 알려줍니다.
- 안내를 닫거나 앱을 껐다면 바뀐 도구의 탭마다 **최근 백업으로 되돌리기**를 한 번 누르세요.

## 되돌리기

앱은 설정 파일을 바꾸기 직전에 그 파일을 이 PC의 백업 폴더에 복사해 둡니다.

- **앱에서 다시 켜기:** 대부분은 이것으로 충분합니다. 그 스킬이나 플러그인에 해당하는 부분만 바뀌고 나머지는 그대로입니다.
- **방금 전으로:** 그 도구의 탭을 열고 오른쪽 아래의 **최근 백업으로 되돌리기**를 누르세요. 파일 전체를 되돌리므로 그 뒤에 다른 프로그램이 바꾼 내용도 함께 사라집니다. 지금 파일도 먼저 백업하니, 한 번 더 되돌리면 방금 전으로 돌아옵니다. Antigravity는 파일이 둘이라서 마지막에 바꾼 파일을 되돌리고, 어느 파일인지 먼저 보여줍니다. 프리셋으로 둘을 함께 바꿨다면 둘 다 되돌립니다.
- **맨 처음 파일로:** [맨 처음 파일로 되돌리기](#맨-처음-파일로-되돌리기)를 보세요. 그 뒤에 바뀐 다른 설정은 사라집니다.

| 백업 폴더의 파일 | 내용 |
|---|---|
| `original.json`, `original.toml` | 앱이 처음 바꾸기 직전의 원본. 지우거나 덮어쓰지 않습니다. |
| `original-no-file.txt` | 원래 설정 파일이 없어서 앱이 새로 만들었다는 표시 |
| `2026-01-31T09-30-00.000000Z.json` | 그 시각(세계 표준시)에 바꾸기 직전의 파일. 최근 10개까지 남습니다. |

> [!WARNING]
> **백업에는 비밀 값이 들어 있을 수 있습니다.** 설정 파일을 그대로 복사한 것이라서 `settings.json`의 `env` 등에 적어 둔 키도 들어갑니다. 백업은 이 PC에만 저장되지만, PC 전체를 백업하거나 동기화하는 프로그램은 이 폴더도 복사할 수 있습니다. 문제를 신고할 때 백업 파일을 첨부하지 마세요.

### 맨 처음 파일로 되돌리기

`original.json`이나 `original.toml`은 앱이 처음 바꾸기 직전의 설정 파일입니다. 이 파일로 되돌릴 일은 드물어서 앱이 대신 해 주지 않습니다. **그 뒤에 직접 바꾸거나 다른 프로그램이 바꾼 내용이 모두 사라지기** 때문입니다. 권한, 모델, MCP 서버 같은 설정도 포함됩니다.

되돌릴 도구마다 이렇게 하세요.

1. 그 도구의 탭을 열고 오른쪽 아래의 **백업 폴더 열기**를 누르세요.
2. 지금 설정 파일을 안전한 곳에 복사해 두세요. 위치는 [무엇을 바꾸나요](#무엇을-바꾸나요)에 있습니다. 직접 바꾸는 파일은 앱이 백업하지 않습니다.
3. 원본을 지금 설정 파일 자리에 덮어쓰고, 이름을 `settings.json`처럼 그 설정 파일의 이름으로 바꾸세요.

대신 `original-no-file.txt`가 있다면 그때는 설정 파일이 없었다는 뜻입니다. 지금 설정 파일에 필요한 내용이 하나도 없을 때만 지우세요.

### 백업 폴더의 위치

| 운영체제 | 위치 |
|---|---|
| Windows | `%LOCALAPPDATA%\io.github.fncberry.skillswitchboard\backups` |
| macOS | `~/Library/Application Support/io.github.fncberry.skillswitchboard/backups` |
| Linux | `~/.local/share/io.github.fncberry.skillswitchboard/backups` |

이 안에 설정 파일마다 폴더가 하나씩 있고, 폴더 이름은 설정 파일의 위치와 같습니다.

| 도구 | `backups` 안의 폴더 |
|---|---|
| Claude Code | `~/.claude/settings.json/` |
| Codex | `~/.codex/config.toml/` |
| Antigravity 스킬 | `~/.gemini/config/skills.json/` |
| Antigravity 플러그인 | `~/.gemini/config/config.json/` |

설정 파일이 링크거나 다른 폴더에 있다면 실제 파일의 위치를 씁니다. 여기서는 `~`와 `settings.json`도 폴더 이름입니다. `~` 폴더가 비어 보이면 숨김 파일을 표시하세요. macOS는 Command+Shift+마침표, Linux 파일 관리자는 대부분 Ctrl+H입니다. 터미널에서는 `~`가 진짜 홈 폴더를 뜻하니 이 폴더를 `~`로 적지 마세요.

## 알아둘 점

- **도구를 찾지 못할 때:** 앱 설정에서 폴더를 직접 고르세요. 앱은 직접 고른 폴더, 환경 변수, 기본 위치 순서로 찾습니다. 셸 설정 파일에만 적은 환경 변수는 아이콘으로 실행한 앱에 보이지 않습니다.
- **프로젝트 설정이 이깁니다.** Claude Code의 스킬이나 플러그인을 여기서 껐는데 어떤 프로젝트에서만 켜져 있다면 그 프로젝트의 `.claude/settings.json`과 `.claude/settings.local.json`을 보세요. Codex 플러그인도 신뢰한 프로젝트의 `.codex/config.toml`에 값이 있으면 그 값이 이깁니다.
- **서로 필요한 플러그인:** 다른 플러그인이 필요로 하는 플러그인은 끄지 않습니다. 특정 프로젝트에만 설치하거나 켠 플러그인과 claude.ai에서 동기화된 플러그인이 무엇을 필요로 하는지는 앱이 알 수 없습니다.
- **Antigravity는 폴더 이름으로 끕니다.** 폴더 이름이 같은 프로젝트 스킬과 플러그인도 함께 꺼집니다. 꺼지는 것은 CLI와 앱에서 확인했습니다. 다만 끈 스킬이 대화에서 빠지는지는 CLI에서만 확인했습니다. VS Code 확장은 아직 확인하지 못했습니다.
- **목록에 없는 플러그인:** Antigravity 앱에 기본으로 들어 있는 플러그인(Swarm)은 목록에 나오지 않습니다.
- **먼저 입력할 것이 있는 Antigravity 플러그인:** API 키처럼 입력할 값이나 확인할 권한이 있는 플러그인은 여기서 켜지 않습니다. 설정 파일로 켜면 그 단계를 건너뛰기 때문입니다. Antigravity의 **Plugins > Installed**나 CLI의 `/plugin`에서 켜세요. 끄는 것은 여기서도 됩니다.
- **자물쇠가 붙은 스킬**은 여기서 하나씩 켜고 끌 수 없습니다. 플러그인에 든 스킬은 플러그인을 통째로 켜고 끄세요. claude.ai에서 동기화된 스킬과 플러그인, ChatGPT 계정에 설치한 Codex 플러그인, Codex 기본 스킬, Antigravity의 예전 폴더나 CLI 전용 폴더에 있는 스킬은 볼 수만 있습니다. 이유는 스킬마다 앱에 나옵니다.

## 개인정보

네트워크 요청을 하지 않고 사용 기록을 모으지 않습니다. `SKILL.md`의 내용은 글자로만 보여주고 실행하지 않습니다.

## 직접 만들기

[Node.js](https://nodejs.org) 24 이상, [Rust](https://rustup.rs) 1.101 이상, 그리고 [운영체제별로 Tauri가 요구하는 것](https://v2.tauri.app/start/prerequisites/)이 필요합니다.

```sh
npm install
npm run app:demo   # 가짜 스킬이 든 임시 홈 폴더로 실행
npm run app        # 내 실제 스킬로 실행. 스위치를 누르면 실제 설정이 바뀝니다.
npm run check      # 타입 검사, clippy, 라이선스 고지 검사, 모든 테스트. 임시 폴더만 씁니다.
npx tauri build    # 설치 파일 만들기
```

요구사항과 도구별 동작은 [docs/SPEC.md](docs/SPEC.md)에 있습니다.

## 아직 없는 것

- 프로젝트별 스킬, WSL, 스킬 설치와 삭제, 다른 도구 추가
- 플러그인 안의 스킬을 하나씩 켜고 끄기, Codex 관리자 폴더(`/etc/codex/skills`)
- claude.ai에서 동기화된 스킬과 플러그인, ChatGPT 계정에 설치한 Codex 플러그인, Antigravity의 예전 폴더에 있는 스킬 켜고 끄기
- Antigravity의 버전별 폴더와 `skills.json`의 `entries`, `inherits`로 불러온 스킬

## 라이선스

[MIT](LICENSE)입니다. 앱에 들어 있는 다른 소프트웨어의 라이선스는 [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt)에 있고, 앱과 함께 설치됩니다.

[src/logos](src/logos)의 로고에는 MIT 라이선스가 적용되지 않습니다. Anthropic, OpenAI, Google의 상표이고, 어떤 도구인지 알려주는 데만 씁니다.
