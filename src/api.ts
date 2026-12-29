// The only file that talks to Rust. The types mirror src-tauri/src/model.rs.
import { invoke } from "@tauri-apps/api/core";

export type ToolId = "claude-code" | "antigravity" | "codex";
export type Language = "ko" | "en";
/** In the order of the settings screen. src/styles/tokens.css has the colors. */
export const THEMES = [
  "modern",
  "ink",
  "solarized",
  "monokai",
  "nord",
  "dracula",
  "gruvbox",
] as const;
export type Theme = (typeof THEMES)[number];
export type Source = "personal" | "shared" | "account" | "anthropic" | "plugin" | "system";
export type SkillState = "on" | "partial" | "off" | "not-loaded" | "unknown";
export type ReadOnly =
  | "plugin"
  | "account"
  | "system"
  | "other-folder"
  | "not-loaded"
  | "broken-settings"
  | "needs-setup"
  | "shown-only";
export type Problem =
  | "unreadable"
  | "missing-frontmatter"
  | "invalid-frontmatter"
  | "missing-description";

export interface Skill {
  id: string;
  folder: string;
  name: string;
  description: string | null;
  source: Source;
  plugin: string | null;
  /** The user keeps it at the top of the lists. */
  pinned: boolean;
  state: SkillState;
  readOnly: ReadOnly | null;
  problem: Problem | null;
  locations: string[];
  /** One mark for each different SKILL.md in `locations`. */
  versions: string[];
}

/** What a plugin brings besides skills, by name. */
export interface PluginParts {
  commands: string[];
  agents: string[];
  hooks: string[];
  mcpServers: string[];
  lspServers: string[];
  apps: string[];
  rules: string[];
  sidecars: string[];
}

/** A bundle of skills and other things that is switched as a whole. */
export interface Plugin {
  /** Never the same as the ID of a skill. */
  id: string;
  /** Also the `plugin` of its skills. */
  name: string;
  description: string | null;
  /** On or off in the settings. See `missing`. */
  state: SkillState;
  readOnly: ReadOnly | null;
  pinned: boolean;
  parts: PluginParts;
  /** Plugins it needs that are not on. The tool does not load it without them. */
  missing: string[];
  /** Plugins that are on and need this one. */
  neededBy: string[];
  location: string;
}

export interface ConfigError {
  file: string;
  position: { line: number; column: number } | null;
  message: string;
}

export type FolderSource = "default" | "variable" | "picked";

export interface ToolReport {
  tool: ToolId;
  installed: boolean;
  folder: string;
  folderSource: FolderSource;
  skills: Skill[];
  plugins: Plugin[];
  /** The files that say which skills and which plugins are off. Often the same one. */
  settingsFiles: { skills: string; plugins: string };
  /** One for each settings file that cannot be read. */
  configErrors: ConfigError[];
  /** What `restoreSettings` would bring back: when it was saved, and which files. */
  lastBackup: { time: string; files: string[] } | null;
}

export interface Overview {
  /** The made-up home of a development run. Null for the user's own settings. */
  testHome: string | null;
  /** Picked in the settings. Null follows the operating system. */
  language: Language | null;
  theme: Theme;
  sharedFolder: string;
  tools: ToolReport[];
}

export type ChangeError =
  | {
      kind:
        | "not-allowed"
        | "not-found"
        | "read-only"
        | "unexpected-shape"
        | "changed-meanwhile"
        | "no-backup";
    }
  | { kind: "needs-plugins" | "needed-by-plugins"; plugins: string[] }
  | { kind: "other-rule"; file: string; rule: string | null }
  | { kind: "leads-outside"; target: string }
  | ({ kind: "broken-settings" } & ConfigError)
  | { kind: "failed"; file: string; message: string };

export type FolderError =
  | { kind: "wrong-folder"; contents: string[] }
  | { kind: "outside-test-home" }
  | { kind: "failed"; message: string };

export const listTools = () => invoke<Overview>("list_tools");
/**
 * Takes the ID of a skill or a plugin. Rejects with a ChangeError. The settings file is
 * unchanged in that case.
 */
export const setEnabled = (id: string, on: boolean) => invoke<Overview>("set_enabled", { id, on });
/** Takes the same IDs. Changes no settings of a tool. Rejects with a ChangeError. */
export const setPinned = (ids: string[], on: boolean) =>
  invoke<Overview>("set_pinned", { ids, on });
/** Rejects with a ChangeError, like `setEnabled`. */
export const restoreSettings = (tool: ToolId) => invoke<Overview>("restore_settings", { tool });
export const revealSettings = (tool: ToolId) => invoke<void>("reveal_settings", { tool });
export const openBackups = (tool: ToolId) => invoke<void>("open_backups", { tool });
/** Tauri itself reports its own problems as plain text. */
export const asChangeError = (error: unknown): ChangeError =>
  typeof error === "object" && error !== null && "kind" in error
    ? (error as ChangeError)
    : { kind: "failed", file: "", message: String(error) };
/** What the system or the rule in the way says, or where a link leads. */
export function detailOf(error: ChangeError): string | null {
  switch (error.kind) {
    case "leads-outside":
      return error.target;
    case "other-rule":
      return error.rule;
    case "failed":
      return `${error.file} ${error.message}`.trim();
    default:
      return null;
  }
}
/** Rust opens the dialog. Resolves to false when it was cancelled, rejects with a FolderError. */
export const pickFolder = (tool: ToolId) => invoke<boolean>("pick_folder", { tool });
export const forgetFolder = (tool: ToolId) => invoke<void>("forget_folder", { tool });
/** Rejects with a ChangeError, and so does `setTheme`. */
export const setLanguage = (language: Language | null) =>
  invoke<void>("set_language", { language });
export const setTheme = (theme: Theme) => invoke<void>("set_theme", { theme });
export const osLanguage = () => invoke<string | null>("os_language");
