import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import type { ChangeError, Overview, Skill, ToolReport } from "./api";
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
  return {
    tool: "claude-code",
    installed: true,
    skills: [],
    settingsFile: "~/settings",
    configError: null,
    lastBackup: null,
    ...changes,
  };
}

const TEST_HOME = "/tmp/made-up";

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
    return { testHome: TEST_HOME, tools: [report(claude), ...otherTools] };
  });
  render(<App />);
  return calls;
}

/**
 * Like `show`, but skills can be switched and settings restored. `refuse` makes
 * Rust say no, and `until` makes it wait with its answer.
 */
function showSwitchable(
  tools: ToolReport[],
  {
    testHome = TEST_HOME as string | null,
    refuse = null as ChangeError | null,
    until = Promise.resolve(),
  } = {},
) {
  const sent: unknown[] = [];
  let overview: Overview = { testHome, tools };
  mockIPC(async (command, payload) => {
    if (command === "os_language") return "ko-KR";
    if (command === "set_enabled") {
      sent.push(payload);
      await until;
      if (refuse) throw refuse;
      const { id, on } = payload as { id: string; on: boolean };
      const state = on ? "on" : "off";
      overview = {
        testHome,
        tools: overview.tools.map((tool) => ({
          ...tool,
          skills: tool.skills.map((skill) => (skill.id === id ? { ...skill, state } : skill)),
        })),
      };
    }
    if (command === "restore_settings") {
      sent.push(payload);
      await until;
      if (refuse) throw refuse;
      const on = ({ skills }: ToolReport) =>
        skills.map((skill): Skill => ({ ...skill, state: "on" }));
      overview = { testHome, tools: overview.tools.map((tool) => ({ ...tool, skills: on(tool) })) };
    }
    return overview;
  });
  render(<App />);
  return sent;
}

const switchOf = (name: string) => screen.findByRole("switch", { name });

const row = async (name: string) => (await screen.findByText(name)).closest("li")!;

test("counts partly-on skills as on", async () => {
  show({
    skills: [
      skill("a"),
      skill("b", { state: "partial" }),
      skill("c", { state: "off" }),
      skill("d", { state: "not-loaded", readOnly: "not-loaded" }),
    ],
  });
  expect(await screen.findByText("4개 중 2개 켜짐")).toBeVisible();
  expect(await switchOf("b")).toBeChecked();
  expect(within(await row("b")).getByText("부분 켜짐")).toBeVisible();
  expect(await switchOf("c")).not.toBeChecked();
});

test("only skills that can be changed have a switch instead of words", async () => {
  show({ skills: [skill("mine"), skill("pdf", { source: "account", readOnly: "account" })] });
  const mine = within(await row("mine"));
  expect(mine.getByRole("switch")).toBeChecked();
  expect(mine.queryByText("켜짐")).toBeNull();
  expect(mine.queryByRole("button", { name: "읽기 전용" })).toBeNull();
  const pdf = within(await row("pdf"));
  expect(pdf.queryByRole("switch")).toBeNull();
  expect(pdf.getByText("켜짐")).toBeVisible();
  expect(pdf.getByRole("button", { name: "읽기 전용" })).toBeVisible();
});

test("a switch sends the skill ID and shows the new state at once", async () => {
  const sent = showSwitchable([report({ skills: [skill("a"), skill("b")] })]);
  expect(await screen.findByText("2개 중 2개 켜짐")).toBeVisible();
  await userEvent.click(await switchOf("a"));
  expect(await switchOf("a")).not.toBeChecked();
  expect(await screen.findByText("2개 중 1개 켜짐")).toBeVisible();
  expect(sent).toEqual([{ id: "test/a", on: false }]);

  await userEvent.keyboard(" ");
  expect(await screen.findByText("2개 중 2개 켜짐")).toBeVisible();
  expect(sent[1]).toEqual({ id: "test/a", on: true });
  expect(screen.queryByText(/재시작/)).toBeNull();
});

