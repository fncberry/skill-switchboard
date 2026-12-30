import { mockIPC } from "@tauri-apps/api/mocks";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import type {
  Halt,
  Overview,
  PresetError,
  Preview,
  ToolId,
  ToolPreview,
  ToolReport,
} from "./api";
import { App } from "./App";
import { list, overview, page, plugin, report, skill } from "./test-app";

const tools = [
  report({
    skills: [skill("tidy"), skill("theirs", { readOnly: "account" })],
    plugins: [plugin("tools")],
  }),
  report({ tool: "codex", skills: [skill("tidy")] }),
  report({ tool: "antigravity", skills: [skill("paint")] }),
];

const item = (name: string, plugin = false) => ({ id: name, name, plugin });

const change = (changes: Partial<ToolPreview>): ToolPreview => ({
  tool: "claude-code",
  installed: true,
  readable: true,
  turnOn: [],
  turnOff: [],
  added: [],
  missing: [],
  locked: [],
  ...changes,
});

const CHANGES = [
  change({
    turnOn: [item("tidy"), item("tools", true)],
    added: [item("fresh"), item("newer")],
    missing: [item("old")],
  }),
  change({ tool: "codex", turnOff: [item("tidy")] }),
  change({ tool: "antigravity", locked: [item("waiting", true)] }),
];

const halt = (changes: Partial<Halt>): Halt => ({
  at: { tool: "antigravity", file: "~/skills.json" },
  item: null,
  error: { kind: "changed-meanwhile" },
  written: [],
  left: [{ tool: "codex", file: "~/config.toml" }],
  ...changes,
});

interface Answers {
  reports?: ToolReport[];
  presets?: Partial<Overview["presets"]>;
  names?: string[];
  preview?: Partial<Preview>;
  /** What Rust says to anything but a preview. */
  refuse?: PresetError;
  /** Where there is something to undo. Loading a preset makes it so. */
  undoIn?: ToolId[];
}

/** What Rust answers can change while the app is open. */
interface Rust extends Pick<Answers, "preview" | "refuse" | "undoIn"> {
  /** The commands that change something, with what the window sent. */
  sent: unknown[][];
  /** The IDs of the presets it was asked to compare. */
  compared: string[];
  /** It waits for this before it answers this command. */
  held: { command: string; until: Promise<void> } | null;
}

/** Makes Rust wait with one command until the function that comes back is called. */
function hold(rust: Rust, command: string) {
  let go = () => {};
  const until = new Promise<void>((resolve) => {
    go = resolve;
  });
  rust.held = { command, until };
  return () => {
    rust.held = null;
    go();
  };
}

/** Shows the tab with the presets. Keeps the presets like Rust does. */
async function open({ reports = tools, names = [], presets, ...answers }: Answers = {}) {
  const rust: Rust = { sent: [], compared: [], held: null, ...answers };
  let saved = names.map((name) => ({ id: `id of ${name}`, name, tools: [reports[0].tool], size: 2 }));
  mockIPC(async (command, payload) => {
    if (command === "os_language") return "ko-KR";
    const { id, name, tools } = payload as { id: string; name: string; tools: [] };
    if (command === "preview_preset") rust.compared.push(id);
    else if (command !== "list_tools") rust.sent.push([command, payload]);
    if (rust.held?.command === command) await rust.held.until;
    if (command === "preview_preset") return { id, tools: CHANGES, problem: null, ...rust.preview };
    if (command !== "list_tools" && rust.refuse) {
      if (rust.refuse.kind === "gone") saved = saved.filter((one) => one.id !== id);
      throw rust.refuse;
    }
    if (command === "save_preset") saved = [...saved, { id: `id of ${name}`, name, tools, size: 3 }];
    if (command === "rename_preset")
      saved = saved.map((one) => (one.id === id ? { ...one, name } : one));
    if (command === "delete_preset") saved = saved.filter((one) => one.id !== id);
    if (command === "load_preset") rust.preview = { tools: [change({})] };
    if (command === "load_preset") rust.undoIn = ["claude-code", "codex"];
    if (command === "undo_preset") rust.undoIn = [];
    return overview(reports, {
      presets: { list: saved, error: null, ...presets },
      canUndoPresetIn: rust.undoIn ?? [],
    });
  });
  render(<App />);
  await userEvent.click(await screen.findByRole("tab", { name: "프리셋" }));
  return rust;
}

