import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import type { Plugin, Skill, ToolReport } from "./api";
import {
  list,
  page,
  plugin,
  report,
  row,
  select,
  showSwitchable,
  skill,
  skillOf,
  states,
  unfold,
} from "./test-app";

const PARTS = {
  commands: ["ship"],
  agents: ["checker"],
  hooks: ["PostToolUse", "Stop"],
  mcpServers: ["files"],
  lspServers: [],
  apps: [],
  rules: [],
  sidecars: [],
};

/** One skill of the user, and the plugin "tools" with two. */
const withTools = (changes: Partial<Plugin> = {}, others: Plugin[] = []): ToolReport[] => [
  report({
    skills: [skill("mine"), skillOf("tools", "review"), skillOf("tools", "plan")],
    plugins: [plugin("tools", { parts: PARTS, ...changes }), ...others],
  }),
];

const heading = (name = "tools") =>
  screen.findByRole("button", { name: `플러그인 · ${name}` }) as Promise<HTMLElement>;
const switchOfPlugin = (name = "tools") =>
  screen.findByRole("switch", { name: `플러그인 · ${name}` });
const fold = (name = "tools") =>
  screen.findByRole("button", { name: `플러그인 · ${name} 스킬 목록` });
const NOTICE = /이미 열린 Claude Code 세션에는 \/reload-plugins를/;

test("the heading of a plugin says what goes off with it, before it is switched", async () => {
  showSwitchable(withTools());
  const parts = "스킬 2 · 명령 1 · 에이전트 1 · 훅 2 · MCP 서버 1";
  expect(await screen.findByText(parts)).toBeVisible();
  expect(await switchOfPlugin()).toBeChecked();
  expect(await switchOfPlugin()).toHaveAccessibleDescription(parts);

  await userEvent.click(await heading());
  expect(page().getByRole("heading", { level: 2, name: "tools" })).toBeVisible();
  expect(page().getByText("About tools")).toBeVisible();
  for (const names of ["review, plan", "ship", "checker", "PostToolUse, Stop", "files"]) {
    expect(page().getByText(names)).toBeVisible();
  }
  expect(page().queryByText(/LSP/)).toBeNull();
  expect(page().getByText(/프로젝트 설정이나 조직이 관리하는 설정/)).toBeVisible();
  expect(page().getByText("~/plugins/tools")).toBeVisible();
});

test("a plugin takes its skills along, which still cannot be switched one by one", async () => {
  let answer = () => {};
  const until = new Promise<void>((resolve) => (answer = resolve));
  const sent = showSwitchable(withTools(), { until });
  expect(await screen.findByText("3개 중 3개 켜짐")).toBeVisible();
  await unfold("tools");
  const review = within(await row("review"));
  expect(review.queryByRole("switch")).toBeNull();
  expect(review.getByText("켜짐")).toBeVisible();

  await userEvent.dblClick(await switchOfPlugin());
  // At once, and before Rust has answered.
  expect(await switchOfPlugin()).not.toBeChecked();
  expect(review.getByText("꺼짐")).toBeVisible();
  expect(within(await row("mine")).getByRole("switch")).toBeChecked();
  answer();
  expect(await screen.findByText("3개 중 1개 켜짐")).toBeVisible();
  expect(sent).toEqual([{ id: "test/plugins/tools", on: false }]);

  await userEvent.click(within(await row("review")).getByRole("button", { name: /^review/ }));
  expect(page().getByText(/목록에서 tools 플러그인을 통째로 켜거나 끄세요/)).toBeVisible();
});

test("switching a plugin says what to do in open sessions, switching a skill does not", async () => {
  showSwitchable(withTools());
  await userEvent.click(within(await row("mine")).getByRole("switch"));
  await screen.findByText("3개 중 2개 켜짐");
  expect(page().queryByText(NOTICE)).toBeNull();

  await userEvent.click(await switchOfPlugin());
  expect(await page().findByText(NOTICE)).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent(NOTICE);
  await userEvent.click(screen.getByRole("tab", { name: "전체" }));
  await userEvent.click(page().getByRole("button", { name: "닫기" }));
  expect(page().queryByText(NOTICE)).toBeNull();
});

