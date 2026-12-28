import type { Skill, ToolId, ToolReport } from "./api";

/** What a tab on the left shows. */
export type View = "all" | ToolId | "settings";

export const TOOL_NAMES: Record<ToolId, string> = {
  "claude-code": "Claude Code",
  antigravity: "Antigravity",
  codex: "Codex",
};

export const canChange = (skill: Skill) => skill.readOnly === null;

/** Partly on counts as on. */
export const isOn = ({ state }: Skill) => state === "on" || state === "partial";

/** The skills of all tools that have the same folder name. */
export interface SkillGroup {
  key: string;
  title: string;
  skills: Skill[];
  /** A tool can have the same folder name more than once, such as in a plugin. */
  byTool: Partial<Record<ToolId, Skill[]>>;
  /** Not all of them have the same SKILL.md. */
  differs: boolean;
}

export function groupSkills(tools: ToolReport[]): SkillGroup[] {
  const groups = new Map<string, SkillGroup>();
  for (const { tool, skills } of tools) {
    for (const skill of skills) {
      const key = skill.folder.normalize();
      const group = groups.get(key) ?? { key, title: "", skills: [], byTool: {}, differs: false };
      groups.set(key, group);
      group.skills.push(skill);
      (group.byTool[tool] ??= []).push(skill);
    }
  }
  const all = [...groups.values()];
  for (const group of all) {
    const names = new Set(group.skills.map(({ name }) => name));
    group.title = names.size === 1 ? [...names][0] : group.key;
    group.differs = new Set(group.skills.flatMap(({ versions }) => versions)).size > 1;
  }
  const order = ({ title }: SkillGroup) => title.toLowerCase();
  return all.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}

export interface Filter {
  search: string;
  onlyChangeable: boolean;
}

/** Keeps the entries with at least one skill that fits the filter. */
export function filtered<T>(entries: T[], skillsOf: (entry: T) => Skill[], filter: Filter): T[] {
  // Some systems store "é" or "한" in several parts, so bring both to one form.
  const plain = (text: string) => text.normalize().toLowerCase();
  const words = plain(filter.search).split(/\s+/).filter(Boolean);
  const fits = (skill: Skill) => {
    const text = plain([skill.name, skill.folder, skill.description].join("\n"));
    return words.every((word) => text.includes(word));
  };
  return entries.filter((entry) => {
    const skills = skillsOf(entry);
    return skills.some(fits) && (!filter.onlyChangeable || skills.some(canChange));
  });
}

/** A skill that is on in any tool counts as on. */
export function countSkills<T>(entries: T[], skillsOf: (entry: T) => Skill[], tools: ToolReport[]) {
  return {
    /** Null when the settings of a tool could not be read. */
    on: tools.some(({ configError }) => configError)
      ? null
      : entries.filter((entry) => skillsOf(entry).some(isOn)).length,
    total: entries.length,
    changeable: entries.filter((entry) => skillsOf(entry).some(canChange)).length,
  };
}
