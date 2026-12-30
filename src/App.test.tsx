import { mockIPC } from "@tauri-apps/api/mocks";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import { App } from "./App";
import {
  list,
  overview,
  page,
  report,
  row,
  select,
  show,
  showSwitchable,
  skill,
  switchOf,
  TEST_HOME,
} from "./test-app";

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
  expect(await switchOf("b")).toHaveAccessibleDescription("부분 켜짐");
  expect(await switchOf("c")).not.toBeChecked();
});

test("only skills that can be changed have a switch instead of words", async () => {
  show({ skills: [skill("mine"), skill("pdf", { source: "account", readOnly: "account" })] });
  const mine = within(await row("mine"));
  expect(mine.getByRole("switch")).toBeChecked();
  expect(mine.queryByText("읽기 전용")).toBeNull();
  const pdf = within(await row("pdf"));
  expect(pdf.queryByRole("switch")).toBeNull();
  expect(pdf.getByText("켜짐")).toBeVisible();
  expect(pdf.getByText("읽기 전용")).toBeInTheDocument();
  await select("pdf");
  expect(page().queryByRole("switch")).toBeNull();
  expect(page().getByText("읽기 전용")).toBeVisible();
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
  // The one on the page is the same switch.
  await userEvent.dblClick(page().getByRole("switch", { name: "a Claude Code" }));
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
  const refuse = { kind: "other-rule", file: "~/rules", rule: "off = true" } as const;
  showSwitchable([report({ skills: [skill("a")] })], { refuse, until });
  await userEvent.click(await switchOf("a"));
  expect(await switchOf("a")).not.toBeChecked();
  answer();
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("a 스킬을 바꾸지 못해서 원래대로 되돌렸어요.");
  // The rule can be in another file than the switch.
  expect(alert).toHaveTextContent("직접 적은 다른 규칙 때문에 켜지지 않아요. ~/rules 파일에서");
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
  expect(screen.queryByText("실제 설정")).toBeNull();
  for (const tab of screen.getAllByRole("tab")) {
    await userEvent.click(tab);
    expect(screen.getByText("테스트 모드")).toBeVisible();
  }
});

test("the two modes and what is selected do not look like the rest", async () => {
  const skills = [skill("a"), skill("b", { state: "off" })];
  showSwitchable([report({ skills })]);
  // The bar, because the background alone is too faint.
  const bar = "before:bg-on";
  expect(await row("a")).toHaveClass(bar);
  expect(await row("b")).not.toHaveClass(bar);
  expect(screen.getByRole("tab", { name: "Claude Code" })).toHaveClass(bar);
  expect(screen.getByRole("tab", { name: "전체" })).not.toHaveClass(bar);
  // Skills that are off are paler.
  const title = async (name: string) => (await list()).getByText(name).parentElement;
  expect(await title("a")).not.toHaveClass("text-off");
  expect(await title("b")).toHaveClass("text-off");

  // The box says all of it at once, the line only that the settings are real.
  expect(screen.getByText("테스트 모드").parentElement).toHaveTextContent(TEST_HOME);
  cleanup();
  showSwitchable([report({ skills })], { testHome: null });
  await switchOf("a");
  expect(screen.getByRole("button", { name: "실제 설정" })).not.toHaveClass("border");
});

