import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";
import type { ChangeError, ToolReport } from "./api";
import { report, showSwitchable, skill } from "./test-app";

const inTool = (tool: string, folder: string, changes = {}) =>
  skill(folder, { id: `${tool}/${folder}`, ...changes });

/** "tidy" is in all tools, "paint" only in Antigravity. */
const tools = (): ToolReport[] => [
  report({ skills: [inTool("claude", "tidy")] }),
  report({ tool: "antigravity", skills: [inTool("ag", "tidy"), inTool("ag", "paint")] }),
  report({ tool: "codex", settingsFile: "~/config.toml", skills: [inTool("codex", "tidy")] }),
];

const show = (reports = tools(), refuse: ChangeError | null = null) =>
  showSwitchable(reports, { view: "all", refuse });

const rowOf = async (name: string) =>
  within(await screen.findByRole("row", { name: new RegExp(`^${name}`) }));

test("is the first tab, with a row for each skill and a column for each tool", async () => {
  show();
  const table = await screen.findByRole("table", { name: "전체" });
  const columns = within(table).getAllByRole("columnheader");
  expect(columns.map((column) => column.textContent)).toEqual([
    "스킬",
    "Claude Code",
    "Antigravity",
    "Codex",
  ]);
  expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
    "전체",
    "Claude Code",
    "Antigravity",
    "Codex",
    "설정",
  ]);
  const paint = (await rowOf("paint")).getAllByRole("cell");
  expect(paint.map((cell) => cell.textContent)).toEqual(["-없음", "", "-없음"]);
  expect(within(paint[1]).getByRole("switch", { name: "paint Antigravity" })).toBeChecked();
  expect(screen.getByText("2개 중 2개가 한 도구 이상에서 켜짐")).toBeVisible();
});

test("a switch changes one tool and leaves the others", async () => {
  const sent = show();
  await userEvent.click(await screen.findByRole("switch", { name: "tidy Codex" }));
  expect(sent).toEqual([{ id: "codex/tidy", on: false }]);
  expect(await screen.findByRole("switch", { name: "tidy Codex" })).not.toBeChecked();
  expect(screen.getByRole("switch", { name: "tidy Claude Code" })).toBeChecked();
  expect(screen.getByRole("switch", { name: "tidy Antigravity" })).toBeChecked();
  // Still on somewhere.
  expect(screen.getByText("2개 중 2개가 한 도구 이상에서 켜짐")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("Codex를 재시작해야 적용돼요.");
});

test("failures say which tool they are about", async () => {
  show(tools(), { kind: "other-rule" });
  await userEvent.click(await screen.findByRole("switch", { name: "tidy Codex" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("Codex: tidy 스킬을 바꾸지 못해서");
  expect(alert).toHaveTextContent("~/config.toml");
  expect(alert.closest(".absolute")).toHaveClass("bottom-3");
  await userEvent.click(within(alert).getByRole("button", { name: "닫기" }));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("the same folder name with other content is marked", async () => {
  const [claude, antigravity, codex] = tools();
  codex.skills = [inTool("codex", "tidy", { versions: ["two"] })];
  show([claude, antigravity, codex]);
  const tidy = await rowOf("tidy");
  expect(tidy.getByText("내용 다름")).toBeVisible();
  const help = tidy.getByText(/SKILL.md 내용이 서로 달라요/);
  expect(help).not.toBeVisible();
  await userEvent.click(tidy.getByRole("button", { expanded: false }));
  expect(help).toBeVisible();
  expect((await rowOf("paint")).queryByText("내용 다름")).toBeNull();
});

test("skills that switch together are explained", async () => {
  const locations = ["~/one/paint", "~/two/paint"];
  show([
    report({}),
    report({ tool: "antigravity", skills: [inTool("ag", "paint", { locations })] }),
  ]);
  const paint = await rowOf("paint");
  const note = "Antigravity: 같은 이름이 2곳에 있어요. 함께 켜지고 꺼져요.";
  expect(paint.getByText(note)).toBeVisible();
  await userEvent.click(paint.getByRole("button", { expanded: false }));
  expect(paint.getByText("~/two/paint")).toBeVisible();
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
  const tidy = await rowOf("tidy");
  expect(tidy.getByRole("switch", { name: "tidy Claude Code 개인" })).toBeChecked();
  expect(tidy.getByText("플러그인 · tools")).toBeVisible();
  expect(tidy.getByRole("button", { name: "읽기 전용" })).toBeVisible();
  expect(tidy.getByRole("switch", { name: "tidy Codex ~/a/tidy" })).toBeChecked();
  expect(tidy.getByRole("switch", { name: "tidy Codex ~/b/tidy" })).toBeChecked();
});

test("a missing tool keeps its column, a broken one says so", async () => {
  const configError = { file: "~/config.toml", position: null, message: "broken" };
  const unknown = { state: "unknown", readOnly: "broken-settings" };
  show([
    report({ installed: false }),
    report({ tool: "codex", skills: [inTool("codex", "tidy", unknown)], configError }),
  ]);
  const claude = await screen.findByRole("columnheader", { name: /Claude Code/ });
  expect(claude).toHaveTextContent("설치되지 않음");
  expect(screen.getByRole("alert")).toHaveTextContent("~/config.toml 파일을 읽을 수 없어서");
  expect((await rowOf("tidy")).getByText("알 수 없음")).toBeVisible();
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.getByText("스킬 1개")).toBeVisible();
});

test("the explanation of a lock stays left of all tool columns", async () => {
  const place = vi.spyOn(Element.prototype, "getBoundingClientRect");
  place.mockImplementation(function (this: Element) {
    return new DOMRect(this.matches("[data-state-column]") ? 500 : 850, 100, 24, 24);
  });
  show([report({}), report({ tool: "codex", skills: [skill("pdf", { readOnly: "system" })] })]);
  await userEvent.hover(await screen.findByRole("button", { name: "읽기 전용" }));
  const tip = await screen.findByRole("tooltip");
  expect(window.innerWidth - parseFloat(tip.style.right)).toBeLessThan(500);
  place.mockRestore();
});

test("the search narrows the list, says how many are left, and stays for other tabs", async () => {
  show();
  const search = await screen.findByRole("searchbox", { name: "이름·설명 검색" });
  await userEvent.type(search, "about pai");
  expect(screen.getByText("검색 결과 1개")).toBeVisible();
  expect(screen.queryByRole("row", { name: /^tidy/ })).toBeNull();
  // The counts still describe everything.
  expect(screen.getByText("2개 중 2개가 한 도구 이상에서 켜짐")).toBeVisible();

  await userEvent.click(screen.getByRole("tab", { name: "Codex" }));
  expect(search).toHaveValue("about pai");
  expect(screen.getByText("조건에 맞는 스킬이 없어요.")).toBeVisible();
  await userEvent.clear(search);
  expect(screen.getByText("tidy")).toBeVisible();
  expect(screen.queryByText(/검색 결과/)).toBeNull();
});

test("the filter keeps rows that can be changed in at least one tool", async () => {
  const locked = { readOnly: "system" };
  show([
    report({ skills: [inTool("claude", "tidy")] }),
    report({
      tool: "codex",
      skills: [inTool("codex", "tidy", locked), inTool("codex", "maker", locked)],
    }),
  ]);
  await userEvent.click(await screen.findByRole("checkbox", { name: "변경 가능한 것만" }));
  expect(screen.getByRole("row", { name: /^tidy/ })).toBeVisible();
  expect(screen.queryByRole("row", { name: /^maker/ })).toBeNull();
});
