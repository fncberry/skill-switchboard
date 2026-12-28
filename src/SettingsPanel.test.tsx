import { mockIPC } from "@tauri-apps/api/mocks";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import {
  type FolderError,
  type Language,
  type Theme,
  THEMES,
  type ToolId,
  type ToolReport,
} from "./api";
import { App } from "./App";
import { overview, report, skill } from "./test-app";

/** Answers like Rust. `pick` is what comes out of the folder dialog. */
function show({
  codex = {} as Partial<ToolReport>,
  pick = () => true as boolean | Promise<boolean>,
  language = null as Language | null,
  theme = "modern" as Theme,
  saveTheme = () => Promise.resolve(),
  view = "settings" as "settings" | ToolId,
} = {}) {
  const sent: [string, unknown][] = [];
  let current: ToolReport = report({
    tool: "codex",
    installed: false,
    folder: "~/.codex",
    ...codex,
  });
  mockIPC(async (command, payload) => {
    if (command === "os_language") return "ko-KR";
    if (command === "list_tools") {
      const claude = report({ folder: "/moved/claude", folderSource: "variable" });
      return overview([claude, current], { language, theme });
    }
    sent.push([command, payload]);
    if (command === "set_language") {
      language = (payload as { language: Language | null }).language;
    }
    if (command === "set_theme") {
      await saveTheme();
      theme = (payload as { theme: Theme }).theme;
    }
    if (command === "pick_folder") {
      if (!(await pick())) return false;
      const skills = [skill("tidy")];
      const folder = "~/work/codex";
      current = { ...current, installed: true, folder, folderSource: "picked", skills };
      return true;
    }
    if (command === "forget_folder") {
      current = { ...current, installed: false, folder: "~/.codex", folderSource: "default" };
    }
  });
  delete document.documentElement.dataset.theme;
  render(<App initialView={view} />);
  return sent;
}

/** Opens a page of the settings, such as the one of a tool. */
const pageOf = async (title: string) => {
  const items = within(await screen.findByRole("region", { name: "목록" }));
  await userEvent.click(items.getByRole("button", { name: new RegExp(`^${title}`) }));
  return within(screen.getByRole("region", { name: title }));
};
const pickButton = async () => (await pageOf("Codex")).getByRole("button", { name: "폴더 고르기" });

test("shows the folder of each tool and how it was found", async () => {
  show();
  const claude = await pageOf("Claude Code");
  expect(claude.getByText("/moved/claude")).toBeVisible();
  expect(claude.getByText("환경 변수 CLAUDE_CONFIG_DIR에서 찾음")).toBeVisible();
  // The folders start with a dot, and the dialogs hide those.
  expect(claude.getByText(/macOS는 Cmd\+Shift\+마침표, 리눅스는 Ctrl\+H/)).toBeVisible();
  const codex = await pageOf("Codex");
  expect(codex.getByText("~/.codex")).toBeVisible();
  expect(codex.getByText("기본 위치")).toBeVisible();
  expect(codex.getByText("이 위치에서 도구를 찾지 못했어요.")).toBeVisible();
  expect((await pageOf("공유 스킬")).getByText("~/.agents/skills")).toBeVisible();
  // There is no list to search or refresh here.
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.queryByRole("button", { name: "새로고침" })).toBeNull();
});

