import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import type { ChangeError, ToolReport } from "./api";
import { list, page, report, row, select, showSwitchable, skill, states } from "./test-app";

const inTool = (tool: string, folder: string, changes = {}) =>
  skill(folder, { id: `${tool}/${folder}`, ...changes });

/** "tidy" is in all tools, "paint" only in Antigravity. */
const tools = (): ToolReport[] => [
  report({ skills: [inTool("claude", "tidy")] }),
  report({ tool: "codex", settingsFiles: { skills: "~/config.toml", plugins: "" }, skills: [inTool("codex", "tidy")] }),
  report({ tool: "antigravity", skills: [inTool("ag", "tidy"), inTool("ag", "paint")] }),
];

const show = (reports = tools(), refuse: ChangeError | null = null) =>
  showSwitchable(reports, { view: "all", refuse });

const names = async () =>
  (await list()).getAllByRole("listitem").map((line) => line.querySelector("span[id]")!.textContent);

test("is the first tab, with a line for each skill and a switch for each tool", async () => {
  show();
  expect(await names()).toEqual(["paint", "tidy"]);
  expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
    "전체2개 중 2개",
    "Claude Code1개 중 1개",
    "Codex1개 중 1개",
    "Antigravity2개 중 2개",
    "프리셋아직 없음",
    "설정",
  ]);
  expect(await states("paint")).toEqual(["Antigravity: 켜짐"]);
  expect(page().getByRole("switch", { name: "paint Antigravity" })).toBeChecked();
  expect(page().getByText("Claude Code, Codex에는 없어요.")).toBeVisible();

  await select("tidy");
  const switches = page().getAllByRole("switch");
  expect(switches).toHaveLength(3);
  expect(page().queryByText(/에는 없어요/)).toBeNull();
  expect(screen.getByText("2개 중 2개가 한 도구 이상에서 켜짐")).toBeVisible();
});