test("a plugin that others need says so, and why it stays on", async () => {
  const plugins = ["addon", "entry"];
  showSwitchable(withTools({ neededBy: plugins }), {
    refuse: { kind: "needed-by-plugins", plugins },
  });
  await userEvent.click(await heading());
  expect(page().getByText(/플러그인\(addon, entry\)이 이 플러그인을 쓰고 있어요/)).toBeVisible();

  await userEvent.click(page().getByRole("switch", { name: "tools Claude Code" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("tools 플러그인을 바꾸지 못해서 원래대로 되돌렸어요.");
  expect(alert).toHaveTextContent("(addon, entry)이 이 플러그인을 쓰고 있어요");
  await waitFor(async () => expect(await switchOfPlugin()).toBeChecked());
  await unfold("tools");
  expect(within(await row("review")).getByText("켜짐")).toBeVisible();
  expect(page().queryByText(NOTICE)).toBeNull();
});

test("a plugin that is off is not said to be in use", async () => {
  showSwitchable(withTools({ state: "off", neededBy: ["addon"] }));
  await userEvent.click(await heading());
  expect(page().getByRole("switch", { name: "tools Claude Code" })).not.toBeChecked();
  expect(page().queryByText(/이 플러그인을 쓰고 있어요/)).toBeNull();
});

test("a plugin that does not load without another one is not simply on", async () => {
  showSwitchable(withTools({ missing: ["base"] }));
  expect(await screen.findByText("필요한 플러그인이 꺼짐 ·")).toBeVisible();
  await userEvent.click(await heading());
  const reason = /필요한 플러그인\(base\)이 꺼져 있거나 없어요/;
  expect(page().getByText(reason)).toHaveClass("text-bad");
  // Its skills say so too, because a pinned one is not below the heading.
  await unfold("tools");
  await select("review");
  expect(page().getByText(reason)).toBeVisible();
  await userEvent.click(await heading());
  // Once it is off that is no longer a problem, but still good to know.
  await userEvent.click(await switchOfPlugin());
  await waitFor(() => expect(screen.queryByText("필요한 플러그인이 꺼짐 ·")).toBeNull());
  expect(page().getByText(/필요한 플러그인\(base\)/)).toHaveClass("text-soft");
});

test("a plugin that cannot be switched says why", async () => {
  showSwitchable(withTools({ readOnly: "account" }));
  await userEvent.click(await heading());
  expect(screen.queryByRole("switch", { name: /tools/ })).toBeNull();
  expect(page().getByText("읽기 전용")).toBeVisible();
  expect(page().getByText(/동기화된 플러그인이에요/)).toBeVisible();

  // The skills in it do not send anyone to a switch that is not there.
  await unfold("tools");
  await select("review");
  expect(page().getByText(/동기화된 플러그인이에요/)).toBeVisible();
  expect(page().queryByText(/통째로 켜거나 끄세요/)).toBeNull();
});

test("every hook counts, also several for the same event", async () => {
  const hooks = ["PostToolUse", "PostToolUse", "Stop"];
  showSwitchable(withTools({ parts: { ...PARTS, hooks } }));
  expect(await screen.findByText(/ · 훅 3 · /)).toBeVisible();
  await userEvent.click(await heading());
  expect(page().getByText("PostToolUse (2), Stop")).toBeVisible();
});

test("a plugin without skills is listed too, and has nothing to fold", async () => {
  const bare = plugin("bare", { parts: { ...PARTS, commands: [], agents: [], hooks: ["Stop"] } });
  showSwitchable(withTools({}, [bare, plugin("empty")]));
  expect(await screen.findByText("훅 1 · MCP 서버 1")).toBeVisible();
  expect(screen.getByText("스킬, 에이전트, 훅, MCP 서버가 없어요.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "플러그인 · bare 스킬 목록" })).toBeNull();
  await userEvent.click(await heading("bare"));
  expect(page().getByRole("switch", { name: "bare Claude Code" })).toBeChecked();
});

test("a plugin is folded at the start, in every tab, and is found by its name", async () => {
  showSwitchable(withTools({}, [plugin("bare")]));
  expect(await fold()).toHaveAttribute("aria-expanded", "false");
  expect((await list()).queryByText("review")).toBeNull();
  await userEvent.click(await fold());
  expect(await fold()).toHaveAttribute("aria-expanded", "true");
  expect(await row("review")).toBeVisible();
  // Unfolding is not selecting.
  expect(page().getByRole("heading", { level: 2, name: "mine" })).toBeVisible();
  await userEvent.click(await fold());

  await userEvent.click(screen.getByRole("tab", { name: "전체" }));
  const inAll = screen.getByRole("button", { name: "플러그인 · tools Claude Code 스킬 목록" });
  expect(inAll).toHaveAttribute("aria-expanded", "false");
  await userEvent.click(screen.getByRole("tab", { name: "Claude Code" }));

  await userEvent.type(screen.getByRole("searchbox"), "tools");
  expect(await row("review")).toBeVisible();
  expect((await list()).queryByText("mine")).toBeNull();
  expect(screen.queryByRole("switch", { name: "플러그인 · bare" })).toBeNull();
  expect(screen.getByText("검색 결과 2개")).toBeVisible();
  await userEvent.clear(screen.getByRole("searchbox"));
  await userEvent.type(screen.getByRole("searchbox"), "bare");
  expect(await switchOfPlugin("bare")).toBeVisible();
  expect(screen.getByText("검색 결과 1개")).toBeVisible();
});

test("a skill of a folded plugin that was picked in a search is still there after it", async () => {
  showSwitchable(withTools());
  const search = await screen.findByRole("searchbox");
  await userEvent.type(search, "review");
  // Only looked at, not picked.
  await userEvent.clear(search);
  expect(await fold()).toHaveAttribute("aria-expanded", "false");
  expect(page().getByRole("heading", { level: 2, name: "mine" })).toBeVisible();

  await userEvent.type(search, "review");
  await select("review");
  await userEvent.clear(search);
  expect(await fold()).toHaveAttribute("aria-expanded", "true");
  expect(await row("review")).toBeVisible();
  expect(page().getByRole("heading", { level: 2, name: "review" })).toBeVisible();
});

/** The page shows this skill, and the list has its line. */
const expectOpen = async (name: string) => {
  expect(page().getByRole("heading", { level: 2, name })).toBeVisible();
  const line = within(await row(name)).getByRole("button", { name: new RegExp(`^${name}`) });
  expect(line).toHaveAttribute("aria-current", "true");
};

/** Picks a skill in a search that is not over yet, so that its plugin is still folded. */
const pickInSearch = async (name: string) => {
  const search = await screen.findByRole("searchbox");
  await userEvent.type(search, name);
  await select(name);
  return search;
};

test("it is also still there if the search was changed before it ended", async () => {
  showSwitchable(withTools());
  const search = await pickInSearch("review");
  // At once, because an empty field would be the end of the search.
  fireEvent.change(search, { target: { value: "mine" } });
  await userEvent.clear(search);
  await expectOpen("review");
});

test("it is also still there if the search ends in another tab", async () => {
  showSwitchable(withTools(), { view: "all" });
  await pickInSearch("review");
  await userEvent.click(screen.getByRole("tab", { name: "Claude Code" }));
  await userEvent.clear(screen.getByRole("searchbox"));
  await expectOpen("review");
});

test("it is also still there when all skills are shown again, and can be folded then", async () => {
  showSwitchable(withTools());
  const search = await pickInSearch("review");
  const box = screen.getByRole("checkbox", { name: /^변경 가능한 것만/ });
  await userEvent.click(box);
  await userEvent.clear(search);
  expect(page().getByRole("heading", { level: 2, name: "mine" })).toBeVisible();
  await userEvent.click(box);
  await expectOpen("review");

  await userEvent.click(await fold());
  await userEvent.click(await switchOfPlugin());
  await waitFor(async () => expect(await switchOfPlugin()).not.toBeChecked());
  // Nor does it open by itself after a look at a tab without a list.
  await userEvent.click(screen.getByRole("tab", { name: "설정" }));
  await userEvent.click(screen.getByRole("tab", { name: "Claude Code" }));
  expect(await fold()).toHaveAttribute("aria-expanded", "false");
});

test("a skill that comes with a plugin in the next tool does not vanish there", async () => {
  const codex = report({
    tool: "codex",
    skills: [skill("first"), { ...skillOf("kit", "mine"), id: "codex/mine" }],
    plugins: [plugin("kit")],
  });
  showSwitchable([...withTools(), codex]);
  await select("mine");
  await userEvent.click(screen.getByRole("tab", { name: "Codex" }));
  await expectOpen("mine");
});

test("only what can be changed: the plugin, but not its skills", async () => {
  showSwitchable(withTools({}, [plugin("theirs", { readOnly: "account" })]));
  await userEvent.click(await screen.findByRole("checkbox", { name: "변경 가능한 것만 (2)" }));
  expect(await switchOfPlugin()).toBeVisible();
  expect((await list()).queryByText("review")).toBeNull();
  expect((await list()).queryByText("플러그인 · theirs")).toBeNull();
  expect(await row("mine")).toBeVisible();
});

test("the arrow keys reach a plugin, and Tab its switch", async () => {
  showSwitchable(withTools());
  await userEvent.click(within(await row("mine")).getByRole("button", { name: /^mine/ }));
  await userEvent.keyboard("{ArrowDown}");
  expect(await fold()).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}");
  expect(await heading()).toHaveFocus();
  expect(await heading()).toHaveAttribute("aria-current", "true");
  expect(page().getByRole("heading", { level: 2, name: "tools" })).toBeVisible();
  await userEvent.tab();
  expect(await switchOfPlugin()).toHaveFocus();
  await userEvent.keyboard(" ");
  await waitFor(async () => expect(await switchOfPlugin()).not.toBeChecked());
});

test("the tab for all tools has the same headings", async () => {
  const sent = showSwitchable(withTools(), { view: "all" });
  expect(await screen.findByText(/^스킬 2 · 명령 1/)).toBeVisible();
  const name = "플러그인 · tools Claude Code";
  await userEvent.click(screen.getByRole("switch", { name }));
  expect(sent).toEqual([{ id: "test/plugins/tools", on: false }]);
  await userEvent.click(screen.getByRole("button", { name: `${name} 스킬 목록` }));
  await waitFor(async () => expect(await states("review")).toEqual(["Claude Code: 꺼짐"]));
  await userEvent.click(screen.getByRole("button", { name }));
  // Selected in the tab of its tool as well.
  await userEvent.click(screen.getByRole("tab", { name: "Claude Code" }));
  expect(page().getByRole("heading", { level: 2, name: "tools" })).toBeVisible();
});

test("restoring settings can switch plugins as well", async () => {
  const [claude] = withTools();
  showSwitchable([{ ...claude, lastBackup: { time: "2026-06-15T12:00:00.000000Z", files: ["~/settings"] } }]);
  await userEvent.click(await screen.findByRole("button", { name: "최근 백업으로 되돌리기" }));
  await userEvent.click(screen.getByRole("button", { name: "되돌리기" }));
  expect(await page().findByText(NOTICE)).toBeVisible();
});

/** The same name in every tool, with a skill of its own. */
const everywhere = (): ToolReport[] =>
  (["claude-code", "codex", "antigravity"] as const).map((tool) => {
    const from = (item: { id: string }) => ({ id: `${tool}/${item.id}` });
    const own = skillOf("tools", `from-${tool}`);
    const tools = plugin("tools");
    return report({
      tool,
      skills: [{ ...own, ...from(own) }],
      plugins: [{ ...tools, ...from(tools) }],
    });
  });

test("no hidden text is next to a name that can be cut off", async () => {
  showSwitchable(everywhere(), { view: "all" });
  // It would not be cut off with the name, and make the list scroll sideways. The tool is
  // read out from the second line instead.
  const heading = await screen.findByRole("button", { name: "플러그인 · tools Codex" });
  expect(heading.textContent).toBe("플러그인 · tools");
  expect(document.querySelectorAll(".truncate .sr-only")).toHaveLength(0);
});

test("plugins with the same name in several tools are told apart", async () => {
  const sent = showSwitchable(everywhere(), { view: "all" });
  const tools = { "Claude Code": "claude-code", Codex: "codex", Antigravity: "antigravity" };
  for (const [tool, id] of Object.entries(tools)) {
    const name = `플러그인 · tools ${tool}`;
    // Each has its own skill below it.
    const heading = await screen.findByRole("button", { name });
    await userEvent.click(screen.getByRole("button", { name: `${name} 스킬 목록` }));
    expect(heading.closest("section")).toHaveTextContent(`from-${id}`);
    expect(screen.getByRole("switch", { name })).toBeChecked();
  }

  await userEvent.click(screen.getByRole("switch", { name: "플러그인 · tools Codex" }));
  expect(sent).toEqual([{ id: "codex/test/plugins/tools", on: false }]);
  expect(await states("from-codex")).toEqual(["Codex: 꺼짐"]);
  expect(await states("from-antigravity")).toEqual(["Antigravity: 켜짐"]);
});

test("every tool says when it follows, and what else can switch the plugin", async () => {
  showSwitchable(everywhere());
  const says = {
    Codex: ["Codex를 재시작해야 적용돼요", /신뢰한 프로젝트의 \.codex\/config\.toml/],
    Antigravity: ["새 대화부터 적용돼요", /프로젝트 플러그인도 함께 꺼져요/],
  } as const;
  for (const [tool, [notice, note]] of Object.entries(says)) {
    await userEvent.click(await screen.findByRole("tab", { name: tool }));
    await userEvent.click(await heading());
    expect(page().getByText(note)).toBeVisible();
    await userEvent.click(await switchOfPlugin());
    expect(await page().findByText(new RegExp(notice))).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent(notice);
  }
  // In the tab for all tools each notice is closed by itself.
  await userEvent.click(screen.getByRole("tab", { name: "전체" }));
  const [first] = page().getAllByRole("button", { name: "닫기" });
  await userEvent.click(first);
  expect(page().queryByText(/Codex를 재시작/)).toBeNull();
  expect(page().getByText(/새 대화부터/)).toBeVisible();
});

test("a plugin that needs something from the user first says where to do that", async () => {
  const [, , antigravity] = everywhere();
  const waiting = plugin("tools", { state: "off", readOnly: "needs-setup" });
  showSwitchable([{ ...antigravity, plugins: [waiting] }], { view: "antigravity" });
  await userEvent.click(await heading());
  expect(screen.queryByRole("switch")).toBeNull();
  expect(page().getByText(/그 단계를 건너뛰기 때문에 켜지 않아요/)).toBeVisible();
  expect(page().getByText(/Plugins > Installed나 CLI의 \/plugin/)).toBeVisible();
});

test("a plugin of the ChatGPT account is not mistaken for one of claude.ai", async () => {
  const [, codex] = everywhere();
  const theirs = plugin("tools", {
    state: "unknown",
    readOnly: "account",
    parts: { ...PARTS, apps: ["mail"], rules: ["style"], sidecars: ["worker"] },
  });
  showSwitchable([{ ...codex, plugins: [theirs] }], { view: "codex" });
  expect(await screen.findByText(/ · 앱 1 · 규칙 1 · 사이드카 1$/)).toBeVisible();
  await userEvent.click(await heading());
  expect(page().getByText("알 수 없음")).toBeVisible();
  expect(page().getByText(/ChatGPT 계정에 설치한 플러그인이에요/)).toBeVisible();
  // What another setting does to a switch is of no use without a switch.
  expect(page().queryByText(/신뢰한 프로젝트의/)).toBeNull();
  expect(page().queryByText(/claude\.ai/)).toBeNull();
});

test("a skill that is off although its plugin is on says which rule does that", async () => {
  const [, codex, antigravity] = everywhere().map(({ skills, ...rest }) => ({
    ...rest,
    skills: skills.map((skill): Skill => ({ ...skill, state: "off" })),
  }));
  showSwitchable([codex, antigravity], { view: "all" });
  await unfold("tools Codex");
  await unfold("tools Antigravity");
  await select("from-codex");
  expect(page().getByText(/\[\[skills\.config\]\] 규칙이 이 스킬을 끄고 있어요/)).toBeVisible();
  await select("from-antigravity");
  expect(page().getByText(/자기 skills\.json에서 이 스킬을 빼 두었어요/)).toBeVisible();
  // With the plugin off, the plugin is the reason.
  await userEvent.click(screen.getByRole("switch", { name: "플러그인 · tools Antigravity" }));
  expect(await page().findByText(/목록에서 tools 플러그인을 통째로/)).toBeVisible();
  expect(page().queryByText(/자기 skills\.json/)).toBeNull();
});

/** Antigravity keeps skills and plugins in two files. */
const twoFiles = (changes: Partial<ToolReport>): ToolReport[] => {
  const [, , antigravity] = everywhere();
  const settingsFiles = { skills: "~/config/skills.json", plugins: "~/config/config.json" };
  const skills = [skill("mine"), ...antigravity.skills];
  return [{ ...antigravity, skills, settingsFiles, ...changes }];
};
const TIME = "2026-06-15T12:00:00.000000Z";

test("what is said about the skills of the user is not said about those of a plugin", async () => {
  showSwitchable(twoFiles({}), { view: "antigravity" });
  await select("mine");
  const note = /VS Code 확장은 아직 확인하지 않았어요/;
  expect(page().getByText(note)).toBeVisible();
  await unfold("tools");
  await select("from-antigravity");
  expect(page().queryByText(note)).toBeNull();
});

test("after restoring only the file with the skills, nothing is said about plugins", async () => {
  const lastBackup = { time: TIME, files: ["~/config/skills.json"] };
  showSwitchable(twoFiles({ lastBackup }), { view: "antigravity" });
  // Which of the two files it is about.
  expect(await screen.findByText(/^가장 최근 백업: .*\(skills\.json\)$/)).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "최근 백업으로 되돌리기" }));
  await userEvent.click(screen.getByRole("button", { name: "되돌리기" }));
  expect(await page().findByText(/^설정 파일을 되돌렸어요/)).toBeVisible();
  expect(page().queryByText(/새 대화부터/)).toBeNull();
});

test("a broken file does not hide the backup of the other one", async () => {
  const lastBackup = { time: TIME, files: ["~/config/skills.json"] };
  const configErrors = [
    { file: "~/config/config.json", message: "expected a comma", position: null },
  ];
  showSwitchable(twoFiles({ lastBackup, configErrors }), { view: "antigravity" });
  expect(await screen.findByRole("button", { name: "최근 백업으로 되돌리기" })).toBeVisible();
  expect(screen.getByText(/^~\/config\/config\.json 파일을 .* 앱이 되돌리지 않아요/)).toBeVisible();
});
