import type { Messages } from "./ko";

export const en: Messages = {
  views: "Views",
  all: "All",
  settings: "Settings",
  refresh: "Refresh",
  loading: "Looking for skills",
  refreshed: "List refreshed.",
  loadFailed: "The skill list could not be loaded.",

  list: "List",
  details: "Details",

  testMode: "Test mode",
  testModeHelp: "Only the settings in this temporary home folder change:",
  realMode: "Real settings",
  realHome:
    "A switch changes your real settings file at once. The file is backed up on this computer first.",
  toApply: {
    "claude-code":
      "In Claude Code sessions that are already open, enter /reload-plugins or start a new session to apply this.",
    antigravity: "Antigravity applies this from the next conversation on.",
    codex: "Restart Codex to apply this.",
  },
  close: "Close",

  switchFailed: (skill) => `${skill} could not be switched and is back as it was.`,
  pluginSwitchFailed: (plugin) =>
    `The plugin ${plugin} could not be switched and is back as it was.`,
  restoreFailed: "The settings file could not be restored. The current one is unchanged.",
  changeError: {
    "not-allowed": () => "This is not a settings file the app may change, so nothing was written.",
    "leads-outside": (file) =>
      `The settings file (${file}) is linked to a place outside your home folder, so nothing was written. It leads to:`,
    "not-found": () => "It can no longer be found. It may have been removed meanwhile.",
    "read-only": () => "It is read-only.",
    "broken-settings": (file) =>
      `The settings file (${file}) can't be read, so nothing was written. Fix the file and refresh.`,
    "unexpected-shape": (file) =>
      `The settings file (${file}) has an unexpected format, so nothing was written.`,
    "other-rule": (file) =>
      `Another rule you wrote keeps it off. Change that rule in ${file}.`,
    "needs-plugins": (plugins) =>
      `It needs plugins that are off or missing (${plugins}). Turn those on first.`,
    "needed-by-plugins": (plugins) =>
      `Other plugins that are on need it (${plugins}). Turn those off first.`,
    "changed-meanwhile": (file) =>
      `Another program keeps changing the settings file (${file}), so nothing was written. Try again in a moment.`,
    "no-backup": () => "There is no backup to go back to.",
    failed: () => "The file could not be saved.",
  },

  dateTime: (date) => date.toLocaleString("en", { dateStyle: "medium", timeStyle: "medium" }),
  lastBackup: (time, files) => `Last backup: ${time}${files && ` (${files})`}`,
  noBackup: "No backup to go back to yet. A settings file is backed up right before it changes.",
  restoreByHand: (file) =>
    `${file} can't be read, so the app will not replace it. Fix it, or copy a file from the backup folder yourself.`,
  restoreLast: "Restore last backup",
  restoreQuestion: (file, time) =>
    `Bring all of ${file} back to the backup from ${time}? Later changes will be gone. The current file is backed up first.`,
  restore: "Restore",
  cancel: "Cancel",
  restored: "The settings file was restored. Restoring once more takes you back to just before.",
  openBackups: "Open backup folder",
  openBackupsFailed: "The backup folder could not be opened.",

  count: (on, total) => `${on} of ${total} on`,
  countAnywhere: (on, total) => `${on} of ${total} on in at least one tool`,
  total: (total) => (total === 1 ? "1 skill" : `${total} skills`),
  onOf: (on, total) => `${on} of ${total}`,
  countOf: (total) => String(total),
  onlyChangeable: (count) => `Changeable only (${count})`,
  noneChangeable: "There is no skill you can change here.",
  search: "Search names and descriptions",
  found: (count) => `${count} found`,
  noMatch: "No skill matches.",
  empty: "No skills installed.",
  notInstalled: "Not installed",
  notInstalledHelp: (tool) =>
    `No ${tool} settings folder was found on this computer. If it is installed, start it once and refresh. If its folder is somewhere else, pick it in the settings.`,
  pickInSettings: "Pick the folder in the settings",

  claudeProjectNote:
    "Project settings override these global ones. The /skills menu in Claude Code saves to project settings too.",
  antigravityNote:
    "Turning skills off was checked in the Antigravity CLI and app, but not yet in the VS Code extension. It goes by folder name, so a project skill with the same name is hidden as well.",
  configError: (file) => `${file} could not be read, so it is unknown what is on.`,
  configErrorNear: (line, column) => `The problem is near line ${line}, character ${column}.`,
  configErrorDetails: "Original error",
  showFile: "Show file",
  showFileFailed: "The file could not be shown.",

  source: {
    personal: "Personal",
    shared: "Shared",
    account: "Account",
    anthropic: "From Anthropic",
    plugin: "Plugin",
    system: "System",
  },
  category: {
    pinned: "Pinned",
    own: "Added by you",
    anthropic: "From Anthropic",
    account: "claude.ai account",
    plugin: (name) => `Plugin · ${name}`,
    system: "Built into Codex",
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
      `Plugin skills can't be switched one by one here. Turn the whole plugin ${plugin} on or off in the list.`,
    account: () =>
      "Synced from your claude.ai account. Switch it in your skill settings on claude.ai. Some of Anthropic's own skills always sync.",
    system: () =>
      "Built into Codex. To turn all of these off, set enabled = false under [skills.bundled] in a project's .codex/config.toml.",
    "other-folder": () =>
      "In an older or CLI-only Antigravity folder. To turn it off, move the skill folder somewhere else yourself.",
    "not-loaded": () =>
      "The tool does not load this skill, so it can't be switched. Fix its SKILL.md and refresh.",
    "broken-settings": () =>
      "The settings file can't be read, so this can't be changed. Fix the file and refresh.",
    "needs-setup": () =>
      "Before this plugin can be on, Antigravity needs you to fill something in or to agree to something. Turning it on here would skip that step, so the app does not. Turn it on in the Antigravity app under Plugins > Installed, or with /plugin in the CLI.",
    "shown-only": () =>
      "It is read-only, because it could not be checked that the tool follows a change made here. Switch it in the Antigravity app under Plugins > Installed, or with /plugin in the CLI.",
  },
  leftOut: {
    "claude-code": null,
    antigravity: "The plugin itself leaves this skill out in its skills.json.",
    codex:
      "The plugin is on. A [[skills.config]] rule in the config.toml of Codex keeps this skill off. Change it there.",
  },
  problem: {
    unreadable: "SKILL.md can't be read.",
    "missing-frontmatter": "SKILL.md has no details between --- lines at the top.",
    "invalid-frontmatter": "The details at the top of SKILL.md are not valid.",
    "missing-description": "SKILL.md has no description.",
  },

  pin: "Pin",
  pinned: "Pinned. It is at the top of the list.",
  unpinned: "No longer pinned.",
  pinFailed: "The pin could not be saved.",

  partCount: {
    skills: (count) => (count === 1 ? "1 skill" : `${count} skills`),
    commands: (count) => (count === 1 ? "1 command" : `${count} commands`),
    agents: (count) => (count === 1 ? "1 agent" : `${count} agents`),
    hooks: (count) => (count === 1 ? "1 hook" : `${count} hooks`),
    mcpServers: (count) => `${count} MCP`,
    lspServers: (count) => `${count} LSP`,
    apps: (count) => (count === 1 ? "1 app" : `${count} apps`),
    rules: (count) => (count === 1 ? "1 rule" : `${count} rules`),
    sidecars: (count) => (count === 1 ? "1 sidecar" : `${count} sidecars`),
  },
  parts: "Goes on and off with it",
  noParts: "No skills, agents, hooks or MCP servers.",
  otherParts: "If it has anything that is not counted here, that switches with it too.",
  skillsInside: "skills",
  notLoaded: "Needs a plugin that is off",
  missing: (plugins) =>
    `It needs plugins that are off or missing (${plugins}). Claude Code only loads it when those are on.`,
  neededBy: (plugins) =>
    `Other plugins that are on need it (${plugins}). To turn it off, turn those off first.`,
  accountPlugin: {
    "claude-code":
      "Synced from your claude.ai account. It is read-only, because it could not be checked that switching it here really works. Switch it with /plugin in Claude Code.",
    antigravity: "",
    codex:
      "Installed for your ChatGPT account. Whether it is on is saved there, so the app can't always tell. Switch it with /plugins in Codex.",
  },
  pluginNote: {
    "claude-code":
      "A value for this plugin in project settings or in settings managed by your organization comes first. It can still be on in such a project when it is off here.",
    antigravity:
      "Turning plugins off was checked in the Antigravity CLI and app, but not yet in the VS Code extension. It goes by folder name, so a project plugin with the same name goes off as well.",
    codex:
      "A value for this plugin in the .codex/config.toml of a trusted project, or in a config picked with --profile, comes first. It can still be on in such a project when it is off here.",
  },

  sameName: (places) => `The same name is in ${places} places. They switch together.`,
  noDescription: "No description.",

  onIn: (tools) => `On in ${tools.join(", ")}`,
  offEverywhere: "Off everywhere",
  notIn: (tools) => `Not in ${tools.join(", ")}.`,
  differs: "Different content",
  differsHelp: "The folder name is the same, but SKILL.md is not.",

  presets: "Presets",
  presetCount: (count) => (count > 0 ? `${count} saved` : "None yet"),
  presetsUnreadable: "Cannot be read",
  newPreset: "Save the current state",
  newPresetNote: "Make a new preset",
  newPresetHelp:
    "Saves what is on and what is off now under a name. Only skills and plugins that can be switched in this app are included.",
  presetNote: (tools, size) => `${tools} · ${size} ${size === 1 ? "item" : "items"}`,
  presetName: "Name",
  presetTools: "Tools to include",
  inPreset: (skills, plugins) => `Skills ${skills} · Plugins ${plugins}`,
  notReadable: "The settings file cannot be read.",
  noToolsFound: "No tool was found.",
  save: "Save",
  load: "Load",
  rename: "Rename",
  overwrite: "Overwrite with current state",
  overwriteYes: "Overwrite",
  delete: "Delete",
  wouldChange: (on, off) => `Loading it turns ${on} on and ${off} off.`,
  sameAsPreset: "Same as the current state, so nothing would change.",
  nothingToChange: "Nothing would change.",
  leftAlone: (missing, locked, added) => {
    const items = (count: number) => `${count} ${count === 1 ? "item" : "items"}`;
    const are = (count: number) => (count === 1 ? "is" : "are");
    return [
      missing > 0 && `${items(missing)} ${are(missing)} no longer there and will be skipped.`,
      locked > 0 && `${items(locked)} cannot be switched now and will be skipped.`,
      added > 0 && `${items(added)} ${are(added)} not in the preset and will be left alone.`,
    ]
      .filter(Boolean)
      .join(" ");
  },
  comparing: "Comparing with the current state.",
  cannotLoad: "It cannot be loaded now.",
  loadQuestion: (preset, on, off) =>
    `Load the preset ${preset}? It turns ${on} on and ${off} off. The settings files are backed up first.`,
  overwriteQuestion: (preset, tools) =>
    `Replace what is in the preset ${preset} by the current state (${tools})? What was saved before is lost.`,
  overwriteKeeps: (tools) => `What was saved for tools that are not installed now (${tools}) stays.`,
  deleteQuestion: (preset) => `Delete the preset ${preset}? Skills and plugins stay as they are.`,
  turnsOn: (count) => `Turned on: ${count}`,
  turnsOff: (count) => `Turned off: ${count}`,
  locked: (count) => `Skipped, cannot be switched now: ${count}`,
  gone: (count) => `Skipped, no longer there: ${count}`,
  added: (count) => `Left alone, not in the preset: ${count}`,
  sameAsNow: "Nothing changes.",
  pluginNamed: (name) => `${name} (plugin)`,
  presetLoaded: (preset) => `Loaded the preset ${preset}.`,
  undoPreset: "Undo loading",
  undoPresetQuestion: (preset, tools) =>
    `Go back to how it was before the preset ${preset} was loaded? This brings back all settings files it changed (${tools}). The current files are backed up first.`,
  presetUndone: (preset) => `Everything is as it was before the preset ${preset} was loaded.`,
  presetNotUndone: (preset) => `Loading the preset ${preset} was not undone. Nothing changed.`,
  presetPartlyUndone: (preset) => `Loading the preset ${preset} was only undone in part.`,
  changedSince: (files) =>
    `Changed since the preset was loaded: ${files}. All files were left alone, so that nothing in them is lost. "Restore last backup" in the tab of each tool still works.`,
  presetNotLoaded: (preset) => `The preset ${preset} was not loaded. Nothing changed.`,
  presetPartlyLoaded: (preset) => `Only a part of the preset ${preset} was loaded.`,
  presetNotSaved: (preset) => `The change to your presets was not saved: ${preset}`,
  presetSaved: "Preset saved.",
  presetOverwritten: "Preset overwritten with the current state.",
  presetRenamed: "Preset renamed.",
  presetDeleted: "Preset deleted.",
  presetPlugins: {
    "needs-plugins": (plugins) =>
      `The preset would turn this plugin on, but plugins it needs (${plugins}) would be off or are missing. If they are not in the preset, turn them on yourself. If they are, switch everything the way you want it and fix the preset with "Overwrite with current state".`,
    "needed-by-plugins": (plugins) =>
      `The preset would turn this plugin off, but other plugins that would be on (${plugins}) need it. If they are not in the preset, turn them off yourself. If they are, switch everything the way you want it and fix the preset with "Overwrite with current state".`,
  },
  written: "Changed",
  notWritten: "Not changed",
  presetsBroken: (file) => `The file with the presets (${file}) cannot be read.`,
  presetsBrokenHelp:
    "So that no preset is lost, the app does not write to it. Fix the file or move it away, then refresh.",
  presetError: {
    "no-name": "Enter a name.",
    "long-name": "A name can have up to 60 characters.",
    "same-name": "Another preset has this name. Use a different one.",
    "no-tools": "Pick at least one tool.",
    gone: "This preset was not found. It may have been deleted meanwhile.",
    outdated: "A skill or plugin changed in the meantime. Check the new comparison, then load it.",
  },

  language: "Language",
  systemLanguage: "Same as the operating system",
  languageFailed: "The language could not be saved.",
  theme: "Theme",
  themes: {
    modern: "Modern",
    ink: "Ink Blue",
    solarized: "Solarized",
    monokai: "Monokai",
    nord: "Nord",
    dracula: "Dracula",
    gruvbox: "Gruvbox",
  },
  themeHelp: "Light or dark follows the setting of your operating system.",
  themeFailed: "The theme could not be saved.",
  foldersHelp:
    "This is the folder the app reads now. If CLAUDE_CONFIG_DIR or CODEX_HOME is only set in a shell profile, an app started from its icon cannot see it, so pick the folder yourself. This does not change which folder the tool uses.",
  folderSource: {
    default: () => "Default location",
    variable: (tool) =>
      `From the environment variable ${tool === "codex" ? "CODEX_HOME" : "CLAUDE_CONFIG_DIR"}`,
    picked: () => "Picked by you",
  },
  folderNotFound: "The tool was not found here.",
  pickFolder: "Pick a folder",
  hiddenFolders:
    "If the folder dialog hides folders that start with a dot, press Cmd+Shift+Period on macOS or Ctrl+H on Linux.",
  forgetFolder: "Find automatically",
  folderChanged: "Folder changed and list refreshed.",
  wrongFolder: (contents) =>
    `This does not look like a folder of this tool, so nothing changed. Pick the folder that directly contains one of these: ${contents}`,
  outsideTestHome: "In test mode you can only pick folders inside the temporary home folder.",
  folderFailed: "The folder could not be saved.",
  sharedFolder: "Shared skills",
  sharedFolderHelp: "Several tools read this folder. Its location is fixed.",
};