test("the real home says that switches change the real settings", async () => {
  const sent = showSwitchable([report({ skills: [skill("a")] })], { testHome: null });
  const mode = await screen.findByRole("button", { name: "실제 설정" });
  expect(screen.queryByText("테스트 모드")).toBeNull();
  // The details are for whoever points at it or gets there with the keyboard.
  const help = screen.getByText(/실제 설정 파일이 바로 바뀌어요/);
  expect(help).not.toBeVisible();
  expect(mode).toHaveAccessibleDescription(help.textContent!);
  await userEvent.hover(mode);
  expect(screen.getByRole("tooltip")).toBeVisible();
  await userEvent.unhover(mode);
  expect(help).not.toBeVisible();
  // Escape closes it wherever the focus is.
  await userEvent.hover(mode);
  await userEvent.keyboard("{Escape}");
  expect(help).not.toBeVisible();
  await userEvent.unhover(mode);

  act(() => mode.focus());
  expect(help).toBeVisible();
  // A mouse that only passes does not close it for the keyboard.
  await userEvent.hover(mode);
  await userEvent.unhover(mode);
  expect(help).toBeVisible();
  await userEvent.keyboard("{Escape}");
  expect(help).not.toBeVisible();
  // It lies between the tabs, but is none of them.
  await userEvent.keyboard("{ArrowDown}{End}");
  expect(mode).toHaveFocus();
  act(() => mode.blur());
  act(() => mode.focus());
  expect(help).toBeVisible();
  act(() => mode.blur());
  expect(help).not.toBeVisible();
  // On a Mac a click does not move the focus by itself.
  mode.addEventListener("mousedown", (event) => event.preventDefault());
  await userEvent.click(mode);
  await userEvent.unhover(mode);
  expect(help).toBeVisible();
  await userEvent.click(await switchOf("a"));
  expect(help).not.toBeVisible();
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

const lastBackup = { time: "2026-06-15T12:00:00.000000Z", files: ["~/settings"] };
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
  const restore = screen.getByRole("button", { name: "되돌리기" });
  // The second click of a double click that began on the button before is no answer.
  fireEvent.click(restore, { detail: 2 });
  fireEvent.click(screen.getByRole("button", { name: "취소" }), { detail: 2 });
  expect(sent).toEqual([]);
  await userEvent.click(restore);
  expect(sent).toEqual([{ tool: "claude-code" }]);
  await waitFor(async () => expect(await switchOf("a")).toBeChecked());
  expect(await restoreLast()).toHaveFocus();
  expect(screen.getByRole("status")).toHaveTextContent("설정 파일을 되돌렸어요");
  expect(page().getByText(/^설정 파일을 되돌렸어요/)).toBeVisible();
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
  const configErrors = [{ file: "~/config.toml", position: null, message: "broken" }];
  showSwitchable([
    report({}),
    report({ tool: "codex", configErrors }),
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

test("Antigravity says what its switches do", async () => {
  show({});
  await userEvent.click(await screen.findByRole("tab", { name: "Antigravity" }));
  const note = screen.getByText(/CLI와 앱에서 꺼지는 것을 확인했고, VS Code 확장은 아직/);
  expect(note).toBeVisible();
  expect(note).toHaveTextContent("이름이 같은 프로젝트 스킬도 함께 숨겨져요");
});

/** Everything that could push the lines of the list or the switches of the page around. */
const layout = async () => {
  const before = (node: Element) => {
    const tags = [];
    for (let at = node; at !== document.body; at = at.parentElement!) {
      for (let next = at.previousElementSibling; next; next = next.previousElementSibling) {
        tags.push(next.tagName);
      }
    }
    return tags.join();
  };
  const pageSwitch = page().getAllByRole("switch")[0];
  return [...(await list()).getAllByRole("listitem"), pageSwitch].map(before);
};

test("notices never move the list or the page", async () => {
  const refuse = { kind: "read-only" } as const;
  showSwitchable([report({ skills: [skill("a"), skill("b")] })], { refuse });
  await switchOf("a");
  const before = await layout();
  await userEvent.click(await switchOf("a"));
  const alert = await screen.findByRole("alert");
  expect(await layout()).toEqual(before);
  // It lies on top of the page instead of taking up space.
  expect(alert.parentElement).toHaveClass("absolute", "bottom-0");
  await userEvent.click(within(alert).getByRole("button", { name: "닫기" }));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(await layout()).toEqual(before);
});

test("the restart notice does not move them either", async () => {
  showSwitchable([report({}), report({ tool: "codex", skills: [skill("a"), skill("b")] })]);
  await userEvent.click(await screen.findByRole("tab", { name: "Codex" }));
  const before = await layout();
  await userEvent.click(await switchOf("a"));
  const close = await screen.findByRole("button", { name: "닫기" });
  expect(await layout()).toEqual(before);
  expect(close.closest(".absolute")).toHaveClass("bottom-0");
});

test("a settings file that turns out to be broken is reported below the page", async () => {
  const configError = { file: "~/settings", position: null, message: "broken" };
  let tools = [report({ skills: [skill("a"), skill("b")] })];
  mockIPC((command) => {
    if (command === "os_language") return "ko-KR";
    if (command === "set_enabled") {
      tools = [{ ...tools[0], configErrors: [configError] }];
      throw { kind: "broken-settings", ...configError };
    }
    return overview(tools);
  });
  render(<App initialView="claude-code" />);
  await switchOf("a");
  const before = await layout();
  await userEvent.click(await switchOf("a"));
  expect(await screen.findByText(/켜짐 여부를 알 수 없어요/)).toBeVisible();
  expect(await layout()).toEqual(before);
});

test("a failure is shown only with its own tool, until it is closed", async () => {
  const refuse = { kind: "changed-meanwhile" } as const;
  const tools = [
    report({ tool: "antigravity", settingsFiles: { skills: "~/skills.json", plugins: "" }, skills: [skill("paint")] }),
    report({ tool: "codex", settingsFiles: { skills: "~/config.toml", plugins: "" }, skills: [skill("tidy")] }),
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
    configErrors: [
      {
        file: "~/.claude/settings.json",
        position: { line: 1, column: 45 },
        message: "expected `,` at line 1",
      },
    ],
  });
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent("~/.claude/settings.json");
  expect(alert).toHaveTextContent("1번째 줄 45번째 글자 근처");
  // The English original is there, but folded.
  expect(within(alert).getByText("expected `,` at line 1")).not.toBeVisible();
  // In the list and in the tabs.
  expect(screen.getAllByText("스킬 1개")).not.toHaveLength(0);
  expect(screen.getByRole("tab", { name: "전체" })).toHaveAccessibleDescription("스킬 2개");
  expect(screen.queryByText(/개 켜짐/)).toBeNull();
});

test("a missing tool is shown as not installed, not as an error", async () => {
  show({});
  await userEvent.click(await screen.findByRole("tab", { name: /Codex/ }));
  expect(screen.getByRole("tabpanel")).toHaveTextContent("설치되지 않음");
  expect(screen.queryByRole("alert")).toBeNull();
  // The text says to refresh, so that has to be possible.
  expect(screen.getByRole("button", { name: "새로고침" })).toBeVisible();
});

test("only Claude Code shows the note about project settings", async () => {
  show({});
  expect(await screen.findByText(/프로젝트 설정이 이 전역 설정보다 우선/)).toBeVisible();
  await userEvent.click(screen.getByRole("tab", { name: "Antigravity" }));
  expect(screen.queryByText(/프로젝트 설정이/)).toBeNull();
});

test("the settings lie below everything else on the left, but are one of the tabs", async () => {
  show({});
  const settings = await screen.findByRole("tab", { name: "설정" });
  const before = (element: HTMLElement) =>
    element.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING;
  expect(before(screen.getByRole("tab", { name: "Codex" }))).toBeTruthy();
  expect(before(screen.getByText("테스트 모드"))).toBeTruthy();
  expect(screen.getByRole("tablist")).toHaveAttribute("aria-owns", settings.id);
});

test("arrow keys move between the tabs", async () => {
  show({});
  await userEvent.click(await screen.findByRole("tab", { name: "Claude Code" }));
  await userEvent.keyboard("{ArrowDown}");
  expect(screen.getByRole("tab", { name: "Codex" })).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}");
  const antigravity = screen.getByRole("tab", { name: "Antigravity" });
  expect(antigravity).toHaveFocus();
  expect(antigravity).toHaveAttribute("aria-selected", "true");
  expect(await row("paint")).toBeVisible();
  await userEvent.keyboard("{Home}{ArrowUp}");
  expect(screen.getByRole("tab", { name: "설정" })).toHaveFocus();
  // In a narrow window the tabs lie side by side.
  await userEvent.keyboard("{ArrowLeft}");
  expect(screen.getByRole("tab", { name: "프리셋" })).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}");
  expect(screen.getByRole("tab", { name: "설정" })).toHaveFocus();
});

test("a read-only skill says why in words", async () => {
  show({ skills: [skill("pdf", { source: "plugin", plugin: "tools", readOnly: "plugin" })] });
  await userEvent.click(await screen.findByRole("button", { name: /플러그인 · tools/ }));
  await select("pdf");
  expect(page().getByText(/목록에서 tools 플러그인을 통째로/)).toBeVisible();
  expect(page().getByText("플러그인 · tools")).toBeVisible();
});

test("the same name in several places is explained, with all folders", async () => {
  show({ skills: [skill("both", { locations: ["~/one/both", "~/two/both"] })] });
  await select("both");
  expect(page().getByText("같은 이름이 2곳에 있어요. 함께 켜지고 꺼져요.")).toBeVisible();
  expect(page().getByText("~/one/both")).toBeVisible();
  expect(page().getByText("~/two/both")).toBeVisible();
});

test("skills that cannot be switched are not said to switch together", async () => {
  const locations = ["~/one/old", "~/two/old"];
  show({ skills: [skill("old", { locations, readOnly: "other-folder" })] });
  await select("old");
  expect(page().getByText("~/two/old")).toBeVisible();
  expect(page().queryByText(/함께 켜지고 꺼져요/)).toBeNull();
});

test("a skill that is not loaded says what is wrong with it", async () => {
  const changes = { description: null, problem: "missing-description" } as const;
  show({ skills: [skill("silent", { ...changes, state: "not-loaded", readOnly: "not-loaded" })] });
  const silent = within(await row("silent"));
  expect(silent.getByText("SKILL.md에 설명이 없어요.")).toBeVisible();
  expect(silent.getByText("불러오지 않음")).toBeVisible();
  await select("silent");
  expect(page().getByText("SKILL.md에 설명이 없어요.")).toBeVisible();
  // Not said twice.
  expect(page().queryByText("설명이 없어요.")).toBeNull();
});

test("the first skill is open at the start, and a click opens another one", async () => {
  show({ skills: [skill("a"), skill("b")] });
  expect(await screen.findByRole("heading", { name: "a" })).toBeVisible();
  await select("b");
  expect(screen.getByRole("heading", { name: "b" })).toBeVisible();
  expect(within(await row("b")).getByRole("button")).toHaveAttribute("aria-current", "true");
  expect(within(await row("a")).getByRole("button")).not.toHaveAttribute("aria-current");
  expect(page().getByRole("switch", { name: "b Claude Code" })).toBeChecked();
});

test("a skill that was switched on its page stays there", async () => {
  showSwitchable([report({ skills: [skill("a"), skill("z")] })], { view: "all" });
  // Nobody clicked on this line, but its page is open.
  await userEvent.type(await screen.findByRole("searchbox"), "z");
  await userEvent.click(page().getByRole("switch", { name: "z Claude Code" }));
  await userEvent.clear(screen.getByRole("searchbox"));
  expect(screen.getByRole("heading", { name: "z" })).toBeVisible();
  await waitFor(() => expect(page().getByRole("switch")).not.toBeChecked());
});

test("the open skill stays open in another tab, even if it was never clicked", async () => {
  const codex = [skill("a", { id: "codex/a" }), skill("b", { id: "codex/b" })];
  show({});
  mockIPC(() =>
    overview([report({ skills: [skill("b")] }), report({ tool: "codex", skills: codex })]),
  );
  await userEvent.click(await screen.findByRole("button", { name: "새로고침" }));
  expect(await screen.findByRole("heading", { name: "b" })).toBeVisible();
  await userEvent.click(screen.getByRole("tab", { name: "Codex" }));
  expect(screen.getByRole("heading", { name: "b" })).toBeVisible();
});

test("a picked skill that a search or a tab does not show stays the picked one", async () => {
  const codex = [skill("one", { id: "codex/one" })];
  showSwitchable([
    report({ skills: [skill("one"), skill("two")] }),
    report({ tool: "codex", skills: codex }),
  ]);
  await select("two");
  await userEvent.type(screen.getByRole("searchbox"), "one");
  expect(screen.getByRole("heading", { name: "one" })).toBeVisible();
  await userEvent.click(screen.getByRole("tab", { name: "Codex" }));
  await userEvent.click(screen.getByRole("tab", { name: "Claude Code" }));
  await userEvent.clear(screen.getByRole("searchbox"));
  expect(screen.getByRole("heading", { name: "two" })).toBeVisible();
});

test("a new skill does not take the place of the one that is being switched", async () => {
  let skills = [skill("b"), skill("c")];
  mockIPC((command) => {
    if (command === "os_language") return "ko-KR";
    if (command === "set_enabled") skills = [skill("a"), skill("b", { state: "off" }), skill("c")];
    return overview([report({ skills })]);
  });
  render(<App initialView="claude-code" />);
  await switchOf("b");
  await userEvent.click(page().getByRole("switch", { name: "b Claude Code" }));
  expect(await row("a")).toBeVisible();
  expect(page().getByRole("switch", { name: "b Claude Code" })).not.toBeChecked();
});

test("skills of one tool with the same name can be told apart in the list", async () => {
  const sent = showSwitchable([
    report({
      skills: [
        skill("one", { name: "review", locations: ["~/skills/one"] }),
        skill("two", { name: "review", locations: ["~/skills/two"] }),
        skill("three", { name: "review", source: "shared" }),
        skill("other"),
      ],
    }),
  ]);
  await userEvent.click(await switchOf("review ~/skills/two"));
  expect(sent).toEqual([{ id: "test/two", on: false }]);
  expect(await switchOf("review ~/skills/one")).toBeChecked();
  expect(await switchOf("review 공유")).toBeChecked();
  expect(within(await row("other")).queryByText(/개인|~/)).toBeNull();
});

test("the keyboard stays in the list when a button goes away", async () => {
  showSwitchable([
    report({}),
    report({ tool: "codex", skills: [skill("a"), skill("b")] }),
    report({ tool: "antigravity", installed: false }),
  ]);
  await userEvent.click(await screen.findByRole("tab", { name: "Codex" }));
  await select("b");
  await userEvent.click(await switchOf("b"));
  (await screen.findByRole("button", { name: "닫기" })).focus();
  await userEvent.keyboard("{Enter}");
  expect(within(await row("b")).getByRole("button")).toHaveFocus();

  await userEvent.click(screen.getByRole("tab", { name: "Antigravity" }));
  screen.getByRole("button", { name: "설정에서 폴더 고르기" }).focus();
  await userEvent.keyboard("{Enter}");
  expect((await list()).getByRole("button", { name: /^Antigravity/ })).toHaveFocus();
});

test("a refresh that fails says so and keeps the list, and only one runs at a time", async () => {
  let fail = () => {};
  let asked = 0;
  mockIPC((command) => {
    if (command === "os_language") return "ko-KR";
    asked += 1;
    if (asked === 1) return overview([report({ skills: [skill("a")] })]);
    return new Promise((_, reject) => (fail = () => reject("no home folder")));
  });
  render(<App initialView="claude-code" />);
  await switchOf("a");
  await userEvent.dblClick(screen.getByRole("button", { name: "새로고침" }));
  expect(asked).toBe(2);
  fail();
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /목록을 불러오지 못했어요.*no home folder/,
  );
  expect(await switchOf("a")).toBeChecked();
});

