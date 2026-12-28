import type { Skill, ToolId, ToolReport } from "./api";

export const TOOL_NAMES: Record<ToolId, string> = {
  "claude-code": "Claude Code",
  antigravity: "Antigravity",
  codex: "Codex",
};

export const canChange = (skill: Skill) => skill.readOnly === null;

/** Partly on counts as on. `on` is null when the settings could not be read. */
export function countSkills({ skills, configError }: ToolReport) {
  const on = skills.filter(({ state }) => state === "on" || state === "partial").length;
  return {
    on: configError ? null : on,
    total: skills.length,
    changeable: skills.filter(canChange).length,
  };
}
