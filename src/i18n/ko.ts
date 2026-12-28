export const ko = {
  tools: "도구",
  refresh: "새로고침",
  loading: "스킬을 찾는 중이에요",
  refreshed: "목록을 새로 읽었어요.",
  loadFailed: "스킬 목록을 불러오지 못했어요.",

  count: (on: number, total: number) => `${total}개 중 ${on}개 켜짐`,
  total: (total: number) => `스킬 ${total}개`,
  empty: "설치된 스킬이 없어요.",
  notInstalled: "설치되지 않음",
  notInstalledHelp: (tool: string) =>
    `이 컴퓨터에서 ${tool} 설정 폴더를 찾지 못했어요. 설치했다면 한 번 실행한 뒤 새로고침하세요.`,

  claudeProjectNote:
    "프로젝트 설정이 이 전역 설정보다 우선해요. Claude Code의 /skills 메뉴도 프로젝트 설정에 저장돼요.",
  configError: (file: string) => `${file} 파일을 해석할 수 없어서 켜짐 여부를 알 수 없어요.`,

  source: {
    personal: "개인",
    shared: "공유",
    account: "계정",
    plugin: "플러그인",
    system: "시스템",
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
    plugin:
      "플러그인 스킬은 하나씩 끌 수 없어요. Claude Code의 /plugin에서 플러그인 전체를 켜고 끄세요.",
    account: "claude.ai 계정에서 동기화된 스킬이에요. claude.ai의 스킬 설정에서 켜고 끄세요.",
    system: "Codex에 기본으로 들어 있는 스킬이라 이 버전에서는 바꿀 수 없어요.",
    "other-folder":
      "Antigravity의 예전 폴더나 CLI 전용 폴더에 있어서 이 버전에서는 바꿀 수 없어요.",
  },
  problem: {
    unreadable: "SKILL.md를 읽을 수 없어요.",
    "missing-frontmatter": "SKILL.md 맨 위에 ---로 감싼 정보가 없어요.",
    "invalid-frontmatter": "SKILL.md 맨 위의 정보 형식이 잘못됐어요.",
    "missing-description": "SKILL.md에 설명이 없어요.",
  },

  sameName: (places: number) => `같은 이름이 ${places}곳에 있어요. 함께 켜지고 꺼져요.`,
  folder: "폴더",
  fromPlugin: "플러그인",
};

export type Messages = typeof ko;
