import type { Plugin, Skill, SkillState, ToolId, ToolReport } from "./api";

/** What a tab on the left shows. */
export type View = "all" | ToolId | "presets" | "settings";

export const TOOL_NAMES: Record<ToolId, string> = {
  "claude-code": "Claude Code",
  codex: "Codex",
  antigravity: "Antigravity",
};

export const toolNames = (tools: ToolId[]) => tools.map((tool) => TOOL_NAMES[tool]).join(", ");

/** What a switch is about. */
export type Switchable = Skill | Plugin;

export const isPlugin = (item: Switchable): item is Plugin => "parts" in item;

export const canChange = (item: Switchable) => item.readOnly === null;

/** Partly on counts as on. */
export const isOn = ({ state }: { state: SkillState }) => state === "on" || state === "partial";

/** Skills and plugins being switched right now, by ID, and to what. */
export type Pending = Record<string, boolean>;

/** The state to show: what the user asked for, and once that is saved the real one. */
export function shownState(item: Switchable, pending: Pending): SkillState {
  const wish = pending[item.id];
  if (wish === undefined || (wish && isOn(item))) return item.state;
  return wish ? "on" : "off";
}

/** Something in a list that has a page. */
export interface Line {
  key: string;
  /** The same in every tab, so that it stays selected when the tab changes. */
  folder: string;
  title: string;
}

/** The heading of a plugin. */
export interface PluginLine extends Line {
  plugin: Plugin;
  report: ToolReport;
  /** All of them, also those that are listed somewhere else. */
  skills: Skill[];
}

/** The line of a skill. */
export interface Entry extends Line {
  skills: Skill[];
  /** A tool can have the same folder name more than once, such as in a plugin. */
  byTool: Partial<Record<ToolId, Skill[]>>;
  /** Not all of them have the same SKILL.md. */
  differs: boolean;
}

export const hasPlugin = (line: Line): line is PluginLine => "plugin" in line;

/** Kept at the top. Tools that have the same folder name share the pin. */
export const isPinned = (line: Entry | PluginLine) =>
  hasPlugin(line) ? line.plugin.pinned : line.skills.some(({ pinned }) => pinned);

export const pluginLines = (tools: ToolReport[]): PluginLine[] =>
  tools.flatMap((report) =>
    report.plugins.map((plugin) => ({
      key: plugin.id,
      folder: plugin.id,
      title: plugin.name,
      plugin,
      report,
      skills: report.skills.filter((skill) => skill.plugin === plugin.name),
    })),
  );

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

export const NO_FILTER: Filter = { search: "", onlyChangeable: false };

/** Is every word of the search in one of these texts? */
function matcher({ search }: Filter) {
  // Some systems store "é" or "한" in several parts, so bring both to one form.
  const plain = (text: string) => text.normalize().toLowerCase();
  const words = plain(search).split(/\s+/).filter(Boolean);
  return (...texts: (string | null)[]) => {
    const text = plain(texts.join("\n"));
    return words.every((word) => text.includes(word));
  };
}

/** Keeps the entries with at least one skill that fits the filter. */
export function filtered(entries: Entry[], filter: Filter): Entry[] {
  const matches = matcher(filter);
  const fits = (skill: Skill) => matches(skill.name, skill.folder, skill.description, skill.plugin);
  return entries.filter(
    ({ skills }) => skills.some(fits) && (!filter.onlyChangeable || skills.some(canChange)),
  );
}

/** What is pinned, and then where skills come from, in the order of the list. */
const KINDS = ["pinned", "own", "anthropic", "account", "plugin", "system"] as const;
type Kind = (typeof KINDS)[number];

export interface Category {
  key: string;
  kind: Kind;
  /** The name, only for the kind "plugin". */
  plugin: string;
  /** What the heading of a plugin switches. */
  line: PluginLine | null;
  entries: Entry[];
}

const kindOf = ({ source }: Skill): Kind =>
  source === "personal" || source === "shared" ? "own" : source;

/**
 * What fits the filter, sorted by where it comes from, with the pinned skills and
 * then the pinned plugins first. This never depends on what is on, so switching a
 * skill does not move it. An entry from several places is listed once, in the first
 * category that fits. A plugin has a heading even if none of its skills are there.
 */
export function categorized(
  entries: Entry[],
  plugins: PluginLine[] = [],
  filter = NO_FILTER,
): Category[] {
  const matches = matcher(filter);
  const categories: Category[] = plugins.map((line) => ({
    // Another key when pinned, so that one that was open does not push down the rest there.
    key: `${line.plugin.pinned ? "pinned " : ""}${line.key}`,
    kind: "plugin",
    plugin: line.title,
    line,
    entries: [],
  }));
  for (const entry of filtered(entries, filter)) {
    const first = entry.skills.reduce((a, b) =>
      KINDS.indexOf(kindOf(b)) < KINDS.indexOf(kindOf(a)) ? b : a,
    );
    const kind = isPinned(entry) ? "pinned" : kindOf(first);
    const plugin = kind === "plugin" ? (first.plugin ?? "") : "";
    // Two tools can have a plugin with the same name.
    const isHere = ({ line }: Category) => !line || line.skills.includes(first);
    let category = categories.find(
      (one) => one.kind === kind && one.plugin === plugin && isHere(one),
    );
    if (!category) {
      category = { key: `${kind}/${plugin}`, kind, plugin, line: null, entries: [] };
      categories.push(category);
    }
    category.entries.push(entry);
  }
  const isWanted = ({ title, plugin }: PluginLine) =>
    matches(title, plugin.description) && (!filter.onlyChangeable || canChange(plugin));
  const place = ({ kind, line }: Category) =>
    line?.plugin.pinned ? KINDS.indexOf("pinned") + 0.5 : KINDS.indexOf(kind);
  return categories
    .filter(({ entries, line }) => entries.length > 0 || (line && isWanted(line)))
    .sort(
      (a, b) => place(a) - place(b) || a.plugin.toLowerCase().localeCompare(b.plugin.toLowerCase()),
    );
}

/** A skill that is on in any tool counts as on. */
export function countSkills(entries: Entry[], tools: ToolReport[]) {
  return {
    /** Null when it is unknown, because a settings file could not be read. */
    on: tools.some(
      ({ configErrors, skills }) =>
        configErrors.length > 0 && skills.some(({ state }) => state === "unknown"),
    )
      ? null
      : entries.filter(({ skills }) => skills.some(isOn)).length,
    total: entries.length,
    /** Plugins too, because the filter with this number also shows those. */
    changeable:
      entries.filter(({ skills }) => skills.some(canChange)).length +
      tools.flatMap(({ plugins }) => plugins).filter(canChange).length,
  };
}