test("two quick clicks on one switch are one change, other switches still work", async () => {
  let answer = () => {};
  const until = new Promise<void>((resolve) => (answer = resolve));
  const sent = showSwitchable([report({ skills: [skill("a"), skill("b")] })], { until });
  await userEvent.dblClick(await switchOf("a"));
  await userEvent.click(await switchOf("b"));
  expect(await switchOf("a")).not.toBeChecked();
  expect(await switchOf("b")).not.toBeChecked();
  answer();
  expect(await screen.findByText("2개 중 0개 켜짐")).toBeVisible();
  expect(sent).toEqual([
    { id: "test/a", on: false },
    { id: "test/b", on: false },
  ]);
});

test("a failed change goes back and says why", async () => {
  let answer = () => {};
  const until = new Promise<void>((resolve) => (answer = resolve));
  const refuse = { kind: "other-rule" } as const;
  showSwitchable([report({ skills: [skill("a")] })], { refuse, until });
  await userEvent.click(await switchOf("a"));
  expect(await switchOf("a")).not.toBeChecked();
  answer();
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("a 스킬을 바꾸지 못해서 원래대로 되돌렸어요.");
  expect(alert).toHaveTextContent("직접 적은 다른 규칙");
  expect(alert).toHaveTextContent("~/settings");
  await waitFor(async () => expect(await switchOf("a")).toBeChecked());

  // The reason goes away with the next attempt or a refresh.
  await userEvent.click(screen.getByRole("button", { name: "새로고침" }));
  expect(screen.queryByRole("alert")).toBeNull();
});

test("a disk problem is shown with its original words", async () => {
  const refuse = { kind: "failed", file: "~/app-data", message: "disk full" } as const;
  showSwitchable([report({ skills: [skill("a")] })], { refuse });
  await userEvent.click(await switchOf("a"));
  expect(await screen.findByRole("alert")).toHaveTextContent("~/app-data disk full");
});

test("only a change in Codex asks to restart Codex", async () => {
  showSwitchable([
    report({ skills: [skill("a")] }),
    report({ tool: "codex", skills: [skill("test-first")] }),
  ]);
  const notice = "Codex를 재시작해야 적용돼요.";
  await userEvent.click(await screen.findByRole("tab", { name: "Codex" }));
  expect(screen.queryByText(notice)).toBeNull();
  await userEvent.click(await switchOf("test-first"));
  expect(await screen.findByRole("button", { name: "닫기" })).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent(notice);

  await userEvent.click(screen.getByRole("tab", { name: "Claude Code" }));
  expect(screen.queryByRole("button", { name: "닫기" })).toBeNull();
  await userEvent.click(screen.getByRole("tab", { name: "Codex" }));
  await userEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect(screen.queryByRole("button", { name: "닫기" })).toBeNull();
});

test("a made-up home is marked as test mode", async () => {
  showSwitchable([report({ skills: [skill("a")] })]);
  expect(await screen.findByText("테스트 모드")).toBeVisible();
  expect(screen.getByText(TEST_HOME)).toBeVisible();
});

test("the real home says that switches change the real settings", async () => {
  const sent = showSwitchable([report({ skills: [skill("a")] })], { testHome: null });
  expect(await screen.findByText(/실제 설정 파일이 바로 바뀌어요/)).toBeVisible();
  expect(screen.queryByText("테스트 모드")).toBeNull();
  await userEvent.click(await switchOf("a"));
  expect(await screen.findByText("1개 중 0개 켜짐")).toBeVisible();
  expect(sent).toEqual([{ id: "test/a", on: false }]);
});

test("a settings file that leads out of the home folder says where to", async () => {
  const refuse = { kind: "leads-outside", target: "/elsewhere/settings" } as const;
  showSwitchable([report({ skills: [skill("a")] })], { refuse });
  await userEvent.click(await switchOf("a"));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("~/settings");
  expect(alert).toHaveTextContent("홈 폴더 밖으로 연결되어 있어서 쓰지 않았어요");
  expect(alert).toHaveTextContent("/elsewhere/settings");
});

const lastBackup = "2026-06-15T12:00:00.000000Z";
const restoreLast = () => screen.findByRole("button", { name: "최근 백업으로 되돌리기" });