/** The same, for what needs only the commands. */
const show = async (answers?: Answers) => (await open(answers)).sent;

const click = async (name: string) =>
  userEvent.click(await page().findByRole("button", { name }));

/** Goes to another preset. */
const pick = async (name: string) =>
  userEvent.click((await list()).getByRole("button", { name: new RegExp(`^${name}`) }));

/** Loads the preset on the page. */
const loadIt = async () => {
  await partOf("Codex");
  await click("불러오기");
  await click("불러오기");
};

const UNDO = "불러오기 전으로 되돌리기";

const said = () => screen.getByRole("status");

/** What is said in one tool of the preview. */
const partOf = async (tool: string) =>
  (await page().findByRole("heading", { name: new RegExp(`^${tool}`) })).closest("section")!;

test("saving starts with all installed tools and says how much can be saved", async () => {
  const sent = await show({ reports: [tools[0], report({ tool: "codex", installed: false }), tools[2]] });
  const boxes = page().getAllByRole("checkbox");
  // Of the three in Claude Code, one cannot be switched here.
  expect(boxes[0]).toHaveAccessibleName("Claude Code 스킬 1 · 플러그인 1");
  expect(boxes[1]).toHaveAccessibleName("Antigravity 스킬 1 · 플러그인 0");
  expect(boxes).toHaveLength(2);
  boxes.forEach((box) => expect(box).toBeChecked());

  await userEvent.click(boxes[1]);
  await userEvent.type(page().getByRole("textbox", { name: "이름" }), "회의{Enter}");
  expect(sent).toEqual([["save_preset", { name: "회의", tools: ["claude-code"] }]]);
  // The page of the new preset comes next.
  expect(await page().findByRole("heading", { name: "회의" })).toBeVisible();
  expect((await list()).getByRole("button", { name: /^회의/ })).toHaveAttribute("aria-current");
  expect(screen.getByRole("tab", { name: "프리셋" })).toHaveAccessibleDescription("1개 저장됨");
  expect(said()).toHaveTextContent("프리셋을 저장했어요.");
});

test("a tool whose settings cannot be read is not saved", async () => {
  const error = { file: "~/config.toml", position: null, message: "broken" };
  const sent = await show({ reports: [tools[0], report({ tool: "codex", configErrors: [error] })] });
  const codex = page().getByRole("checkbox", { name: /^Codex 설정 파일을 읽을 수 없어요/ });
  expect(codex).toBeDisabled();
  expect(codex).not.toBeChecked();
  await userEvent.type(page().getByRole("textbox"), "a");
  await click("저장");
  expect(sent).toEqual([["save_preset", { name: "a", tools: ["claude-code"] }]]);
});

test.each<[PresetError, RegExp]>([
  [{ kind: "same-name" }, /이름이 같은 프리셋이 있어요/],
  [{ kind: "no-name" }, /이름을 입력하세요/],
  [{ kind: "no-tools" }, /하나 이상 고르세요/],
  [
    { kind: "failed", error: { kind: "failed", file: "~/presets.json", message: "Disk full" } },
    /저장하지 못했어요. ~\/presets.json Disk full/,
  ],
])("a preset that cannot be saved says why: %o", async (refuse, reason) => {
  await show({ refuse });
  await userEvent.type(page().getByRole("textbox"), "내 것");
  await click("저장");
  expect(await page().findByRole("alert")).toHaveTextContent(reason);
  // Nothing has to be typed again.
  expect(page().getByRole("textbox")).toHaveValue("내 것");
});

