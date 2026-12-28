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
  configError: ConfigError | null;
}

export const listTools = () => invoke<ToolReport[]>("list_tools");
export const revealSettings = (tool: ToolId) => invoke<void>("reveal_settings", { tool });
export const osLanguage = () => invoke<string | null>("os_language");
