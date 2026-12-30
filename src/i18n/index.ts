import { createContext, useContext } from "react";
import {
  type ChangeError,
  detailOf,
  type Language,
  type Plugin,
  type PresetError,
  type SettingsFile,
  type Skill,
  type ToolId,
} from "../api";
import { TOOL_NAMES } from "../tools";
import { en } from "./en";
import { ko, type Messages } from "./ko";

/** Korean for "ko" and "ko-KR", English for everything else. */
export function pickLanguage(locale: string | null | undefined): Language {
  return locale?.toLowerCase().split(/[-_]/)[0] === "ko" ? "ko" : "en";
}

export const messages: Record<Language, Messages> = { ko, en };

/** Where a skill came from, such as "Plugin · tools". */
export const sourceLabel = (text: Messages, { source, plugin }: Skill) =>
  [text.source[source], plugin].filter(Boolean).join(" · ");

/** Why a plugin cannot be switched, and where it can. Null if it can be switched here. */
export const pluginReason = (text: Messages, tool: ToolId, { name, readOnly }: Plugin) =>
  readOnly === "account"
    ? text.accountPlugin[tool]
    : readOnly && text.readOnlyReason[readOnly](name);

/** Why a settings file was not changed. */
export function changeReason(text: Messages, error: ChangeError, settingsFile: string) {
  // A rule of the user can be in another file than the switch.
  const file = error.kind === "other-rule" ? error.file : settingsFile;
  return text.changeError[error.kind]("plugins" in error ? error.plugins.join(", ") : file);
}

/** Such as "Codex (~/.codex/config.toml)". */
export const fileNames = (files: SettingsFile[]) =>
  files.map(({ tool, file }) => `${TOOL_NAMES[tool]} (${file})`).join(", ");

/** Why something about a preset did not work. HaltReason.tsx has more about "halted". */
export function presetProblem(text: Messages, error: PresetError): string {
  if (error.kind === "halted") return text.cannotLoad;
  if (error.kind === "changed-since") return text.changedSince(fileNames(error.files));
  if (error.kind !== "failed") return text.presetError[error.kind];
  const file = "file" in error.error ? error.error.file : "";
  const reason = changeReason(text, error.error, file);
  return [reason, detailOf(error.error)].filter(Boolean).join(" ");
}

/** Why a skill is off although its plugin is on. Null if it is not like that. */
export const leftOutReason = (text: Messages, tool: ToolId, plugin: Plugin, skill: Skill) =>
  plugin.state === "on" && plugin.missing.length === 0 && skill.state === "off"
    ? text.leftOut[tool]
    : null;

export type { Messages };
export const MessagesContext = createContext<Messages>(en);
export const useMessages = () => useContext(MessagesContext);