test("the page says for each tool what loading would do", async () => {
  await show({ names: ["업무"] });
  const claude = await partOf("Claude Code");
  expect(claude).toHaveTextContent("켜지는 것 2tidy, tools (플러그인)");
  expect(claude).toHaveTextContent("지금 없어서 건너뛰는 것 1old");
  expect(claude).toHaveTextContent("프리셋에 없어서 그대로 두는 것 2fresh, newer");
  expect(claude).not.toHaveTextContent("꺼지는 것");
  const antigravity = await partOf("Antigravity");
  expect(antigravity).toHaveTextContent("바뀌는 것이 없어요.");
  expect(antigravity).toHaveTextContent("지금 바꿀 수 없어서 건너뛰는 것 1waiting (플러그인)");
  expect(await partOf("Codex")).toHaveTextContent("꺼지는 것 1tidy");
  expect(page().getByText(/^불러오면/)).toHaveTextContent(
    "불러오면 2개가 켜지고 1개가 꺼져요. 지금 없는 것 1개는 건너뛰어요. 지금 바꿀 수 없는 것 1개는 건너뛰어요. 프리셋에 없는 것 2개는 그대로 둬요.",
  );
});

test.each([
  [change({ added: [item("fresh")] }), "지금 상태와 같아서 바뀔 것이 없어요. 프리셋에 없는 것 1개는 그대로 둬요."],
  // Not the same, because something of the preset is not there.
  [change({ missing: [item("old")] }), "바뀔 것이 없어요. 지금 없는 것 1개는 건너뛰어요."],
])("if nothing would change, it says why", async (tool, words) => {
  await show({ names: ["업무"], preview: { tools: [tool] } });
  expect(await page().findByText(/바뀔 것이 없어요/)).toHaveTextContent(words);
  expect(page().getByRole("button", { name: "불러오기" })).toHaveAttribute("aria-disabled", "true");
});

test("nothing can be loaded before it is compared with the lists of now", async () => {
  const rust = await open({ names: ["업무"] });
  await partOf("Codex");
  await click("지금 상태로 덮어쓰기");
  const go = hold(rust, "preview_preset");
  rust.preview = { tools: [change({ turnOff: [item("tidy")] })] };
  await click("덮어쓰기");
  // The overwriting is done, and the comparison after it is not.
  await waitFor(() => expect(rust.compared).toHaveLength(2));
  await waitFor(() =>
    expect(page().getByRole("button", { name: "삭제" })).toHaveAttribute("aria-disabled", "false"),
  );
  // The old comparison can still be read, but not used.
  await click("불러오기");
  expect(page().queryByRole("button", { name: "취소" })).toBeNull();
  go();
  expect(await page().findByText(/불러오면 0개가 켜지고 1개가 꺼져요/)).toBeVisible();
  await click("불러오기");
  expect(page().getByRole("button", { name: "취소" })).toHaveAccessibleDescription(
    /0개를 켜고 1개를 꺼요/,
  );
});

test("only the preset on the page is compared", async () => {
  const rust = await open({ names: ["업무", "회의", "공부"] });
  await partOf("Codex");
  const go = hold(rust, "preview_preset");
  await pick("회의");
  expect(page().getByText("지금 상태와 비교하는 중이에요.")).toBeVisible();
  await pick("업무");
  await pick("공부");
  go();
  await partOf("Codex");
  expect(rust.compared).toEqual(["id of 업무", "id of 회의", "id of 공부"]);
});

