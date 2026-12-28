import { mockIPC } from "@tauri-apps/api/mocks";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import type { FolderError, Language, ToolId, ToolReport } from "./api";
import { App } from "./App";
import { overview, report, skill } from "./test-app";

/** Answers like Rust. `pick` is what comes out of the folder dialog. */
function show({
  codex = {} as Partial<ToolReport>,
  pick = () => true as boolean | Promise<boolean>,
  language = null as Language | null,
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
      return overview([claude, current], { language });
    }
    sent.push([command, payload]);
    if (command === "set_language") {
      language = (payload as { language: Language | null }).language;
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
  render(<App initialView={view} />);
  return sent;
}

/** Opens the page of a tool. */
const folderOf = async (tool: string) => {
  const items = within(await screen.findByRole("region", { name: "목록" }));
  await userEvent.click(items.getByRole("button", { name: new RegExp(`^${tool}`) }));
  return within(screen.getByRole("region", { name: tool }));
};
const pickButton = async () =>
  (await folderOf("Codex")).getByRole("button", { name: "폴더 고르기" });

test("shows the folder of each tool and how it was found", async () => {
  show();
  const claude = await folderOf("Claude Code");
  expect(claude.getByText("/moved/claude")).toBeVisible();
  expect(claude.getByText("환경 변수 CLAUDE_CONFIG_DIR에서 찾음")).toBeVisible();
  // The folders start with a dot, and the dialogs hide those.
  expect(claude.getByText(/macOS는 Cmd\+Shift\+마침표, 리눅스는 Ctrl\+H/)).toBeVisible();
  const codex = await folderOf("Codex");
  expect(codex.getByText("~/.codex")).toBeVisible();
  expect(codex.getByText("기본 위치")).toBeVisible();
  expect(codex.getByText("이 위치에서 도구를 찾지 못했어요.")).toBeVisible();
  expect((await folderOf("공유 스킬")).getByText("~/.agents/skills")).toBeVisible();
  // There is no list to search or refresh here.
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.queryByRole("button", { name: "새로고침" })).toBeNull();
});

test("a folder is picked in Rust, and the window only sends the tool", async () => {
  const sent = show();
  await userEvent.click(await pickButton());
  expect(sent).toEqual([["pick_folder", { tool: "codex" }]]);
  const codex = await folderOf("Codex");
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
  await userEvent.click(
    (await folderOf("Claude Code")).getByRole("button", { name: "폴더 고르기" }),
  );
  expect(sent).toHaveLength(1);
  cancel();
  await waitFor(async () => expect(await pickButton()).toHaveAttribute("aria-disabled", "false"));
  expect((await folderOf("Codex")).getByText("~/.codex")).toBeVisible();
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
    expect(await (await folderOf("Codex")).findByText(words)).toHaveAttribute("role", "alert");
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
