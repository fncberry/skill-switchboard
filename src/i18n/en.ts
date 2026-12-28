import type { Messages } from "./ko";

export const en: Messages = {
  tools: "Tools",
  refresh: "Refresh",
  loading: "Looking for skills",
  refreshed: "List refreshed.",
  loadFailed: "The skill list could not be loaded.",

  count: (on, total) => `${on} of ${total} on`,
  total: (total) => (total === 1 ? "1 skill" : `${total} skills`),
  empty: "No skills installed.",
  notInstalled: "Not installed",
  notInstalledHelp: (tool) =>
    `No ${tool} settings folder was found on this computer. If it is installed, start it once and refresh.`,

  claudeProjectNote:
    "Project settings override these global ones. The /skills menu in Claude Code saves to project settings too.",
  configError: (file) => `${file} could not be parsed, so it is unknown which skills are on.`,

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
    plugin:
      "Plugin skills can't be switched one by one. Turn the whole plugin on or off with /plugin in Claude Code.",
    account: "Synced from your claude.ai account. Switch it in your skill settings on claude.ai.",
    system: "Built into Codex. This version of the app can't change it.",
    "other-folder":
      "In an older or CLI-only Antigravity folder. This version of the app can't change it.",
  },
  problem: {
    unreadable: "SKILL.md can't be read.",
    "missing-frontmatter": "SKILL.md has no details between --- lines at the top.",
    "invalid-frontmatter": "The details at the top of SKILL.md are not valid.",
    "missing-description": "SKILL.md has no description.",
  },

  sameName: (places) => `The same name is in ${places} places. They switch together.`,
  folder: "Folder",
  fromPlugin: "Plugin",
};