test("a preset is loaded only after a question", async () => {
  const sent = await show({ names: ["업무"] });
  await partOf("Codex");
  await click("불러오기");
  expect(page().getByRole("button", { name: "취소" })).toHaveAccessibleDescription(
    "업무 프리셋을 불러올까요? 2개를 켜고 1개를 꺼요. 지금 설정 파일은 먼저 백업해요.",
  );
  await userEvent.keyboard("{Escape}");
  expect(page().getByRole("button", { name: "불러오기" })).toHaveFocus();
  expect(sent).toEqual([]);

  await click("불러오기");
  await click("불러오기");
  expect(sent).toEqual([["load_preset", { id: "id of 업무" }]]);
  expect(await page().findByText("업무 프리셋을 불러왔어요.")).toBeVisible();
  expect(said()).toHaveTextContent(/^업무 프리셋을 불러왔어요. .*reload-plugins.*Codex를 재시작/);
  // A plugin of Claude Code and a skill of Codex were switched, and nothing of Antigravity.
  expect(page().getByText(/reload-plugins/)).toBeVisible();
  expect(page().getByText(/Codex를 재시작/)).toBeVisible();
  expect(page().queryByText(/새 대화부터/)).toBeNull();
  // Now it is all as in the preset.
  expect(page().getByRole("button", { name: "불러오기" })).toHaveAttribute("aria-disabled", "true");
  await click("불러오기");
  expect(sent).toHaveLength(1);
});

test("a double click does not answer the question", async () => {
  const sent = await show({ names: ["업무"] });
  await partOf("Codex");
  await userEvent.dblClick(page().getByRole("button", { name: "불러오기" }));
  await userEvent.dblClick(page().getByRole("button", { name: "취소" }));
  expect(sent).toEqual([]);
});

test("loading is undone in all tools at once, after a question", async () => {
  const { sent } = await open({ names: ["업무"] });
  await loadIt();
  await click(UNDO);
  const cancel = page().getByRole("button", { name: "취소" });
  expect(cancel).toHaveFocus();
  expect(cancel).toHaveAccessibleDescription(
    "업무 프리셋을 불러오기 전으로 되돌릴까요? 그때 바뀐 설정 파일(Claude Code, Codex)을 한꺼번에 되돌려요. 지금 파일은 먼저 백업해요.",
  );
  await userEvent.keyboard("{Escape}");
  expect(page().getByRole("button", { name: UNDO })).toHaveFocus();
  await userEvent.dblClick(page().getByRole("button", { name: UNDO }));
  await userEvent.dblClick(page().getByRole("button", { name: "취소" }));
  expect(sent).toHaveLength(1);

  await click(UNDO);
  await click("되돌리기");
  // The window does not say which files. Rust knows.
  expect(sent.slice(1)).toEqual([["undo_preset", {}]]);
  const undone = "업무 프리셋을 불러오기 전으로 되돌렸어요 (Claude Code, Codex).";
  expect(await page().findByText(undone)).toBeVisible();
  expect(said()).toHaveTextContent(undone);
  expect(said()).toHaveTextContent(/reload-plugins/);
  expect(page().getByText(/Codex를 재시작/)).toBeVisible();
  expect(page().queryByText("업무 프리셋을 불러왔어요.")).toBeNull();
  expect(page().queryByRole("button", { name: UNDO })).toBeNull();
});

test("if a file was changed since, it says which, and it can be tried again", async () => {
  const rust = await open({ names: ["업무"] });
  await loadIt();
  await page().findByRole("button", { name: UNDO });
  // A switch does not take the way back away. Rust looks at the files.
  await userEvent.click(screen.getByRole("tab", { name: "Claude Code" }));
  await userEvent.click((await list()).getByRole("switch", { name: "tidy" }));
  await userEvent.click(screen.getByRole("tab", { name: "프리셋" }));
  rust.refuse = { kind: "changed-since", files: [{ tool: "claude-code", file: "~/settings" }] };
  await click(UNDO);
  await click("되돌리기");
  const alert = await page().findByRole("alert");
  expect(alert).toHaveTextContent(/되돌리지 않았어요. 바뀐 것은 없어요.불러온 뒤에 바뀐 파일/);
  expect(alert).toHaveTextContent("바뀐 파일이 있어요: Claude Code (~/settings).");
  expect(alert).not.toHaveTextContent(/불러왔어요|재시작/);
  expect(said()).toBeEmptyDOMElement();

  rust.refuse = undefined;
  await click(UNDO);
  await click("되돌리기");
  expect(await page().findByText(/^업무 프리셋을 불러오기 전으로 되돌렸어요/)).toBeVisible();
  expect(page().queryByRole("alert")).toBeNull();
});