test("a folder is picked in Rust, and the window only sends the tool", async () => {
  const sent = show();
  await userEvent.click(await pickButton());
  expect(sent).toEqual([["pick_folder", { tool: "codex" }]]);
  const codex = await pageOf("Codex");
  expect(await codex.findByText("~/work/codex")).toBeVisible();
  expect(codex.getByText("직접 고름")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("폴더를 바꾸고 목록을 새로 읽었어요.");

  await userEvent.click(codex.getByRole("button", { name: "자동으로 찾기" }));
  expect(sent[1]).toEqual(["forget_folder", { tool: "codex" }]);
  expect(await codex.findByText("~/.codex")).toBeVisible();
  expect(codex.queryByRole("button", { name: "자동으로 찾기" })).toBeNull();
});

test("cancelling the dialog changes nothing, and only one can be open", async () => {
  let cancel = () => {};
  const pick = () => new Promise<boolean>((resolve) => (cancel = () => resolve(false)));
  const sent = show({ pick });
  await userEvent.click(await pickButton());
  await userEvent.click(await pickButton());
  await userEvent.click((await pageOf("Claude Code")).getByRole("button", { name: "폴더 고르기" }));
  expect(sent).toHaveLength(1);
  cancel();
  await waitFor(async () => expect(await pickButton()).toHaveAttribute("aria-disabled", "false"));
  expect((await pageOf("Codex")).getByText("~/.codex")).toBeVisible();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

test("a wrong folder is explained next to its tool", async () => {
  const errors: [FolderError | string, RegExp][] = [
    [{ kind: "wrong-folder", contents: ["config.toml", "auth.json"] }, /config.toml, auth.json/],
    [{ kind: "outside-test-home" }, /임시 홈 폴더 안의 폴더만/],
    [{ kind: "failed", message: "disk full" }, /폴더를 저장하지 못했어요. disk full/],
    ["no dialog", /no dialog/],
  ];
  const next = errors.map(([error]) => error);
  show({ pick: () => Promise.reject(next.shift()) });
  for (const [, words] of errors) {
    await userEvent.click(await pickButton());
    expect(await (await pageOf("Codex")).findByText(words)).toHaveAttribute("role", "alert");
  }
});

test("the language can be changed and goes back to the system's", async () => {
  const sent = show();
  const system = await screen.findByRole("radio", { name: "운영체제 언어 따르기" });
  expect(system).toBeChecked();
  await userEvent.click(screen.getByRole("radio", { name: "English" }));
  expect(await screen.findByRole("heading", { name: "Settings" })).toBeVisible();
  expect(document.documentElement.lang).toBe("en");
  await userEvent.click(screen.getByRole("radio", { name: "Same as the operating system" }));
  expect(await screen.findByRole("heading", { name: "설정" })).toBeVisible();
  // The names of the choices changed, but the keyboard is still on the same one.
  expect(screen.getByRole("radio", { name: "운영체제 언어 따르기" })).toHaveFocus();
  expect(sent).toEqual([
    ["set_language", { language: "en" }],
    ["set_language", { language: null }],
  ]);
});

test("a picked language wins over the one of the system", async () => {
  show({ language: "en" });
  expect(await screen.findByRole("radio", { name: "English" })).toBeChecked();
  expect(screen.getByRole("tab", { name: "All" })).toBeVisible();
});

const shownTheme = () => document.documentElement.dataset.theme;

test("a theme can be picked, and is shown before it is saved", async () => {
  let saved = () => {};
  const sent = show({ saveTheme: () => new Promise((resolve) => (saved = resolve)) });
  const themes = await pageOf("테마");
  expect(shownTheme()).toBe("modern");
  expect(themes.getAllByRole("radio")).toHaveLength(THEMES.length);
  // Each with a sample in its own colors.
  for (const theme of THEMES) {
    expect(document.querySelector(`label [data-theme="${theme}"]`)).toBeInTheDocument();
  }
  expect(themes.getByRole("radio", { name: "모던" })).toBeChecked();

  await userEvent.click(themes.getByRole("radio", { name: "노르드" }));
  expect(themes.getByRole("radio", { name: "노르드" })).toBeChecked();
  expect(shownTheme()).toBe("nord");
  // The arrow keys reach the next one while the first is still being saved.
  await userEvent.keyboard("{ArrowDown}");
  expect(themes.getByRole("radio", { name: "드라큘라" })).toHaveFocus();
  expect(shownTheme()).toBe("dracula");
  // One after the other, so that the last one wins.
  expect(sent).toEqual([["set_theme", { theme: "nord" }]]);
  saved();
  await waitFor(() => expect(sent[1]).toEqual(["set_theme", { theme: "dracula" }]));
  expect(shownTheme()).toBe("dracula");
  saved();
  const items = within(screen.getByRole("region", { name: "목록" }));
  expect(await items.findByRole("button", { name: /^테마\s*드라큘라$/ })).toBeVisible();

  // It is still there when the lists are read again.
  await userEvent.click(screen.getByRole("tab", { name: "전체" }));
  await userEvent.click(screen.getByRole("button", { name: "새로고침" }));
  await waitFor(() => expect(screen.getByRole("status")).not.toBeEmptyDOMElement());
  expect(shownTheme()).toBe("dracula");
});

test("going back to a theme that is still being saved does not flicker", async () => {
  const saves: (() => void)[] = [];
  const seen: (string | undefined)[] = [];
  show({ saveTheme: () => new Promise((resolve) => saves.push(resolve)) });
  const themes = await pageOf("테마");
  for (const name of ["드라큘라", "노르드", "드라큘라"]) {
    await userEvent.click(themes.getByRole("radio", { name }));
  }
  const watch = new MutationObserver(() => seen.push(shownTheme()));
  watch.observe(document.documentElement, { attributes: true });
  for (const count of [1, 2, 3]) {
    await waitFor(() => expect(saves).toHaveLength(count));
    saves[count - 1]();
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
  watch.disconnect();
  expect(seen).toEqual([]);
  expect(shownTheme()).toBe("dracula");
});

test("a theme that could not be saved goes back to the old one", async () => {
  let refuse = true;
  show({
    theme: "gruvbox",
    saveTheme: () =>
      refuse
        ? Promise.reject({ kind: "failed", file: "~/state.json", message: "disk full" })
        : Promise.resolve(),
  });
  const themes = await pageOf("테마");
  expect(shownTheme()).toBe("gruvbox");
  await userEvent.click(themes.getByRole("radio", { name: "모노카이" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /테마를 저장하지 못했어요\..*~\/state\.json disk full/,
  );
  expect(themes.getByRole("radio", { name: "그루브박스" })).toBeChecked();
  expect(shownTheme()).toBe("gruvbox");
  refuse = false;
  await userEvent.click(themes.getByRole("radio", { name: "모노카이" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(shownTheme()).toBe("monokai");
});

test("a theme that fails to be saved says so in every tab until it is closed", async () => {
  let fail = () => {};
  show({ saveTheme: () => new Promise((_, reject) => (fail = () => reject("no answer"))) });
  await userEvent.click((await pageOf("테마")).getByRole("radio", { name: "잉크 블루" }));
  await userEvent.click(screen.getByRole("tab", { name: "전체" }));
  expect(shownTheme()).toBe("ink");
  fail();
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(/테마를 저장하지 못했어요\..*no answer/);
  expect(shownTheme()).toBe("modern");
  await userEvent.click(screen.getByRole("tab", { name: "설정" }));
  await userEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "닫기" }));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a tool that was not found leads to the settings", async () => {
  show({ view: "codex" });
  await userEvent.click(await screen.findByRole("button", { name: "설정에서 폴더 고르기" }));
  expect(screen.getByRole("tab", { name: "설정" })).toHaveAttribute("aria-selected", "true");
  // Right at the page of that tool.
  const codex = within(screen.getByRole("region", { name: "Codex" }));
  await userEvent.click(codex.getByRole("button", { name: "폴더 고르기" }));
  await codex.findByText("~/work/codex");
  await userEvent.click(screen.getByRole("tab", { name: "Codex" }));
  expect(screen.getByRole("heading", { name: "tidy" })).toBeVisible();
});