test("restoring asks first, then sends only the name of the tool", async () => {
  const off = skill("a", { state: "off" });
  const sent = showSwitchable([report({ skills: [off], lastBackup })]);
  expect(await screen.findByText(/^가장 최근 백업: 2026\. 6\. 1/)).toBeVisible();

  // A double click only asks, and Escape and the first button take it back.
  await userEvent.dblClick(await restoreLast());
  const cancel = screen.getByRole("button", { name: "취소" });
  expect(cancel).toHaveFocus();
  expect(cancel).toHaveAccessibleDescription(/~\/settings 전체를 2026.*지금 파일은 먼저 백업해요/);
  await userEvent.keyboard("{Escape}");
  expect(await restoreLast()).toHaveFocus();
  await userEvent.click(await restoreLast());
  await userEvent.click(screen.getByRole("button", { name: "취소" }));
  expect(sent).toEqual([]);

  await userEvent.click(await restoreLast());
  await userEvent.click(screen.getByRole("button", { name: "되돌리기" }));
  expect(sent).toEqual([{ tool: "claude-code" }]);
  await waitFor(async () => expect(await switchOf("a")).toBeChecked());
  expect(await restoreLast()).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("설정 파일을 되돌렸어요");
  expect(screen.queryByText(/재시작/)).toBeNull();
});

test("restoring the settings of Codex asks to restart Codex", async () => {
  showSwitchable([report({}), report({ tool: "codex", lastBackup })]);
  await userEvent.click(await screen.findByRole("tab", { name: "Codex" }));
  await userEvent.click(await restoreLast());
  await userEvent.click(screen.getByRole("button", { name: "되돌리기" }));
  const status = screen.getByRole("status");
  await waitFor(() => expect(status).toHaveTextContent("Codex를 재시작해야 적용돼요."));
  expect(status).toHaveTextContent("설정 파일을 되돌렸어요");
});

test("a failed restore says so and why", async () => {
  const refuse = { kind: "changed-meanwhile" } as const;
  showSwitchable([report({ skills: [skill("a")], lastBackup })], { refuse });
  await userEvent.click(await restoreLast());
  await userEvent.click(screen.getByRole("button", { name: "되돌리기" }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("설정 파일을 되돌리지 못했어요. 지금 파일은 그대로예요.");
  expect(screen.queryByText(/설정 파일을 되돌렸어요/)).toBeNull();
});

test("without a backup, or with broken settings, there is nothing to restore", async () => {
  const configError = { file: "~/config.toml", position: null, message: "broken" };
  showSwitchable([
    report({}),
    report({ tool: "codex", lastBackup, configError }),
    report({ tool: "antigravity", installed: false }),
  ]);
  expect(await screen.findByText(/되돌릴 백업이 아직 없어요/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "최근 백업으로 되돌리기" })).toBeNull();
  await userEvent.click(screen.getByRole("tab", { name: "Codex" }));
  expect(screen.getByText(/백업 폴더의 파일을 직접 복사하세요/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "최근 백업으로 되돌리기" })).toBeNull();
  expect(screen.getByRole("button", { name: "백업 폴더 열기" })).toBeVisible();
  await userEvent.click(screen.getByRole("tab", { name: /Antigravity/ }));
  expect(screen.queryByRole("button", { name: "백업 폴더 열기" })).toBeNull();
});

test("Antigravity says above the list what its switches do", async () => {
  show({});
  await userEvent.click(await screen.findByRole("tab", { name: "Antigravity" }));
  const note = screen.getByText(/CLI와 앱에서 꺼지는 것을 확인했고, VS Code 확장은 아직/);
  expect(note).toBeVisible();
  expect(note).toHaveTextContent("이름이 같은 프로젝트 스킬도 함께 숨겨져요");
});

test("a switch has no tooltip that could cover the next switch", async () => {
  show({});
  await userEvent.click(await screen.findByRole("tab", { name: "Antigravity" }));
  await userEvent.hover(await switchOf("paint"));
  (await switchOf("paint")).focus();
  expect(document.querySelector("[role=tooltip]")).toBeNull();
});

test("the explanation of a lock stays left of all switches", async () => {
  // jsdom has no layout, so the state column gets its place here.
  const place = vi.spyOn(Element.prototype, "getBoundingClientRect");
  place.mockImplementation(function (this: Element) {
    return new DOMRect(this.matches("[data-state-column]") ? 700 : 850, 100, 24, 24);
  });
  show({ skills: [skill("pdf", { source: "account", readOnly: "account" }), skill("next")] });
  await userEvent.hover(await screen.findByRole("button", { name: "읽기 전용" }));
  const tip = await screen.findByRole("tooltip");
  expect(window.innerWidth - parseFloat(tip.style.right)).toBeLessThan(700);
  place.mockRestore();
});