test("closing the notice does not hide that nothing was undone", async () => {
  const rust = await open({ names: ["업무"] });
  await loadIt();
  await click(UNDO);
  rust.refuse = { kind: "changed-since", files: [{ tool: "codex", file: "~/config.toml" }] };
  const go = hold(rust, "undo_preset");
  await click("되돌리기");
  await click("닫기");
  expect(page().queryByRole("button", { name: UNDO })).toBeNull();
  go();
  expect(await page().findByRole("alert")).toHaveTextContent("Codex (~/config.toml)");
  expect(page().getByRole("button", { name: UNDO })).toBeVisible();
});

test("a file that cannot be written while undoing is named", async () => {
  const rust = await open({ names: ["업무"] });
  await loadIt();
  await click(UNDO);
  rust.refuse = { kind: "halted", ...halt({}) };
  await click("되돌리기");
  expect(await page().findByRole("alert")).toHaveTextContent(
    /되돌리지 않았어요. 바뀐 것은 없어요.Antigravity: 다른/,
  );

  // The files before it could not be put back either.
  const written = [{ tool: "claude-code" as const, file: "~/settings" }];
  rust.refuse = { kind: "halted", ...halt({ written }) };
  await click(UNDO);
  await click("되돌리기");
  const alert = await page().findByRole("alert");
  expect(alert).toHaveTextContent(/끝까지 되돌리지 못했어요.Antigravity: 다른/);
  expect(alert).toHaveTextContent("바뀜: Claude Code (~/settings)");
  expect(alert).not.toHaveTextContent("바뀐 것은 없어요");
});

/** Every tool can be restored in its own tab. */
async function openWithBackups() {
  const lastBackup = { files: ["~/settings"], time: "2026-01-02T03:04:05Z" };
  const rust = await open({
    reports: tools.map((report) => ({ ...report, lastBackup })),
    names: ["업무"],
  });
  const restore = async (tool: string, left: ToolId[]) => {
    rust.undoIn = left;
    await userEvent.click(screen.getByRole("tab", { name: tool }));
    await click("최근 백업으로 되돌리기");
    await click("되돌리기");
    await userEvent.click(screen.getByRole("tab", { name: "프리셋" }));
  };
  await loadIt();
  await page().findByRole("button", { name: UNDO });
  return restore;
}

test("there is nothing to undo once every tool was restored in its tab", async () => {
  const restore = await openWithBackups();
  await restore("Codex", ["claude-code"]);
  expect(page().getByRole("button", { name: UNDO })).toBeVisible();
  await restore("Claude Code", []);
  expect(page().queryByRole("button", { name: UNDO })).toBeNull();
  expect(page().queryByText("업무 프리셋을 불러왔어요.")).toBeNull();
});

test("nothing more is said about a tool that was restored in its tab", async () => {
  const restore = await openWithBackups();
  await restore("Codex", ["claude-code"]);
  await click(UNDO);
  expect(page().getByText(/그때 바뀐 설정 파일\(Claude Code\)을/)).toBeVisible();
  await click("되돌리기");
  expect(await page().findByText(/되돌렸어요 \(Claude Code\)/)).toBeVisible();
  expect(page().getByText(/reload-plugins/)).toBeVisible();
  // It does not have to be restarted once more.
  expect(page().queryByText(/Codex를 재시작/)).toBeNull();
  expect(said()).not.toHaveTextContent("Codex");
});

