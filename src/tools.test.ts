import { expect, test } from "vitest";
import type { SkillState, Source } from "./api";
import { plugin, report, skill, skillOf } from "./test-app";
import {
  categorized,
  countSkills,
  filtered,
  groupSkills,
  pluginLines,
  shownState,
  toolEntries,
} from "./tools";

const none = { search: "", onlyChangeable: false };

test("skills with the same folder name become one row, in alphabetical order", () => {
  const groups = groupSkills([
    report({ skills: [skill("tidy"), skill("Zebra", { name: "apple" })] }),
    report({ tool: "codex", skills: [skill("tidy"), skill("only-codex")] }),
  ]);
  expect(groups.map(({ title }) => title)).toEqual(["apple", "only-codex", "tidy"]);
  expect(Object.keys(groups[2].byTool)).toEqual(["claude-code", "codex"]);
  expect(Object.keys(groups[1].byTool)).toEqual(["codex"]);
});

test("a row is named after its folder when the tools call it differently", () => {
  const [group] = groupSkills([
    report({ skills: [skill("tidy", { name: "Tidy up" })] }),
    report({ tool: "codex", skills: [skill("tidy", { name: "Clean" })] }),
  ]);
  expect(group.title).toBe("tidy");
});

test("different SKILL.md files are noticed between tools and within one", () => {
  const differs = (...versions: string[][]) =>
    groupSkills(versions.map((versions) => report({ skills: [skill("a", { versions })] })))[0]
      .differs;
  expect(differs(["one"], ["one"])).toBe(false);
  expect(differs(["one"], ["two"])).toBe(true);
  expect(differs(["one", "two"])).toBe(true);
  // A file that cannot be read is no proof of a difference.
  expect(differs(["one"], [])).toBe(false);
});

test("the same Korean name in one or several parts is the same folder", () => {
  const name = "회의 정리";
  const tools = [
    report({ skills: [skill(name.normalize("NFC"))] }),
    report({ tool: "codex", skills: [skill(name.normalize("NFD"))] }),
  ];
  const groups = groupSkills(tools);
  expect(groups).toHaveLength(1);
  const search = "회의".normalize("NFD");
  expect(filtered(groups, { ...none, search })).toHaveLength(1);
});

test("the search looks for every word in the name, folder and description", () => {
  const entries = toolEntries(
    report({
      skills: [
        skill("release-draft", { name: "Release", description: "Drafts notes from merged work" }),
        skill("quiet", { description: null }),
      ],
    }),
  );
  const find = (search: string) =>
    filtered(entries, { ...none, search }).map(({ folder }) => folder);
  expect(find("RELEASE")).toEqual(["release-draft"]);
  expect(find("  work   notes ")).toEqual(["release-draft"]);
  expect(find("release-dr")).toEqual(["release-draft"]);
  expect(find("notes banana")).toEqual([]);
  expect(find(" ")).toHaveLength(2);
  // Text, not a pattern.
  expect(find(".*")).toEqual([]);
});

test("a row counts as on or changeable if that is so in any tool", () => {
  const tools = [
    report({ skills: [skill("a", { state: "off" }), skill("b", { state: "off" })] }),
    report({ tool: "codex", skills: [skill("a"), skill("c", { readOnly: "system" })] }),
  ];
  const groups = groupSkills(tools);
  const count = countSkills(groups, tools);
  expect(count).toEqual({ on: 2, total: 3, changeable: 2 });
  const changeable = { ...none, onlyChangeable: true };
  expect(filtered(groups, changeable)).toHaveLength(2);

  const configErrors = [{ file: "~/x", position: null, message: "broken" }];
  const unknown = [skill("a", { state: "unknown" })];
  const broken = { ...tools[1], configErrors };
  expect(countSkills(groups, [tools[0], { ...broken, skills: unknown }]).on).toBeNull();
  // The broken file can be about plugins only.
  expect(countSkills(groups, [tools[0], broken]).on).toBe(2);

  // The filter with this number shows plugins as well.
  const plugins = [plugin("a"), plugin("b", { readOnly: "account" })];
  expect(countSkills(groups, [{ ...tools[0], plugins }])).toMatchObject({
    total: 3,
    changeable: 3,
  });
});

test("skills are sorted by where they come from, and stay there when switched", () => {
  const from = (folder: string, source: Source, plugin: string | null = null) =>
    skill(folder, { source, plugin });
  const skills = [
    from("a", "system"),
    from("b", "plugin", "writing"),
    from("c", "plugin", "Tools"),
    from("d", "account"),
    from("e", "anthropic"),
    from("f", "shared"),
    from("g", "personal"),
  ];
  const sorted = (state: SkillState) =>
    categorized(toolEntries(report({ skills: skills.map((skill) => ({ ...skill, state })) }))).map(
      ({ kind, plugin, entries }) => [kind, plugin, entries.map(({ title }) => title).join()],
    );
  expect(sorted("on")).toEqual([
    ["own", "", "f,g"],
    ["anthropic", "", "e"],
    ["account", "", "d"],
    ["plugin", "Tools", "c"],
    ["plugin", "writing", "b"],
    ["system", "", "a"],
  ]);
  expect(sorted("off")).toEqual(sorted("on"));
});

test("what is pinned comes first, and every plugin has a heading", () => {
  const pinned = { pinned: true };
  const sorted = (state: SkillState, filter = none) => {
    const claude = report({
      skills: [
        skill("a", { state }),
        skill("b", { ...pinned, state }),
        skillOf("kit", "c", { ...pinned, state }),
        skillOf("kit", "d", { state }),
        skillOf("Tools", "e", { state }),
      ],
      plugins: [
        plugin("bare", { state }),
        plugin("Tools", { state }),
        plugin("kit", { ...pinned, state }),
      ],
    });
    return categorized(toolEntries(claude), pluginLines([claude]), filter).map(
      ({ kind, plugin, entries }) =>
        `${kind} ${plugin}: ${entries.map(({ title }) => title).join()}`,
    );
  };
  expect(sorted("on")).toEqual([
    "pinned : b,c",
    "plugin kit: d",
    "own : a",
    "plugin bare: ",
    "plugin Tools: e",
  ]);
  expect(sorted("off")).toEqual(sorted("on"));
  // The name of a plugin finds all of its skills.
  expect(sorted("on", { ...none, search: "KIT" })).toEqual(["pinned : c", "plugin kit: d"]);
  expect(sorted("on", { ...none, search: "about d" })).toEqual(["plugin kit: d"]);
});

test("a skill from several places is listed once, with the ones the user added", () => {
  const groups = groupSkills([
    report({ skills: [skill("tidy", { source: "plugin", plugin: "tools" }), skill("tidy")] }),
    report({ tool: "codex", skills: [skill("tidy", { source: "system" })] }),
  ]);
  const categories = categorized(groups);
  expect(categories).toHaveLength(1);
  expect(categories[0]).toMatchObject({ kind: "own", plugin: "", entries: [{ title: "tidy" }] });
});

test("a switch shows what was asked for until it is saved", () => {
  const partial = skill("a", { state: "partial" });
  expect(shownState(partial, {})).toBe("partial");
  expect(shownState(partial, { [partial.id]: false })).toBe("off");
  expect(shownState({ ...partial, state: "off" }, { [partial.id]: true })).toBe("on");
  expect(shownState(partial, { other: false })).toBe("partial");
});
