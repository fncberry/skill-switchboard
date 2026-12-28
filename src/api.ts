// The only file that talks to Rust. The types mirror src-tauri/src/model.rs.
import { invoke } from "@tauri-apps/api/core";

export type ToolId = "claude-code" | "antigravity" | "codex";
export type Source = "personal" | "shared" | "account" | "plugin" | "system";
export type SkillState = "on" | "partial" | "off" | "not-loaded" | "unknown";
export type ReadOnly =
  | "plugin"
  | "account"
  | "system"
  | "other-folder"
  | "not-loaded"
  | "broken-settings";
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
  state: SkillState;
  readOnly: ReadOnly | null;
  problem: Problem | null;
  locations: string[];
}

export interface ConfigError {
  file: string;
  position: { line: number; column: number } | null;
  message: string;
}

export interface ToolReport {
  tool: ToolId;
  installed: boolean;
  skills: Skill[];
  settingsFile: string;
  configError: ConfigError | null;
  /** When the version was saved that `restoreSettings` would bring back. */
  lastBackup: string | null;
}

export interface Overview {
  /** The made-up home of a development run. Null for the user's own settings. */
  testHome: string | null;
  tools: ToolReport[];
}

export type ChangeError =
  | {
      kind:
        | "not-allowed"
        | "not-found"
        | "read-only"
        | "unexpected-shape"
        | "other-rule"
        | "changed-meanwhile"
        | "no-backup";
    }
  | { kind: "leads-outside"; target: string }
  | ({ kind: "broken-settings" } & ConfigError)
  | { kind: "failed"; file: string; message: string };

export const listTools = () => invoke<Overview>("list_tools");
/** Rejects with a ChangeError. The settings file is unchanged in that case. */
export const setEnabled = (id: string, on: boolean) => invoke<Overview>("set_enabled", { id, on });
/** Rejects with a ChangeError, like `setEnabled`. */
export const restoreSettings = (tool: ToolId) => invoke<Overview>("restore_settings", { tool });
export const revealSettings = (tool: ToolId) => invoke<void>("reveal_settings", { tool });
export const openBackups = (tool: ToolId) => invoke<void>("open_backups", { tool });
export const osLanguage = () => invoke<string | null>("os_language");