test("a preset that is not loaded leaves the way back of the one before", async () => {
  const rust = await open({ names: ["업무", "회의"] });
  await loadIt();
  await page().findByRole("button", { name: UNDO });
  rust.preview = {};
  await pick("회의");
  await partOf("Codex");
  await click(UNDO);
  rust.refuse = { kind: "outdated" };
  const go = hold(rust, "load_preset");
  await click("불러오기");
  await click("불러오기");
  // The open question is gone, and cannot be asked again before the answer.
  expect(page().queryByRole("button", { name: "취소" })).toBeNull();
  expect(page().getByRole("button", { name: UNDO })).toHaveAttribute("aria-disabled", "true");
  await click(UNDO);
  expect(page().queryByRole("button", { name: "취소" })).toBeNull();
  go();
  expect(await page().findByRole("alert")).toHaveTextContent(/회의 프리셋을 불러오지 않았어요/);
  await click(UNDO);
  expect(page().getByText(/^업무 프리셋을 불러오기 전으로 되돌릴까요/)).toBeVisible();
});

test("a problem that is there before says what it is, and nothing can be loaded", async () => {
  const error = { file: "~/config.toml", position: null, message: "broken" };
  const rust = await open({
    names: ["업무"],
    preview: {
      tools: [CHANGES[0], change({ tool: "codex", readable: false })],
      problem: halt({
        at: { tool: "codex", file: "~/config.toml" },
        error: { kind: "broken-settings", ...error },
      }),
    },
  });
  expect(await page().findByRole("alert")).toHaveTextContent(
    /지금은 불러올 수 없어요.Codex: 설정 파일\(~\/config.toml\)을 읽을 수 없어서/,
  );
  expect(await partOf("Codex")).not.toHaveTextContent("바뀌는 것이 없어요");
  await click("불러오기");
  expect(page().queryByRole("button", { name: "취소" })).toBeNull();
  expect(rust.sent).toEqual([]);

  // The user has repaired the file.
  rust.preview = {};
  await click("새로고침");
  expect(await page().findByText(/^불러오면 2개가/)).toBeVisible();
  expect(page().queryByRole("alert")).toBeNull();
});

test("a plugin in the way is named", async () => {
  const problem = halt({
    item: "base",
    error: { kind: "needed-by-plugins", plugins: ["newer"] },
  });
  await show({ names: ["업무"], preview: { problem } });
  expect(await page().findByRole("alert")).toHaveTextContent(
    /Antigravity: base. 프리셋대로 하면 이 플러그인은 꺼지는데, 켜져 있을 다른 플러그인\(newer\)이/,
  );
});

test("if it stops halfway, it says what was changed and what was not", async () => {
  const written = [{ tool: "claude-code" as const, file: "~/settings" }];
  await show({
    names: ["업무"],
    refuse: { kind: "halted", ...halt({ written }) },
    undoIn: ["claude-code"],
  });
  await partOf("Codex");
  await click("불러오기");
  await click("불러오기");
  const alert = await page().findByRole("alert");
  expect(alert).toHaveTextContent(/업무 프리셋을 끝까지 불러오지 못했어요/);
  expect(alert).toHaveTextContent("바뀜: Claude Code (~/settings)");
  expect(alert).toHaveTextContent(
    "그대로임: Antigravity (~/skills.json), Codex (~/config.toml)",
  );
  // Only for what was changed.
  expect(page().getByText(/reload-plugins/)).toBeVisible();
  expect(page().queryByText(/Codex를 재시작/)).toBeNull();
  await click(UNDO);
  expect(page().getByText(/그때 바뀐 설정 파일\(Claude Code\)을 한꺼번에 되돌려요/)).toBeVisible();
});

test.each<[PresetError, RegExp]>([
  [{ kind: "halted", ...halt({}) }, /불러오지 않았어요. 바뀐 것은 없어요.Antigravity: 다른/],
  [{ kind: "outdated" }, /다시 비교한 내용을 확인하고/],
])("if nothing was changed, it says so", async (refuse, reason) => {
  await show({ names: ["업무"], refuse });
  await partOf("Codex");
  await click("불러오기");
  await click("불러오기");
  const alert = await page().findByRole("alert");
  expect(alert).toHaveTextContent(reason);
  expect(alert).not.toHaveTextContent("그대로임");
  expect(page().queryByText(/재시작/)).toBeNull();
  expect(page().queryByRole("button", { name: UNDO })).toBeNull();
});

