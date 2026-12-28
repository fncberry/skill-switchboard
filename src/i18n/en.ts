import type { Messages } from "./ko";

export const en: Messages = {
  tools: "Tools",
  refresh: "Refresh",
  loading: "Looking for skills",
  refreshed: "List refreshed.",
  loadFailed: "The skill list could not be loaded.",

  count: (on, total) => `${on} of ${total} on`,
  total: (total) => (total === 1 ? "1 skill" : `${total} skills`),
  changeable: (count) => `${count} changeable`,
  onlyChangeable: "Changeable only",
  noneChangeable: "There is no skill you can change here.",
  empty: "No skills installed.",
  notInstalled: "Not installed",
  notInstalledHelp: (tool) =>
    `No ${tool} settings folder was found on this computer. If it is installed, start it once and refresh.`,

  claudeProjectNote:
    "Project settings override these global ones. The /skills menu in Claude Code saves to project settings too.",
  configError: (file) => `${file} could not be read, so it is unknown which skills are on.`,
  configErrorNear: (line, column) => `The problem is near line ${line}, character ${column}.`,
  configErrorDetails: "Original error",
  showFile: "Show file",
  showFileFailed: "The file could not be shown.",

  source: {
    personal: "Personal",
    shared: "Shared",
    account: "Account",
    plugin: "Plugin",
    system: "System",
  },
  state: {
    on: "On",
    partial: "Partly on",
    off: "Off",
    "not-loaded": "Not loaded",
    unknown: "Unknown",
  },

  readOnly: "Read-only",
  readOnlyReason: {
    plugin: (plugin) =>
      `Plugin skills can't be switched one by one. Open /plugin in Claude Code and turn all of ${plugin} on or off.`,
    account: () =>
      "Synced from your claude.ai account. Switch it in your skill settings on claude.ai. Some of Anthropic's own skills always sync.",
    system: () =>
      "Built into Codex. To turn all of these off, set enabled = false under [skills.bundled] in a project's .codex/config.toml.",
    "other-folder": () =>
      "In an older or CLI-only Antigravity folder. To turn it off, move the skill folder somewhere else yourself.",
    "not-loaded": () =>
      "The tool does not load this skill, so it can't be switched. Fix its SKILL.md and refresh.",
    "broken-settings": () =>
      "The settings file can't be read, so nothing can be changed. Fix the file and refresh.",
  },
  problem: {
    unreadable: "SKILL.md can't be read.",
    "missing-frontmatter": "SKILL.md has no details between --- lines at the top.",
    "invalid-frontmatter": "The details at the top of SKILL.md are not valid.",
    "missing-description": "SKILL.md has no description.",
  },

  sameName: (places) => `The same name is in ${places} places. They switch together.`,
  folder: "Folder",
};
