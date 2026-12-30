import type { Theme, ToolId } from "../api";

export const ko = {
  views: "화면",
  all: "전체",
  settings: "설정",
  refresh: "새로고침",
  loading: "스킬을 찾는 중이에요",
  refreshed: "목록을 새로 읽었어요.",
  loadFailed: "스킬 목록을 불러오지 못했어요.",

  list: "목록",
  details: "상세",

  testMode: "테스트 모드",
  testModeHelp: "이 임시 홈 폴더의 설정만 바뀌어요:",
  realMode: "실제 설정",
  realHome: "스위치를 누르면 실제 설정 파일이 바로 바뀌어요. 바꾸기 전 파일은 이 PC에 백업해요.",
  toApply: {
    "claude-code":
      "이미 열린 Claude Code 세션에는 /reload-plugins를 입력하거나 세션을 새로 시작해야 적용돼요.",
    antigravity: "Antigravity에서는 새 대화부터 적용돼요.",
    codex: "Codex를 재시작해야 적용돼요.",
  } satisfies Record<ToolId, string>,
  close: "닫기",

  switchFailed: (skill: string) => `${skill} 스킬을 바꾸지 못해서 원래대로 되돌렸어요.`,
  pluginSwitchFailed: (plugin: string) => `${plugin} 플러그인을 바꾸지 못해서 원래대로 되돌렸어요.`,
  restoreFailed: "설정 파일을 되돌리지 못했어요. 지금 파일은 그대로예요.",
  changeError: {
    "not-allowed": () => "앱이 바꿀 수 있는 설정 파일이 아니라서 쓰지 않았어요.",
    "leads-outside": (file: string) =>
      `설정 파일(${file})이 홈 폴더 밖으로 연결되어 있어서 쓰지 않았어요. 연결된 곳:`,
    "not-found": () => "더 이상 찾을 수 없어요. 그사이에 지워졌을 수 있어요.",
    "read-only": () => "읽기 전용이에요.",
    "broken-settings": (file: string) =>
      `설정 파일(${file})을 읽을 수 없어서 쓰지 않았어요. 파일을 고친 뒤 새로고침하세요.`,
    "unexpected-shape": (file: string) =>
      `설정 파일(${file})의 형식이 예상과 달라서 쓰지 않았어요.`,
    "other-rule": (file: string) =>
      `직접 적은 다른 규칙 때문에 켜지지 않아요. ${file} 파일에서 그 규칙을 고치세요.`,
    "needs-plugins": (plugins: string) =>
      `필요한 플러그인(${plugins})이 꺼져 있거나 없어요. 그 플러그인을 먼저 켜세요.`,
    "needed-by-plugins": (plugins: string) =>
      `켜져 있는 다른 플러그인(${plugins})이 이 플러그인을 쓰고 있어요. 그 플러그인을 먼저 끄세요.`,
    "changed-meanwhile": (file: string) =>
      `다른 프로그램이 설정 파일(${file})을 계속 바꾸고 있어서 쓰지 않았어요. 잠시 뒤 다시 해보세요.`,
    "no-backup": () => "되돌릴 백업이 없어요.",
    failed: () => "파일을 저장하지 못했어요.",
  },

  dateTime: (date: Date) => date.toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "medium" }),
  lastBackup: (time: string, files: string) =>
    `가장 최근 백업: ${time}${files && ` (${files})`}`,
  noBackup: "되돌릴 백업이 아직 없어요. 설정 파일은 바꾸기 직전에 백업해요.",
  restoreByHand: (file: string) =>
    `${file} 파일을 읽을 수 없어서 앱이 되돌리지 않아요. 고치거나 백업 폴더의 파일을 직접 복사하세요.`,
  restoreLast: "최근 백업으로 되돌리기",
  restoreQuestion: (file: string, time: string) =>
    `${file} 전체를 ${time} 백업으로 되돌릴까요? 그 뒤에 바뀐 내용은 사라져요. 지금 파일은 먼저 백업해요.`,
  restore: "되돌리기",
  cancel: "취소",
  restored: "설정 파일을 되돌렸어요. 한 번 더 되돌리면 방금 전으로 돌아가요.",
  openBackups: "백업 폴더 열기",
  openBackupsFailed: "백업 폴더를 열지 못했어요.",

  count: (on: number, total: number) => `${total}개 중 ${on}개 켜짐`,
  countAnywhere: (on: number, total: number) => `${total}개 중 ${on}개가 한 도구 이상에서 켜짐`,
  total: (total: number) => `스킬 ${total}개`,
  /** After the name of a tab. */
  onOf: (on: number, total: number) => `${total}개 중 ${on}개`,
  countOf: (total: number) => `${total}개`,
  onlyChangeable: (count: number) => `변경 가능한 것만 (${count})`,
  noneChangeable: "변경할 수 있는 스킬이 없어요.",
  search: "이름·설명 검색",
  found: (count: number) => `검색 결과 ${count}개`,
  noMatch: "조건에 맞는 스킬이 없어요.",
  empty: "설치된 스킬이 없어요.",
  notInstalled: "설치되지 않음",
  notInstalledHelp: (tool: string) =>
    `이 컴퓨터에서 ${tool} 설정 폴더를 찾지 못했어요. 설치했다면 한 번 실행한 뒤 새로고침하세요. 폴더를 다른 곳으로 옮겼다면 설정에서 직접 고를 수 있어요.`,
  pickInSettings: "설정에서 폴더 고르기",

  claudeProjectNote:
    "프로젝트 설정이 이 전역 설정보다 우선해요. Claude Code의 /skills 메뉴도 프로젝트 설정에 저장돼요.",
  antigravityNote:
    "Antigravity CLI와 앱에서 꺼지는 것을 확인했고, VS Code 확장은 아직 확인하지 않았어요. 폴더 이름으로 끄기 때문에 이름이 같은 프로젝트 스킬도 함께 숨겨져요.",
  configError: (file: string) => `${file} 파일을 읽을 수 없어서 켜짐 여부를 알 수 없어요.`,
  configErrorNear: (line: number, column: number) =>
    `${line}번째 줄 ${column}번째 글자 근처에 문제가 있어요.`,
  configErrorDetails: "원문 오류 보기",
  showFile: "파일 위치 열기",
  showFileFailed: "파일 위치를 열지 못했어요.",

  source: {
    personal: "개인",
    shared: "공유",
    account: "계정",
    anthropic: "Anthropic 제공",
    plugin: "플러그인",
    system: "시스템",
  },
  category: {
    pinned: "고정",
    own: "직접 추가한 스킬",
    anthropic: "Anthropic 제공 스킬",
    account: "claude.ai 계정 스킬",
    plugin: (name: string) => `플러그인 · ${name}`,
    system: "Codex 기본 스킬",
  },
  state: {
    on: "켜짐",
    partial: "부분 켜짐",
    off: "꺼짐",
    "not-loaded": "불러오지 않음",
    unknown: "알 수 없음",
  },

  readOnly: "읽기 전용",
  readOnlyReason: {
    plugin: (plugin: string) =>
      `플러그인 스킬은 여기서 하나씩 끌 수 없어요. 목록에서 ${plugin} 플러그인을 통째로 켜거나 끄세요.`,
    account: () =>
      "claude.ai 계정에서 동기화된 스킬이에요. claude.ai의 스킬 설정에서 켜거나 끄세요. Anthropic 기본 스킬 일부는 항상 동기화돼요.",
    system: () =>
      "Codex에 들어 있는 스킬이에요. 프로젝트의 .codex/config.toml에서 [skills.bundled]를 enabled = false로 두면 한꺼번에 꺼져요.",
    "other-folder": () =>
      "Antigravity의 예전 폴더나 CLI 전용 폴더에 있어요. 끄려면 스킬 폴더를 직접 다른 곳으로 옮기세요.",
    "not-loaded": () =>
      "도구가 이 스킬을 불러오지 않아서 켜고 끌 수 없어요. SKILL.md를 고친 뒤 새로고침하세요.",
    "broken-settings": () =>
      "설정 파일을 읽을 수 없어서 바꿀 수 없어요. 파일을 고친 뒤 새로고침하세요.",
    "needs-setup": () =>
      "켜기 전에 Antigravity에서 입력하거나 확인할 것이 있는 플러그인이에요. 여기서 켜면 그 단계를 건너뛰기 때문에 켜지 않아요. Antigravity 앱의 Plugins > Installed나 CLI의 /plugin에서 켜세요.",
    "shown-only": () =>
      "앱에서 바꿔도 도구가 따르는지 확인되지 않아서 읽기 전용으로 뒀어요. Antigravity 앱의 Plugins > Installed나 CLI의 /plugin에서 켜거나 끄세요.",
  },
  /** For a skill that is off although its plugin is on. */
  leftOut: {
    "claude-code": null,
    antigravity: "플러그인이 자기 skills.json에서 이 스킬을 빼 두었어요.",
    codex:
      "플러그인은 켜져 있어요. Codex의 config.toml에 있는 [[skills.config]] 규칙이 이 스킬을 끄고 있어요. 바꾸려면 그 규칙을 고치세요.",
  } as Record<ToolId, string | null>,
  problem: {
    unreadable: "SKILL.md를 읽을 수 없어요.",
    "missing-frontmatter": "SKILL.md 맨 위에 ---로 감싼 정보가 없어요.",
    "invalid-frontmatter": "SKILL.md 맨 위의 정보 형식이 잘못됐어요.",
    "missing-description": "SKILL.md에 설명이 없어요.",
  },

  pin: "고정",
  pinned: "고정했어요. 목록 맨 위에 있어요.",
  unpinned: "고정을 풀었어요.",
  pinFailed: "고정을 저장하지 못했어요.",

  /** For a heading of the list. */
  partCount: {
    skills: (count: number) => `스킬 ${count}`,
    commands: (count: number) => `명령 ${count}`,
    agents: (count: number) => `에이전트 ${count}`,
    hooks: (count: number) => `훅 ${count}`,
    mcpServers: (count: number) => `MCP 서버 ${count}`,
    lspServers: (count: number) => `LSP 서버 ${count}`,
    apps: (count: number) => `앱 ${count}`,
    rules: (count: number) => `규칙 ${count}`,
    sidecars: (count: number) => `사이드카 ${count}`,
  },
  parts: "함께 켜지고 꺼지는 것",
  noParts: "스킬, 에이전트, 훅, MCP 서버가 없어요.",
  otherParts: "여기에 세지 않은 것이 들어 있으면 그것도 함께 켜지고 꺼져요.",
  skillsInside: "스킬 목록",
  notLoaded: "필요한 플러그인이 꺼짐",
  missing: (plugins: string) =>
    `필요한 플러그인(${plugins})이 꺼져 있거나 없어요. 그 플러그인이 켜져 있어야 이 플러그인을 불러와요.`,
  neededBy: (plugins: string) =>
    `켜져 있는 다른 플러그인(${plugins})이 이 플러그인을 쓰고 있어요. 이 플러그인을 끄려면 그쪽을 먼저 끄세요.`,
  accountPlugin: {
    "claude-code":
      "claude.ai 계정에서 동기화된 플러그인이에요. 앱에서 끄면 정말 꺼지는지 확인하지 못해서 읽기 전용으로 뒀어요. Claude Code의 /plugin에서 켜거나 끄세요.",
    // It has none of these.
    antigravity: "",
    codex:
      "ChatGPT 계정에 설치한 플러그인이에요. 켜져 있는지는 계정에 저장돼서 앱이 알 수 없는 경우가 있어요. Codex의 /plugins에서 켜거나 끄세요.",
  } satisfies Record<ToolId, string>,
  pluginNote: {
    "claude-code":
      "프로젝트 설정이나 조직이 관리하는 설정에 이 플러그인의 값이 있으면 그 값이 우선해요. 여기서 꺼도 그 프로젝트에서는 켜져 있을 수 있어요.",
    antigravity:
      "Antigravity CLI와 앱에서 꺼지는 것을 확인했고, VS Code 확장은 아직 확인하지 않았어요. 폴더 이름으로 끄기 때문에 이름이 같은 프로젝트 플러그인도 함께 꺼져요.",
    codex:
      "신뢰한 프로젝트의 .codex/config.toml이나 --profile로 고른 설정에 이 플러그인의 값이 있으면 그 값이 우선해요. 여기서 꺼도 그 프로젝트에서는 켜져 있을 수 있어요.",
  } satisfies Record<ToolId, string>,

  sameName: (places: number) => `같은 이름이 ${places}곳에 있어요. 함께 켜지고 꺼져요.`,
  noDescription: "설명이 없어요.",

  onIn: (tools: string[]) => `${tools.join(", ")}에서 켜짐`,
  offEverywhere: "모두 꺼짐",
  notIn: (tools: string[]) => `${tools.join(", ")}에는 없어요.`,
  differs: "내용 다름",
  differsHelp: "폴더 이름은 같지만 SKILL.md 내용이 서로 달라요.",

  presets: "프리셋",
  presetCount: (count: number) => (count > 0 ? `${count}개 저장됨` : "아직 없음"),
  presetsUnreadable: "읽을 수 없음",
  newPreset: "지금 상태 저장",
  newPresetNote: "새 프리셋 만들기",
  newPresetHelp:
    "지금 켜진 것과 꺼진 것을 이름 붙여 저장해요. 이 앱에서 바꿀 수 있는 스킬과 플러그인만 담겨요.",
  presetNote: (tools: string, size: number) => `${tools} · ${size}개`,
  presetName: "이름",
  presetTools: "담을 도구",
  inPreset: (skills: number, plugins: number) => `스킬 ${skills} · 플러그인 ${plugins}`,
  notReadable: "설정 파일을 읽을 수 없어요.",
  noToolsFound: "설치된 도구를 찾지 못했어요.",
  save: "저장",
  load: "불러오기",
  rename: "이름 바꾸기",
  overwrite: "지금 상태로 덮어쓰기",
  overwriteYes: "덮어쓰기",
  delete: "삭제",
  wouldChange: (on: number, off: number) => `불러오면 ${on}개가 켜지고 ${off}개가 꺼져요.`,
  sameAsPreset: "지금 상태와 같아서 바뀔 것이 없어요.",
  nothingToChange: "바뀔 것이 없어요.",
  leftAlone: (missing: number, locked: number, added: number) =>
    [
      missing > 0 && `지금 없는 것 ${missing}개는 건너뛰어요.`,
      locked > 0 && `지금 바꿀 수 없는 것 ${locked}개는 건너뛰어요.`,
      added > 0 && `프리셋에 없는 것 ${added}개는 그대로 둬요.`,
    ]
      .filter(Boolean)
      .join(" "),
  comparing: "지금 상태와 비교하는 중이에요.",
  cannotLoad: "지금은 불러올 수 없어요.",
  loadQuestion: (preset: string, on: number, off: number) =>
    `${preset} 프리셋을 불러올까요? ${on}개를 켜고 ${off}개를 꺼요. 지금 설정 파일은 먼저 백업해요.`,
  overwriteQuestion: (preset: string, tools: string) =>
    `${preset} 프리셋의 내용을 지금 상태(${tools})로 바꿀까요? 전에 저장한 내용은 사라져요.`,
  overwriteKeeps: (tools: string) =>
    `지금 설치되어 있지 않은 도구(${tools})의 내용은 그대로 남아요.`,
  deleteQuestion: (preset: string) =>
    `${preset} 프리셋을 삭제할까요? 스킬과 플러그인은 바뀌지 않아요.`,
  /** What loading a preset does, in one tool. */
  turnsOn: (count: number) => `켜지는 것 ${count}`,
  turnsOff: (count: number) => `꺼지는 것 ${count}`,
  locked: (count: number) => `지금 바꿀 수 없어서 건너뛰는 것 ${count}`,
  gone: (count: number) => `지금 없어서 건너뛰는 것 ${count}`,
  added: (count: number) => `프리셋에 없어서 그대로 두는 것 ${count}`,
  sameAsNow: "바뀌는 것이 없어요.",
  pluginNamed: (name: string) => `${name} (플러그인)`,
  presetLoaded: (preset: string) => `${preset} 프리셋을 불러왔어요.`,
  undoPreset: "불러오기 전으로 되돌리기",
  undoPresetQuestion: (preset: string, tools: string) =>
    `${preset} 프리셋을 불러오기 전으로 되돌릴까요? 그때 바뀐 설정 파일(${tools})을 한꺼번에 되돌려요. 지금 파일은 먼저 백업해요.`,
  presetUndone: (preset: string, tools: string) =>
    `${preset} 프리셋을 불러오기 전으로 되돌렸어요 (${tools}).`,
  presetNotUndone: (preset: string) =>
    `${preset} 프리셋을 불러오기 전으로 되돌리지 않았어요. 바뀐 것은 없어요.`,
  presetPartlyUndone: (preset: string) =>
    `${preset} 프리셋을 불러오기 전으로 끝까지 되돌리지 못했어요.`,
  changedSince: (files: string) =>
    `불러온 뒤에 바뀐 파일이 있어요: ${files}. 그 내용이 사라지지 않게 모두 그대로 뒀어요. 도구 하나만 되돌리려면 그 도구 탭의 맨 아래를 보세요.`,
  presetNotLoaded: (preset: string) =>
    `${preset} 프리셋을 불러오지 않았어요. 바뀐 것은 없어요.`,
  presetPartlyLoaded: (preset: string) =>
    `${preset} 프리셋을 끝까지 불러오지 못했어요. 일부만 바뀌었어요.`,
  presetNotSaved: (preset: string) => `프리셋의 변경을 저장하지 못했어요: ${preset}`,
  presetSaved: "프리셋을 저장했어요.",
  presetOverwritten: "프리셋을 지금 상태로 덮어썼어요.",
  presetRenamed: "프리셋의 이름을 바꿨어요.",
  presetDeleted: "프리셋을 삭제했어요.",
  /** Why a preset does not work, in the words of how it would end. */
  presetPlugins: {
    "needs-plugins": (plugins: string) =>
      `프리셋대로 하면 이 플러그인은 켜지는데, 필요한 플러그인(${plugins})이 꺼져 있거나 없어요. 그 플러그인이 프리셋에 없다면 직접 켜세요. 프리셋에 있다면 원하는 대로 켜고 끈 뒤 "지금 상태로 덮어쓰기"로 프리셋을 고치세요.`,
    "needed-by-plugins": (plugins: string) =>
      `프리셋대로 하면 이 플러그인은 꺼지는데, 켜져 있을 다른 플러그인(${plugins})이 이 플러그인을 써요. 그 플러그인이 프리셋에 없다면 직접 끄세요. 프리셋에 있다면 원하는 대로 켜고 끈 뒤 "지금 상태로 덮어쓰기"로 프리셋을 고치세요.`,
  },
  /** Before the names of tools and files. */
  written: "바뀜",
  notWritten: "그대로임",
  presetsBroken: (file: string) => `프리셋 파일(${file})을 읽을 수 없어요.`,
  presetsBrokenHelp:
    "저장한 프리셋을 잃지 않게 이 파일에는 쓰지 않아요. 파일을 고치거나 다른 곳으로 옮긴 뒤 새로고침하세요.",
  presetError: {
    "no-name": "이름을 입력하세요.",
    "long-name": "이름은 60자까지 쓸 수 있어요.",
    "same-name": "이름이 같은 프리셋이 있어요. 다른 이름을 쓰세요.",
    "no-tools": "담을 도구를 하나 이상 고르세요.",
    gone: "프리셋을 찾을 수 없어요. 그사이에 지워졌을 수 있어요.",
    outdated:
      "그사이에 스킬이나 플러그인이 바뀌었어요. 다시 비교한 내용을 확인하고 불러오세요.",
  },

  language: "언어",
  systemLanguage: "운영체제 언어 따르기",
  languageFailed: "언어를 저장하지 못했어요.",
  theme: "테마",
  themes: {
    modern: "모던",
    ink: "잉크 블루",
    solarized: "솔라라이즈드",
    monokai: "모노카이",
    nord: "노르드",
    dracula: "드라큘라",
    gruvbox: "그루브박스",
  } satisfies Record<Theme, string>,
  themeHelp: "밝은 색과 어두운 색 중 무엇을 쓸지는 운영체제 설정을 따라요.",
  themeFailed: "테마를 저장하지 못했어요.",
  foldersHelp:
    "앱이 지금 읽는 폴더예요. CLAUDE_CONFIG_DIR이나 CODEX_HOME을 셸 설정 파일에만 적었다면 아이콘으로 실행한 앱에는 보이지 않으니 폴더를 직접 고르세요. 여기서 골라도 도구가 쓰는 폴더는 바뀌지 않아요.",
  folderSource: {
    default: () => "기본 위치",
    variable: (tool: ToolId) =>
      `환경 변수 ${tool === "codex" ? "CODEX_HOME" : "CLAUDE_CONFIG_DIR"}에서 찾음`,
    picked: () => "직접 고름",
  },
  folderNotFound: "이 위치에서 도구를 찾지 못했어요.",
  pickFolder: "폴더 고르기",
  hiddenFolders:
    "폴더 선택 창에 점(.)으로 시작하는 폴더가 안 보이면 macOS는 Cmd+Shift+마침표, 리눅스는 Ctrl+H를 누르세요.",
  forgetFolder: "자동으로 찾기",
  folderChanged: "폴더를 바꾸고 목록을 새로 읽었어요.",
  wrongFolder: (contents: string) =>
    `이 도구의 폴더가 아닌 것 같아서 바꾸지 않았어요. 다음 중 하나가 바로 안에 있는 폴더를 고르세요: ${contents}`,
  outsideTestHome: "테스트 모드에서는 임시 홈 폴더 안의 폴더만 고를 수 있어요.",
  folderFailed: "폴더를 저장하지 못했어요.",
  sharedFolder: "공유 스킬",
  sharedFolderHelp: "여러 도구가 함께 읽는 폴더예요. 위치가 정해져 있어서 바꿀 수 없어요.",
};

export type Messages = typeof ko;