test("a preset can be renamed", async () => {
  const sent = await show({ names: ["업무", "회의"] });
  await click("이름 바꾸기");
  const field = page().getByRole("textbox", { name: "이름" });
  expect(field).toHaveFocus();
  expect(field).toHaveValue("업무");
  await userEvent.clear(field);
  await userEvent.type(field, "새 업무{Enter}");
  expect(sent).toEqual([["rename_preset", { id: "id of 업무", name: "새 업무" }]]);
  expect(await page().findByRole("heading", { name: "새 업무" })).toBeVisible();
  expect(said()).toHaveTextContent("프리셋의 이름을 바꿨어요.");
});

test("a name that is refused can be changed at once", async () => {
  const rust = await open({ names: ["업무", "회의"], refuse: { kind: "same-name" } });
  await click("이름 바꾸기");
  const field = page().getByRole("textbox", { name: "이름" });
  await userEvent.type(field, "2{Enter}");
  expect(await page().findByRole("alert")).toHaveTextContent(/이름이 같은 프리셋이 있어요/);
  expect(field).toHaveValue("업무2");
  rust.refuse = undefined;
  await userEvent.type(field, "3{Enter}");
  expect(await page().findByRole("heading", { name: "업무23" })).toBeVisible();
  expect(page().queryByRole("alert")).toBeNull();
});

test("the second half of a double click does nothing to what appears below it", async () => {
  const sent = await show({ names: ["업무"] });
  await partOf("Codex");
  // One that began on the "yes" of a question.
  fireEvent.click(page().getByRole("button", { name: "이름 바꾸기" }), { detail: 2 });
  expect(page().queryByRole("textbox")).toBeNull();
  // One that began on the button for the name.
  await click("이름 바꾸기");
  fireEvent.click(page().getByRole("button", { name: "저장" }), { detail: 2 });
  await userEvent.type(page().getByRole("textbox", { name: "이름" }), "2{Enter}");
  expect(await page().findByRole("heading", { name: "업무2" })).toBeVisible();
  expect(sent).toEqual([["rename_preset", { id: "id of 업무", name: "업무2" }]]);
});

test("a preset that is gone meanwhile cannot be renamed, and that is said", async () => {
  await show({ names: ["업무", "회의"], refuse: { kind: "gone" } });
  await click("이름 바꾸기");
  await userEvent.keyboard("2{Enter}");
  expect(await page().findByRole("heading", { name: "회의" })).toBeVisible();
  expect(page().getByRole("alert")).toHaveTextContent(/저장하지 못했어요: 업무/);
});

test("what could not be saved is said on any page, until something else works", async () => {
  const refuse: PresetError = { kind: "same-name" };
  const rust = await open({ names: ["업무", "회의"], refuse });
  await click("이름 바꾸기");
  const go = hold(rust, "rename_preset");
  await userEvent.keyboard("{Enter}");
  await pick("회의");
  go();
  const alert = await page().findByRole("alert");
  expect(alert).toHaveTextContent(/프리셋의 변경을 저장하지 못했어요: 업무/);
  expect(page().getByRole("heading", { name: "회의" })).toBeVisible();

  await click("삭제");
  await click("삭제");
  expect(await page().findByText(/저장하지 못했어요: 회의/)).toBeVisible();
  rust.refuse = undefined;
  await click("지금 상태로 덮어쓰기");
  await click("덮어쓰기");
  expect(page().queryByRole("alert")).toBeNull();
  expect(said()).toHaveTextContent("프리셋을 지금 상태로 덮어썼어요.");
});

