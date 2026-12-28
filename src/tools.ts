import type { Skill, ToolId, ToolReport } from "./api";

export const TOOL_NAMES: Record<ToolId, string> = {
  "claude-code": "Claude Code",
  antigravity: "Antigravity",
  codex: "Codex",
};

export const canChange = (skill: Skill) => skill.readOnly === null;

/** Partly on counts as on. */
export const isOn = ({ state }: Skill) => state === "on" || state === "partial";

/** `on` is null when the settings could not be read. */
export function countSkills({ skills, configError }: ToolReport) {
  return {
    on: configError ? null : skills.filter(isOn).length,
    total: skills.length,
    changeable: skills.filter(canChange).length,
  };
}