test("both switches of a skill are the same one", async () => {
  const sent = showSwitchable([report({ skills: [skill("a")] })]);
  await switchOf("a");
  await userEvent.click(page().getByRole("switch", { name: "a Claude Code" }));
  expect(await switchOf("a")).not.toBeChecked();
  await userEvent.click(await switchOf("a"));
  expect(page().getByRole("switch", { name: "a Claude Code" })).toBeChecked();
  expect(sent).toHaveLength(2);
});

test("arrow keys go through the list, and Tab goes from a line to its switches", async () => {
  show({
    skills: [skill("a"), skill("b"), skill("pdf", { source: "account", readOnly: "account" })],
  });
  await select("a");
  await userEvent.keyboard("{ArrowDown}");
  expect(within(await row("b")).getByRole("button")).toHaveFocus();
  expect(screen.getByRole("heading", { name: "b" })).toBeVisible();
  await userEvent.tab();
  expect(await switchOf("b")).toHaveFocus();
  await userEvent.tab();
  // The heading of the next category, and then the page.
  expect(screen.getByRole("button", { name: /claude.ai 계정 스킬/ })).toHaveFocus();
  await userEvent.tab();
  expect(page().getByRole("button", { name: "고정" })).toHaveFocus();
  await userEvent.tab();
  expect(page().getByRole("switch", { name: "b Claude Code" })).toHaveFocus();

  await select("b");
  await userEvent.keyboard("{End}");
  expect(screen.getByRole("heading", { name: "pdf" })).toBeVisible();
  // Headings are on the way, but reaching one does not fold it.
  await userEvent.keyboard("{Home}");
  const own = screen.getByRole("button", { name: /직접 추가한 스킬/ });
  expect(own).toHaveFocus();
  expect(own).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("heading", { name: "pdf" })).toBeVisible();
});

