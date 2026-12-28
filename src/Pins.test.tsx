import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import type { ToolReport } from "./api";
import type { View } from "./tools";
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

const inTool = (tool: string, folder: string, changes = {}) =>
  skill(folder, { id: `${tool}/${folder}`, ...changes });

const tools = (changes = {}): ToolReport[] => [
  report({
    skills: [
      inTool("claude", "apple"),
      inTool("claude", "my notes", changes),
      skillOf("tools", "review"),
    ],
    plugins: [plugin("kit"), plugin("tools", changes)],
  }),
  report({
    tool: "codex",
    skills: [inTool("codex", "my notes", changes), inTool("codex", "test-first")],
  }),
];

const show = (view: View, reports = tools(), options = {}) =>
  showSwitchable(reports, { view, ...options });
const pinned = { pinned: true };
const pinButton = () => page().getByRole("button", { name: "고정" });
/** Headings and lines, from top to bottom. */
const order = async () =>
  (await list())
    .getAllByRole("button")
    .filter((button) => button.matches("h2 button, li button[data-step]"))
    .map((button) => button.querySelector("span[id]")?.textContent ?? button.textContent);

test("a pinned skill moves to the top of every tab and stays on the page", async () => {
  const sent = show("all");
  await select("my notes");
  expect(pinButton()).toHaveAttribute("aria-pressed", "false");
  await userEvent.click(pinButton());
  expect(sent).toEqual([{ ids: ["claude/my notes", "codex/my notes"], on: true }]);
  await waitFor(() => expect(pinButton()).toHaveAttribute("aria-pressed", "true"));
  expect(pinButton()).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("고정했어요. 목록 맨 위에 있어요.");
  expect(page().getByRole("heading", { level: 2, name: "my notes" })).toBeVisible();
  expect((await order()).slice(0, 4)).toEqual([
    "고정1개",
    "my notes",
    "직접 추가한 스킬2개",
    "apple",
  ]);

  await userEvent.click(screen.getByRole("tab", { name: "Codex" }));
  expect((await order()).slice(0, 2)).toEqual(["고정1개", "my notes"]);
  await userEvent.click(pinButton());
  await waitFor(() => expect(pinButton()).toHaveAttribute("aria-pressed", "false"));
  expect(sent[1]).toEqual({ ids: ["codex/my notes"], on: false });
  expect(await order()).toEqual(["직접 추가한 스킬2개", "my notes", "test-first"]);
});

test("the first line, shown without a click, also stays on the page when it moves down", async () => {
  show("all", tools(pinned));
  await list();
  expect(page().getByRole("heading", { level: 2, name: "my notes" })).toBeVisible();
  await userEvent.click(pinButton());
  await waitFor(() => expect(pinButton()).toHaveAttribute("aria-pressed", "false"));
  expect((await order()).slice(1, 4)).toEqual(["직접 추가한 스킬3개", "apple", "my notes"]);
  expect(page().getByRole("heading", { level: 2, name: "my notes" })).toBeVisible();
});

test("a pinned skill can be switched right in the list of all tools", async () => {
  const sent = show("all", tools(pinned));
  const notes = within(await row("my notes"));
  expect(notes.getAllByRole("switch")).toHaveLength(2);
  await userEvent.click(notes.getByRole("switch", { name: "my notes Codex" }));
  expect(sent).toEqual([{ id: "codex/my notes", on: false }]);
  await waitFor(() =>
    expect(notes.getByRole("switch", { name: "my notes Codex" })).not.toBeChecked(),
  );
  expect(notes.getByRole("switch", { name: "my notes Claude Code" })).toBeChecked();
  // The other lines of this tab have no switches.
  expect(within(await row("apple")).queryByRole("switch")).toBeNull();
});

test("a pinned skill of one tool has a switch like in the tab of the tool", async () => {
  show("all", [report({ skills: [skill("apple", pinned)] }), report({ tool: "codex" })]);
  const apple = within(await row("apple"));
  await userEvent.click(apple.getByRole("switch", { name: "apple" }));
  await waitFor(() => expect(apple.getByRole("switch", { name: "apple" })).not.toBeChecked());
});

test("a pinned skill that cannot be switched keeps its lock", async () => {
  const locked = { ...pinned, readOnly: "system" } as const;
  show("all", [
    report({ skills: [inTool("claude", "maker", pinned)] }),
    report({ tool: "codex", skills: [inTool("codex", "maker", locked)] }),
  ]);
  const maker = within(await row("maker"));
  expect(maker.getAllByRole("switch")).toHaveLength(1);
  expect(maker.getByText("읽기 전용")).toBeInTheDocument();
});

test("a pinned plugin comes after the pinned skills, folded, with its switch", async () => {
  const sent = show("claude-code");
  await userEvent.click(await screen.findByRole("button", { name: "플러그인 · tools" }));
  await userEvent.click(pinButton());
  expect(sent).toEqual([{ ids: ["test/plugins/tools"], on: true }]);
  await waitFor(async () => expect((await order())[0]).toBe("플러그인 · tools"));
  expect(page().getByRole("heading", { level: 2, name: "tools" })).toBeVisible();
  expect((await list()).queryByText("review")).toBeNull();
  await userEvent.click(screen.getByRole("switch", { name: "플러그인 · tools" }));
  expect(sent[1]).toEqual({ id: "test/plugins/tools", on: false });

  await userEvent.click(screen.getByRole("button", { name: "플러그인 · tools 스킬 목록" }));
  expect(await row("review")).toBeVisible();

  await select("apple");
  await userEvent.click(pinButton());
  await waitFor(async () =>
    expect((await order()).slice(0, 3)).toEqual(["고정1개", "apple", "플러그인 · tools"]),
  );
});

test("a pin that cannot be saved says so and changes nothing", async () => {
  const refuse = { kind: "failed", file: "~/state.json", message: "disk full" } as const;
  show("claude-code", tools(), { refuse });
  await select("apple");
  const before = await order();
  await userEvent.click(pinButton());
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("고정을 저장하지 못했어요.");
  expect(alert).toHaveTextContent("~/state.json disk full");
  expect(pinButton()).toHaveAttribute("aria-pressed", "false");
  expect(await order()).toEqual(before);
});