test("a preset that is saved late does not take the user away", async () => {
  const rust = await open({ names: ["업무"] });
  await pick("지금 상태 저장");
  await userEvent.type(page().getByRole("textbox"), "새것");
  const go = hold(rust, "save_preset");
  await click("저장");
  await pick("업무");
  go();
  expect(await (await list()).findByRole("button", { name: /^새것/ })).toBeVisible();
  expect(page().getByRole("heading", { name: "업무" })).toBeVisible();
});

test("overwriting and deleting ask first", async () => {
  const sent = await show({ names: ["업무", "회의"] });
  await click("지금 상태로 덮어쓰기");
  expect(page().getByText(/지금 상태\(Claude Code\)로 바꿀까요/)).toBeVisible();
  await click("취소");
  await click("지금 상태로 덮어쓰기");
  await click("덮어쓰기");
  await click("삭제");
  expect(page().getByText(/업무 프리셋을 삭제할까요/)).toBeVisible();
  await click("삭제");
  const id = "id of 업무";
  expect(sent).toEqual([
    ["overwrite_preset", { id }],
    ["delete_preset", { id }],
  ]);
  // The next one takes its place.
  expect(await page().findByRole("heading", { name: "회의" })).toBeVisible();
  expect((await list()).queryByRole("button", { name: /^업무/ })).toBeNull();
});

test("only one button stands out, and deleting only looks dangerous once it asks", async () => {
  await show({ names: ["업무"] });
  const filled = (color: string) =>
    screen
      .getAllByRole("button")
      .filter((button) => button.classList.contains(color))
      .map((button) => button.textContent);
  await partOf("Codex");
  expect(filled("bg-on")).toEqual(["불러오기"]);
  expect(filled("bg-bad")).toEqual([]);

  // What stands out in each question.
  const asks = {
    불러오기: { on: ["불러오기"], bad: [] },
    "지금 상태로 덮어쓰기": { on: [], bad: [] },
    삭제: { on: [], bad: ["삭제"] },
    "이름 바꾸기": { on: ["저장"], bad: [] },
  };
  for (const [name, { on, bad }] of Object.entries(asks)) {
    await click(name);
    expect(filled("bg-on")).toEqual(on);
    expect(filled("bg-bad")).toEqual(bad);
    await click("취소");
  }

  await pick("지금 상태 저장");
  expect(filled("bg-on")).toEqual(["저장"]);
});

test("loading does not stand out while it is not possible", async () => {
  await show({ names: ["업무"], preview: { problem: halt({}) } });
  await partOf("Codex");
  const load = page().getByRole("button", { name: "불러오기" });
  expect(load).toHaveAttribute("aria-disabled", "true");
  expect(load).not.toHaveClass("bg-on");
});

test("overwriting keeps what was saved for a tool that is not there", async () => {
  const saved = { id: "one", name: "업무", tools: ["claude-code" as const, "codex" as const], size: 4 };
  await show({
    reports: [tools[0], report({ tool: "codex", installed: false })],
    presets: { list: [saved] },
  });
  await click("지금 상태로 덮어쓰기");
  expect(page().getByRole("button", { name: "취소" })).toHaveAccessibleDescription(
    /지금 상태\(Claude Code\)로 바꿀까요\?.*설치되어 있지 않은 도구\(Codex\)의 내용은 그대로/,
  );
});

test("a file with presets that cannot be read is not written to", async () => {
  const error = { file: "~/presets.json", position: { line: 3, column: 7 }, message: "same ID" };
  await show({ presets: { list: [], error } });
  const alert = page().getByRole("alert");
  await userEvent.click(within(alert).getByText("원문 오류 보기"));
  expect(within(alert).getByText("same ID")).toBeVisible();
  expect(alert).toHaveTextContent(/~\/presets.json/);
  expect(alert).toHaveTextContent("3번째 줄 7번째 글자");
  expect(page().queryByRole("textbox")).toBeNull();
  expect(within(alert).getByRole("button", { name: "새로고침" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "프리셋" })).toHaveAccessibleDescription("읽을 수 없음");
});