test("categories can be folded, and a search looks into them", async () => {
  show({ skills: [skill("mine"), skill("slides", { source: "anthropic", readOnly: "account" })] });
  const heading = await screen.findByRole("button", { name: /Anthropic 제공 스킬 *1개/ });
  await userEvent.click(heading);
  expect(heading).toHaveAttribute("aria-expanded", "false");
  expect((await list()).queryByText("slides")).toBeNull();
  // Still counted, and folded in the other tabs as well.
  expect(screen.getByText("2개 중 2개 켜짐")).toBeVisible();
  await userEvent.click(screen.getByRole("tab", { name: "전체" }));
  expect((await list()).queryByText("slides")).toBeNull();

  await userEvent.type(screen.getByRole("searchbox"), "slides");
  expect(await row("slides")).toBeVisible();
  expect((await list()).queryByText("mine")).toBeNull();
  await userEvent.clear(screen.getByRole("searchbox"));
  expect((await list()).queryByText("slides")).toBeNull();
});

test("switching a skill leaves it where it is", async () => {
  showSwitchable([report({ skills: ["a", "b", "c"].map((name) => skill(name)) })]);
  await userEvent.click(await switchOf("b"));
  await waitFor(async () => expect(await switchOf("b")).not.toBeChecked());
  const names = (await list())
    .getAllByRole("switch")
    .map((item) => item.closest("li")!.textContent);
  expect(names.map((name) => name![0]).join("")).toBe("abc");
});

