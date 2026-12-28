import type { Skill, ToolId } from "./api";

export const TOOL_NAMES: Record<ToolId, string> = {
  "claude-code": "Claude Code",
  antigravity: "Antigravity",
  codex: "Codex",
};

/** Partly on counts as on. `on` is null when the settings could not be read. */
export function countSkills(skills: Skill[]) {
  const known = skills.every(({ state }) => state !== "unknown");
  const on = skills.filter(({ state }) => state === "on" || state === "partial").length;
  return { on: known ? on : null, total: skills.length };
}