/** Everything around and above the list that could push it down. */
const layout = () => {
  const panel = screen.getByRole("tabpanel");
  const above = [];
  for (let node: Element = panel; node !== document.body; node = node.parentElement!) {
    for (let next = node.previousElementSibling; next; next = next.previousElementSibling) {
      above.push(next.tagName);
    }
  }
  return { above, inside: panel.childElementCount, rows: within(panel).getAllByRole("listitem") };
};

test("notices never move the list", async () => {
  const refuse = { kind: "read-only" } as const;
  showSwitchable([report({ skills: [skill("a"), skill("b")] })], { refuse });
  await switchOf("a");
  const before = layout();
  await userEvent.click(await switchOf("a"));
  const alert = await screen.findByRole("alert");
  expect(layout()).toEqual(before);
  // It lies on top of the list instead of taking up space.
  expect(alert.parentElement).toHaveClass("absolute", "bottom-3");
  await userEvent.click(within(alert).getByRole("button", { name: "닫기" }));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(layout()).toEqual(before);
});

test("the restart notice does not move the list either", async () => {
  showSwitchable([report({}), report({ tool: "codex", skills: [skill("a"), skill("b")] })]);
  await userEvent.click(await screen.findByRole("tab", { name: "Codex" }));
  const before = layout();
  await userEvent.click(await switchOf("a"));
  const close = await screen.findByRole("button", { name: "닫기" });
  expect(layout()).toEqual(before);
  expect(close.closest(".absolute")).toHaveClass("bottom-3");
});

test("a failure is shown only with its own tool, until it is closed", async () => {
  const refuse = { kind: "other-rule" } as const;
  const tools = [
    report({ tool: "antigravity", settingsFile: "~/skills.json", skills: [skill("paint")] }),
    report({ tool: "codex", settingsFile: "~/config.toml", skills: [skill("tidy")] }),
  ];
  showSwitchable([report({}), ...tools], { refuse });
  await userEvent.click(await screen.findByRole("tab", { name: "Antigravity" }));
  await userEvent.click(await switchOf("paint"));
  expect(await screen.findByRole("alert")).toHaveTextContent("~/skills.json");

  await userEvent.click(screen.getByRole("tab", { name: "Codex" }));
  expect(screen.queryByRole("alert")).toBeNull();
  await userEvent.click(await switchOf("tidy"));
  expect(await screen.findByRole("alert")).toHaveTextContent("~/config.toml");

  // The one of the other tool is still there, and closing it leaves this one.
  await userEvent.click(screen.getByRole("tab", { name: "Antigravity" }));
  expect(screen.getByRole("alert")).toHaveTextContent("~/skills.json");
  await userEvent.click(screen.getByRole("button", { name: "닫기" }));
  expect(screen.queryByRole("alert")).toBeNull();
  await userEvent.click(screen.getByRole("tab", { name: "Codex" }));
  expect(screen.getByRole("alert")).toHaveTextContent("~/config.toml");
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

test("the file buttons name the tool and never send a path", async () => {
  const sent: unknown[] = [];
  mockIPC((command, payload) => {
    if (command === "reveal_settings" || command === "open_backups") {
      sent.push(payload);
      throw new Error("no file manager");
    }
    if (command === "os_language") return "ko-KR";
    const configError = { file: "~/.claude/settings.json", position: null, message: "denied" };
    return { testHome: null, tools: [report({ configError }), ...otherTools] };
  });
  render(<App />);
  await userEvent.click(await screen.findByRole("button", { name: "파일 위치 열기" }));
  expect(sent).toEqual([{ tool: "claude-code" }]);
  expect(await screen.findByText("파일 위치를 열지 못했어요.")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "백업 폴더 열기" }));
  expect(sent[1]).toEqual({ tool: "claude-code" });
  expect(await screen.findByText("백업 폴더를 열지 못했어요.")).toBeVisible();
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