test("a switch changes one tool and leaves the others", async () => {
  const sent = show();
  await select("tidy");
  await userEvent.click(page().getByRole("switch", { name: "tidy Codex" }));
  expect(sent).toEqual([{ id: "codex/tidy", on: false }]);
  expect(await screen.findByRole("switch", { name: "tidy Codex" })).not.toBeChecked();
  expect(page().getByRole("switch", { name: "tidy Claude Code" })).toBeChecked();
  expect(page().getByRole("switch", { name: "tidy Antigravity" })).toBeChecked();
  expect(await states("tidy")).toEqual(["Claude Code: 켜짐", "Codex: 꺼짐", "Antigravity: 켜짐"]);
  // Still on somewhere.
  expect(screen.getByText("2개 중 2개가 한 도구 이상에서 켜짐")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("Codex를 재시작해야 적용돼요.");
  expect(page().getByText("Codex를 재시작해야 적용돼요.")).toBeVisible();
});

const STATES = {
  on: "켜짐",
  partial: "부분 켜짐",
  off: "꺼짐",
  "not-loaded": "불러오지 않음",
  unknown: "알 수 없음",
};

test("every state of a tool has a drawing of its own, and words for the mouse and a screen reader", async () => {
  const skills = Object.keys(STATES).map((state) => inTool("claude", state, { state }));
  show([report({ skills })]);
  const drawings = [];
  for (const [state, words] of Object.entries(STATES)) {
    const icon = within(await row(state)).getByRole("img", { name: `Claude Code: ${words}` });
    expect(icon).toHaveAttribute("title", `Claude Code: ${words}`);
    // Color alone is not enough to tell them apart. The ID of a mask differs anyway.
    drawings.push(icon.innerHTML.replace(/class="[^"]*"|_r_\w+_/g, ""));
  }
  expect(new Set(drawings).size).toBe(drawings.length);
});

test("every tool has a column of its own, which stays empty without the skill", async () => {
  show();
  const columns = async (name: string) => {
    const [icon] = within(await row(name)).getAllByRole("img");
    return [...icon.parentElement!.children].map((column) => column.getAttribute("aria-label"));
  };
  expect(await columns("paint")).toEqual([null, null, "Antigravity: 켜짐"]);
  expect(await columns("tidy")).toEqual(["Claude Code: 켜짐", "Codex: 켜짐", "Antigravity: 켜짐"]);
});

test("every tool has an icon of its own, and so has every tab", async () => {
  show();
  const different = (icons: Element[]) => new Set(icons.map((icon) => icon.innerHTML)).size;
  // All three are on, so only the drawings can differ.
  expect(different(within(await row("tidy")).getAllByRole("img"))).toBe(3);
  const inTabs = screen.getAllByRole("tab").map((tab) => tab.querySelector("svg, picture")!);
  expect(different(inTabs)).toBe(6);
  // The tools have their logos there, and those come from files.
  const files = inTabs.map((icon) => icon.querySelector("img")?.getAttribute("src") ?? "");
  expect(files.map((file) => file.match(/(\w+)[\w-]*\.svg/)?.[1])).toEqual([
    undefined,
    "claude",
    "openai",
    "antigravity",
    undefined,
    undefined,
  ]);
  // The black one of OpenAI could not be seen on a dark window.
  const dark = inTabs[2].querySelector('source[media="(prefers-color-scheme: dark)"]');
  expect(dark?.getAttribute("srcset")).toContain("openai-white");
});

test("the tab of a tool shows its drawing from the list before the count", async () => {
  show();
  const inList = within(await row("tidy")).getAllByRole("img");
  ["Claude Code", "Codex", "Antigravity"].forEach((name, index) => {
    const tab = screen.getByRole("tab", { name });
    const drawing = tab.querySelector("svg")!;
    expect(inList[index].innerHTML).toContain(drawing.innerHTML);
    const count = within(tab).getByText(/^\d+개 중 \d+개$/);
    expect(drawing.compareDocumentPosition(count)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // A screen reader only says the name and the count.
    expect(drawing).toHaveAttribute("aria-hidden", "true");
    expect(tab).toHaveAccessibleDescription(count.textContent!);
  });
});

test("the icon of a tool changes at once, before Rust has answered", async () => {
  let answer = () => {};
  const until = new Promise<void>((resolve) => (answer = resolve));
  showSwitchable(tools(), { view: "all", until });
  await select("tidy");
  await userEvent.click(page().getByRole("switch", { name: "tidy Codex" }));
  expect(await states("tidy")).toEqual(["Claude Code: 켜짐", "Codex: 꺼짐", "Antigravity: 켜짐"]);
  answer();
});

test("a tool that has a skill twice says in how many places it is on", async () => {
  const twice = (states: string[]) =>
    states.map((state, index) => inTool(`claude/${index}`, "tidy", { state }));
  show([report({ skills: twice(["on", "off"]) })]);
  expect(await states("tidy")).toEqual(["Claude Code: 2개 중 1개 켜짐"]);
  cleanup();
  show([report({ skills: twice(["off", "off"]) })]);
  expect(await states("tidy")).toEqual(["Claude Code: 꺼짐"]);
});

test("failures say which tool they are about", async () => {
  show(tools(), { kind: "changed-meanwhile" });
  await select("tidy");
  await userEvent.click(page().getByRole("switch", { name: "tidy Codex" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Codex: tidy 스킬을 바꾸지 못해서");
  expect(alert).toHaveTextContent("~/config.toml");
  expect(alert.closest(".absolute")).toHaveClass("bottom-0");
  await userEvent.click(within(alert).getByRole("button", { name: "닫기" }));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("the same folder name with other content is marked, with the text of each tool", async () => {
  const [claude, codex, antigravity] = tools();
  const other = { versions: ["two"], description: "Checks a database" };
  codex.skills = [inTool("codex", "tidy", other)];
  show([claude, codex, antigravity]);
  expect(within(await row("tidy")).getByText("내용 다름")).toBeVisible();
  expect(within(await row("paint")).queryByText("내용 다름")).toBeNull();

  await select("tidy");
  expect(page().getByText(/SKILL.md 내용이 서로 달라요/)).toBeVisible();
  const part = (tool: string) => within(page().getByRole("region", { name: tool }));
  expect(part("Claude Code").getByText("About tidy")).toBeVisible();
  expect(part("Antigravity").getByText("About tidy")).toBeVisible();
  expect(part("Codex").getByText("Checks a database")).toBeVisible();

  // Once is enough when they are the same.
  await select("paint");
  expect(page().getAllByText("About paint")).toHaveLength(1);
});

test("skills that switch together are explained", async () => {
  const locations = ["~/one/paint", "~/two/paint"];
  show([
    report({}),
    report({ tool: "antigravity", skills: [inTool("ag", "paint", { locations })] }),
  ]);
  await select("paint");
  const part = within(page().getByRole("region", { name: "Antigravity" }));
  expect(part.getByText("같은 이름이 2곳에 있어요. 함께 켜지고 꺼져요.")).toBeVisible();
  expect(part.getByText("~/two/paint")).toBeVisible();
});

test("one tool can have the same folder name twice", async () => {
  const plugin = { source: "plugin", plugin: "tools", readOnly: "plugin" };
  show([
    report({ skills: [inTool("claude", "tidy"), inTool("claude/tools", "tidy", plugin)] }),
    report({
      tool: "codex",
      skills: [
        inTool("codex/a", "tidy", { locations: ["~/a/tidy"] }),
        inTool("codex/b", "tidy", { locations: ["~/b/tidy"] }),
      ],
    }),
  ]);
  await select("tidy");
  expect(page().getByRole("switch", { name: "tidy Claude Code 개인" })).toBeChecked();
  expect(page().getByText("플러그인 · tools")).toBeVisible();
  expect(page().getByText("읽기 전용")).toBeVisible();
  expect(page().getByRole("switch", { name: "tidy Codex ~/a/tidy" })).toBeChecked();
  expect(page().getByRole("switch", { name: "tidy Codex ~/b/tidy" })).toBeChecked();
});

test("every broken settings file is named", async () => {
  const broken = (file: string) => ({
    configErrors: [{ file, position: null, message: "broken" }],
  });
  show([report(broken("~/settings.json")), report({ tool: "codex", ...broken("~/config.toml") })]);
  const alerts = await screen.findAllByRole("alert");
  expect(alerts).toHaveLength(2);
  expect(alerts[0]).toHaveTextContent("~/settings.json");
  expect(alerts[1]).toHaveTextContent("~/config.toml");
});

test("different skills with the same name show their folder names", async () => {
  const copy = inTool("claude", "review-copy", { name: "review" });
  show([report({ skills: [inTool("claude", "review"), copy] })]);
  expect(await names()).toEqual(["review", "review"]);
  expect((await list()).getByText("review-copy")).toBeVisible();
});

test("a missing tool keeps its tab, a broken one says so", async () => {
  const configErrors = [{ file: "~/config.toml", position: null, message: "broken" }];
  const unknown = { state: "unknown", readOnly: "broken-settings" };
  show([
    report({ installed: false }),
    report({ tool: "codex", skills: [inTool("codex", "tidy", unknown)], configErrors }),
  ]);
  const claude = await screen.findByRole("tab", { name: "Claude Code" });
  expect(claude).toHaveAccessibleDescription("설치되지 않음");
  expect(screen.getByRole("alert")).toHaveTextContent("~/config.toml 파일을 읽을 수 없어서");
  expect(await states("tidy")).toEqual(["Codex: 알 수 없음"]);
  expect(screen.queryByRole("switch")).toBeNull();
  // Neither the list nor the tabs guess how many are on.
  expect(screen.getAllByText("스킬 1개")).toHaveLength(3);
});

test("the search narrows the list, says how many are left, and stays for other tabs", async () => {
  show();
  const search = await screen.findByRole("searchbox", { name: "이름·설명 검색" });
  await userEvent.type(search, "about pai");
  expect(screen.getByText("검색 결과 1개")).toBeVisible();
  expect(await names()).toEqual(["paint"]);
  // The counts of the tabs still describe everything.
  expect(screen.getByRole("tab", { name: "전체" })).toHaveAccessibleDescription("2개 중 2개");

  await userEvent.click(screen.getByRole("tab", { name: "Codex" }));
  const again = screen.getByRole("searchbox");
  expect(again).toHaveValue("about pai");
  expect(screen.getByText("조건에 맞는 스킬이 없어요.")).toBeVisible();
  await userEvent.clear(again);
  expect(await names()).toEqual(["tidy"]);
  expect(screen.queryByText(/검색 결과/)).toBeNull();
});

test("a skill stays selected when the tab changes or a search hides it for a while", async () => {
  show();
  const title = () => page().getByRole("heading", { level: 2 }).textContent;
  await select("tidy");
  await userEvent.type(screen.getByRole("searchbox"), "paint");
  expect(title()).toBe("paint");
  await userEvent.clear(screen.getByRole("searchbox"));
  expect(title()).toBe("tidy");
  await userEvent.click(screen.getByRole("tab", { name: "Antigravity" }));
  expect(await names()).toEqual(["tidy", "paint"]);
  expect(title()).toBe("tidy");
  await userEvent.click(screen.getByRole("tab", { name: "전체" }));
  expect(title()).toBe("tidy");
});

test("the filter keeps lines that can be changed in at least one tool", async () => {
  const locked = { readOnly: "system" };
  show([
    report({ skills: [inTool("claude", "tidy")] }),
    report({
      tool: "codex",
      skills: [inTool("codex", "tidy", locked), inTool("codex", "maker", locked)],
    }),
  ]);
  await userEvent.click(await screen.findByRole("checkbox", { name: "변경 가능한 것만 (1)" }));
  expect(await names()).toEqual(["tidy"]);
});
