import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import type { Skill, ToolReport } from "./api";
import { App } from "./App";

afterEach(clearMocks);

function skill(folder: string, changes: Partial<Skill> = {}): Skill {
  return {
    id: `test/${folder}`,
    folder,
    name: folder,
    description: `About ${folder}`,
    source: "personal",
    plugin: null,
    state: "on",
    readOnly: null,
    problem: null,
    locations: [`~/skills/${folder}`],
    ...changes,
  };
}

function report(changes: Partial<ToolReport>): ToolReport {
  return { tool: "claude-code", installed: true, skills: [], configError: null, ...changes };
}

const otherTools = [
  report({ tool: "antigravity", skills: [skill("paint")] }),
  report({ tool: "codex", installed: false }),
];

/** Shows the app with fake answers from Rust. Returns the calls it made. */
function show(claude: Partial<ToolReport>, locale = "ko-KR") {
  const calls: string[] = [];
  mockIPC((command) => {
    calls.push(command);
    if (command === "os_language") return locale;
    return [report(claude), ...otherTools];
  });
  render(<App />);
  return calls;
}

const row = async (name: string) => (await screen.findByText(name)).closest("li")!;

test("counts partly-on skills as on", async () => {
  show({
    skills: [
      skill("a"),
      skill("b", { state: "partial" }),
      skill("c", { state: "off" }),
      skill("d", { state: "not-loaded" }),
    ],
  });
  expect(await screen.findByText("4개 중 2개 켜짐")).toBeVisible();
  expect(within(await row("b")).getByText("부분 켜짐")).toBeVisible();
  expect(within(await row("c")).getByText("꺼짐")).toBeVisible();
  expect(within(await row("d")).getByText("불러오지 않음")).toBeVisible();
});

test("does not guess a count when the settings are broken", async () => {
  show({
    skills: [skill("a", { state: "unknown" })],
    configError: {
      file: "~/.claude/settings.json",
      position: { line: 1, column: 45 },
      message: "expected `,` at line 1",
    },
  });
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("~/.claude/settings.json");
  expect(alert).toHaveTextContent("1번째 줄 45번째 글자 근처");
  // The English original is there, but folded.
  expect(within(alert).getByText("expected `,` at line 1")).not.toBeVisible();
  expect(screen.getByText("스킬 1개")).toBeVisible();
  expect(screen.queryByText(/개 켜짐/)).toBeNull();
});

test("a missing tool is shown as not installed, not as an error", async () => {
  show({});
  await userEvent.click(await screen.findByRole("tab", { name: /Codex/ }));
  expect(screen.getByRole("tabpanel")).toHaveTextContent("설치되지 않음");
  expect(screen.queryByRole("alert")).toBeNull();
});

test("only Claude Code shows the note about project settings", async () => {
  show({});
  expect(await screen.findByText(/프로젝트 설정이 이 전역 설정보다 우선/)).toBeVisible();
  await userEvent.click(screen.getByRole("tab", { name: "Antigravity" }));
  expect(screen.queryByText(/프로젝트 설정이/)).toBeNull();
});

test("arrow keys move between the tabs", async () => {
  show({});
  await userEvent.click(await screen.findByRole("tab", { name: "Claude Code" }));
  await userEvent.keyboard("{ArrowDown}");
  const antigravity = screen.getByRole("tab", { name: "Antigravity" });
  expect(antigravity).toHaveFocus();
  expect(antigravity).toHaveAttribute("aria-selected", "true");
  expect(await screen.findByText("paint")).toBeVisible();
  await userEvent.keyboard("{ArrowUp}{ArrowUp}");
  expect(screen.getByRole("tab", { name: /Codex/ })).toHaveFocus();
});

test("a read-only skill explains why to mouse, keyboard and screen reader", async () => {
  show({ skills: [skill("pdf", { source: "plugin", plugin: "tools", readOnly: "plugin" })] });
  const lock = within(await row("pdf")).getByRole("button", { name: "읽기 전용" });
  expect(lock).toHaveAccessibleDescription(/\/plugin을 열고 tools 플러그인을/);
  expect(within(await row("pdf")).getByText("플러그인 · tools")).toBeVisible();

  const tip = screen.getByText(/\/plugin을 열고 tools 플러그인을/);
  expect(tip).not.toBeVisible();
  lock.focus();
  expect(await screen.findByRole("tooltip")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  expect(tip).not.toBeVisible();
});

test("the same name in several places is explained, and folders can be opened", async () => {
  show({ skills: [skill("both", { locations: ["~/one/both", "~/two/both"] })] });
  expect(await screen.findByText("같은 이름이 2곳에 있어요. 함께 켜지고 꺼져요.")).toBeVisible();
  const folder = screen.getByText("~/two/both");
  expect(folder).not.toBeVisible();
  await userEvent.click(screen.getByRole("button", { expanded: false }));
  expect(folder).toBeVisible();
});

test("text from a skill is never treated as markup", async () => {
  const description = "<img src=x onerror=alert(1)>";
  show({ skills: [skill("<b>bold</b>", { description })] });
  expect(await screen.findByText("<b>bold</b>")).toBeVisible();
  expect(screen.getByText(description)).toBeVisible();
  expect(document.querySelector("img, b")).toBeNull();
});

test("uses English for any other system language", async () => {
  show({ skills: [skill("a"), skill("b", { state: "off" })] }, "fr-FR");
  expect(await screen.findByText("1 of 2 on")).toBeVisible();
  expect(document.documentElement.lang).toBe("en");
});

test("refresh reads the list again and says so", async () => {
  const calls = show({ skills: [skill("a")] });
  await screen.findByText("1개 중 1개 켜짐");
  const before = calls.filter((command) => command === "list_tools").length;
  await userEvent.click(screen.getByRole("button", { name: "새로고침" }));
  expect(await screen.findByText("목록을 새로 읽었어요.")).toBeInTheDocument();
  expect(calls.filter((command) => command === "list_tools")).toHaveLength(before + 1);
});

test("a failed load is shown instead of an empty window", async () => {
  mockIPC((command) => {
    if (command === "list_tools") throw new Error("no home folder");
    return "ko-KR";
  });
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent("no home folder");
});

test("the file button names the tool and never sends a path", async () => {
  const sent: unknown[] = [];
  mockIPC((command, payload) => {
    if (command === "reveal_settings") {
      sent.push(payload);
      throw new Error("no file manager");
    }
    if (command === "os_language") return "ko-KR";
    const configError = { file: "~/.claude/settings.json", position: null, message: "denied" };
    return [report({ configError }), ...otherTools];
  });
  render(<App />);
  await userEvent.click(await screen.findByRole("button", { name: "파일 위치 열기" }));
  expect(sent).toEqual([{ tool: "claude-code" }]);
  expect(await screen.findByText("파일 위치를 열지 못했어요.")).toBeVisible();
});

test("the filter keeps only the skills that can be changed", async () => {
  show({ skills: [skill("mine"), skill("pdf", { source: "account", readOnly: "account" })] });
  expect(await screen.findByText("변경 가능 1개")).toBeVisible();
  await userEvent.click(screen.getByRole("checkbox", { name: "변경 가능한 것만" }));
  expect(screen.getByText("mine")).toBeVisible();
  expect(screen.queryByText("pdf")).toBeNull();
  // The counts still describe the whole tool.
  expect(screen.getByText("2개 중 2개 켜짐")).toBeVisible();
});
