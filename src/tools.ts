import type { Skill, SkillState, ToolId, ToolReport } from "./api";

/** What a tab on the left shows. */
export type View = "all" | ToolId | "settings";

export const TOOL_NAMES: Record<ToolId, string> = {
  "claude-code": "Claude Code",
  antigravity: "Antigravity",
  codex: "Codex",
};

export const canChange = (skill: Skill) => skill.readOnly === null;

/** Partly on counts as on. */
export const isOn = ({ state }: { state: SkillState }) => state === "on" || state === "partial";

/** Skills being switched right now, by ID, and to what. */
export type Pending = Record<string, boolean>;

/** The state to show: what the user asked for, and once that is saved the real one. */
export function shownState(skill: Skill, pending: Pending): SkillState {
  const wish = pending[skill.id];
  if (wish === undefined || (wish && isOn(skill))) return skill.state;
  return wish ? "on" : "off";
}

/** One line of a list. */
export interface Entry {
  key: string;
  /** The same in every tab, so that a skill stays selected when the tab changes. */
  folder: string;
  title: string;
  skills: Skill[];
  /** A tool can have the same folder name more than once, such as in a plugin. */
  byTool: Partial<Record<ToolId, Skill[]>>;
  /** Not all of them have the same SKILL.md. */
  differs: boolean;
}

/** One line for each skill of one tool. */
export const toolEntries = ({ tool, skills }: ToolReport): Entry[] =>
  skills.map((skill) => ({
    key: skill.id,
    folder: skill.folder.normalize(),
    title: skill.name,
    skills: [skill],
    byTool: { [tool]: [skill] },
    differs: false,
  }));

/** One line for each folder name, with the skills of all tools that have it. */
export function groupSkills(tools: ToolReport[]): Entry[] {
  const groups = new Map<string, Entry>();
  for (const { tool, skills } of tools) {
    for (const skill of skills) {
      const key = skill.folder.normalize();
      const group = groups.get(key) ?? {
        key,
        folder: key,
        title: "",
        skills: [],
        byTool: {},
        differs: false,
      };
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
  const order = ({ title }: Entry) => title.toLowerCase();
  return all.sort((a, b) => (order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0));
}

export interface Filter {
  search: string;
  onlyChangeable: boolean;
}

/** Keeps the entries with at least one skill that fits the filter. */
export function filtered(entries: Entry[], filter: Filter): Entry[] {
  // Some systems store "é" or "한" in several parts, so bring both to one form.
  const plain = (text: string) => text.normalize().toLowerCase();
  const words = plain(filter.search).split(/\s+/).filter(Boolean);
  const fits = (skill: Skill) => {
    const text = plain([skill.name, skill.folder, skill.description].join("\n"));
    return words.every((word) => text.includes(word));
  };
  return entries.filter(
    ({ skills }) => skills.some(fits) && (!filter.onlyChangeable || skills.some(canChange)),
  );
}

/** Where skills come from, in the order of the list. */
const KINDS = ["own", "anthropic", "account", "plugin", "system"] as const;
export type Kind = (typeof KINDS)[number];

export interface Category {
  key: string;
  kind: Kind;
  /** Only for the kind "plugin". */
  plugin: string;
  entries: Entry[];
}

const kindOf = ({ source }: Skill): Kind =>
  source === "personal" || source === "shared" ? "own" : source;

/**
 * Sorts entries by where they come from. This never depends on what is on, so
 * switching a skill does not move it. An entry from several places is listed
 * once, in the first category that fits.
 */
export function categorized(entries: Entry[]): Category[] {
  const categories = new Map<string, Category>();
  for (const entry of entries) {
    const first = entry.skills.reduce((a, b) =>
      KINDS.indexOf(kindOf(b)) < KINDS.indexOf(kindOf(a)) ? b : a,
    );
    const kind = kindOf(first);
    const plugin = kind === "plugin" ? (first.plugin ?? "") : "";
    const key = `${kind}/${plugin}`;
    const category = categories.get(key) ?? { key, kind, plugin, entries: [] };
    categories.set(key, category);
    category.entries.push(entry);
  }
  return [...categories.values()].sort(
    (a, b) =>
      KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) ||
      a.plugin.toLowerCase().localeCompare(b.plugin.toLowerCase()),
  );
}

/** A skill that is on in any tool counts as on. */
export function countSkills(entries: Entry[], tools: ToolReport[]) {
  return {
    /** Null when the settings of a tool could not be read. */
    on: tools.some(({ configError }) => configError)
      ? null
      : entries.filter(({ skills }) => skills.some(isOn)).length,
    total: entries.length,
    changeable: entries.filter(({ skills }) => skills.some(canChange)).length,
  };
}
