import { createContext, useContext } from "react";
import { en } from "./en";
import { ko, type Messages } from "./ko";

export type Language = "ko" | "en";

/** Korean for "ko" and "ko-KR", English for everything else. */
export function pickLanguage(locale: string | null | undefined): Language {
  return locale?.toLowerCase().split(/[-_]/)[0] === "ko" ? "ko" : "en";
}

export const messages: Record<Language, Messages> = { ko, en };

export const MessagesContext = createContext<Messages>(en);
export const useMessages = () => useContext(MessagesContext);
