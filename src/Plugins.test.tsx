import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import type { Plugin, ToolReport } from "./api";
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
} from "./test-app";

const PARTS = {
  commands: ["ship"],
  agents: ["checker"],
  hooks: ["PostToolUse", "Stop"],
  mcpServers: ["files"],
  lspServers: [],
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

test("a plugin can be folded, and is found by its name", async () => {
  showSwitchable(withTools({}, [plugin("bare")]));
  expect(await fold()).toHaveAttribute("aria-expanded", "true");
  await userEvent.click(await fold());
  expect(await fold()).toHaveAttribute("aria-expanded", "false");
  expect((await list()).queryByText("review")).toBeNull();
  // Folding is not selecting.
  expect(page().getByRole("heading", { level: 2, name: "mine" })).toBeVisible();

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
  await userEvent.click(await switchOfPlugin());
  expect(sent).toEqual([{ id: "test/plugins/tools", on: false }]);
  expect(await within(await row("review")).findByText("모두 꺼짐")).toBeVisible();
  await userEvent.click(await heading());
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
