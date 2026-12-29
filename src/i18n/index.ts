import { createContext, useContext } from "react";
import type { Language, Plugin, Skill, ToolId } from "../api";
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

export type { Messages };
export const MessagesContext = createContext<Messages>(en);
export const useMessages = () => useContext(MessagesContext);