test("text from a skill is never treated as markup", async () => {
  const description = "<img src=x onerror=alert(1)>";
  show({ skills: [skill("<b>bold</b>", { description })] });
  expect(await screen.findByRole("heading", { name: "<b>bold</b>" })).toBeVisible();
  expect(page().getByText(description)).toBeVisible();
  // The only pictures are the logos in the tabs.
  const markup = [...document.querySelectorAll("img, b")];
  expect(markup.filter((element) => !element.closest('[role="tab"]'))).toEqual([]);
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
    return overview([report({ configErrors: [configError] })], { testHome: null });
  });
  render(<App initialView="claude-code" />);
  await userEvent.click(await screen.findByRole("button", { name: "파일 위치 열기" }));
  expect(sent).toEqual([{ tool: "claude-code" }]);
  expect(await screen.findByText("파일 위치를 열지 못했어요.")).toBeVisible();
  await userEvent.click(screen.getByRole("button", { name: "백업 폴더 열기" }));
  expect(sent[1]).toEqual({ tool: "claude-code" });
  expect(await screen.findByText("백업 폴더를 열지 못했어요.")).toBeVisible();
});

test("the filter keeps only the skills that can be changed", async () => {
  show({ skills: [skill("mine"), skill("pdf", { source: "account", readOnly: "account" })] });
  await userEvent.click(await screen.findByRole("checkbox", { name: "변경 가능한 것만 (1)" }));
  expect(await row("mine")).toBeVisible();
  expect((await list()).queryByText("pdf")).toBeNull();
  // The counts still describe the whole tool.
  expect(screen.getByText("2개 중 2개 켜짐")).toBeVisible();
});
