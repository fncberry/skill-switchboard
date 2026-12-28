import { expect, test } from "vitest";
import { report, skill } from "./test-app";
import { countSkills, filtered, groupSkills } from "./tools";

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
  expect(filtered(groups, ({ skills }) => skills, { ...none, search })).toHaveLength(1);
});

test("the search looks for every word in the name, folder and description", () => {
  const skills = [
    skill("release-draft", { name: "Release", description: "Drafts notes from merged work" }),
    skill("quiet", { description: null }),
  ];
  const find = (search: string) =>
    filtered(skills, (skill) => [skill], { ...none, search }).map(({ folder }) => folder);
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
  const count = countSkills(groups, ({ skills }) => skills, tools);
  expect(count).toEqual({ on: 2, total: 3, changeable: 2 });
  const changeable = { ...none, onlyChangeable: true };
  expect(filtered(groups, ({ skills }) => skills, changeable)).toHaveLength(2);

  const configError = { file: "~/x", position: null, message: "broken" };
  const broken = [tools[0], { ...tools[1], configError }];
  expect(countSkills(groups, ({ skills }) => skills, broken).on).toBeNull();
});
