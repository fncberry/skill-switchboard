import { mockIPC } from "@tauri-apps/api/mocks";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test } from "vitest";
import type { Halt, Overview, PresetError, Preview, ToolPreview, ToolReport } from "./api";
import { App } from "./App";
import { list, overview, page, plugin, report, skill } from "./test-app";

const tools = [
  report({
    skills: [skill("tidy"), skill("theirs", { readOnly: "account" })],
    plugins: [plugin("tools")],
  }),
  report({ tool: "antigravity", skills: [skill("paint")] }),
  report({ tool: "codex", skills: [skill("tidy")] }),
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
  change({ tool: "antigravity", locked: [item("waiting", true)] }),
  change({ tool: "codex", turnOff: [item("tidy")] }),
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
}

/** Shows the tab with the presets. Keeps the presets like Rust does. */
async function show({ reports = tools, names = [], preview, refuse, presets }: Answers = {}) {
  const sent: unknown[][] = [];
  let saved = names.map((name) => ({ id: `id of ${name}`, name, tools: [reports[0].tool], size: 2 }));
  let shown = { tools: CHANGES, problem: null, ...preview };
  mockIPC((command, payload) => {
    if (command === "os_language") return "ko-KR";
    const { id, name, tools } = payload as { id: string; name: string; tools: [] };
    if (command === "preview_preset") return { id, ...shown };
    if (command !== "list_tools") {
      sent.push([command, payload]);
      if (refuse) throw refuse;
    }
    if (command === "save_preset") saved = [...saved, { id: `id of ${name}`, name, tools, size: 3 }];
    if (command === "rename_preset")
      saved = saved.map((one) => (one.id === id ? { ...one, name } : one));
    if (command === "delete_preset") saved = saved.filter((one) => one.id !== id);
    if (command === "load_preset") shown = { tools: [change({})], problem: null };
    return overview(reports, { presets: { list: saved, error: null, ...presets } });
  });
  render(<App />);
  await userEvent.click(await screen.findByRole("tab", { name: "프리셋" }));
  return sent;
}

const click = async (name: string) =>
  userEvent.click(await page().findByRole("button", { name }));

/** What is said in one tool of the preview. */
const partOf = async (tool: string) =>
  (await page().findByRole("heading", { name: new RegExp(`^${tool}`) })).closest("section")!;

test("saving starts with all installed tools and says how much can be saved", async () => {
  const sent = await show({ reports: [...tools.slice(0, 2), report({ tool: "codex", installed: false })] });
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
  expect(page().getByText("불러오면 2개가 켜지고 1개가 꺼져요.")).toBeVisible();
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
  expect(await page().findByText(/업무 프리셋을 불러왔어요/)).toBeVisible();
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

test("a problem that is there before says what it is, and nothing can be loaded", async () => {
  const error = { file: "~/config.toml", position: null, message: "broken" };
  const sent = await show({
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
  expect(sent).toEqual([]);
});

test("a plugin in the way is named", async () => {
  const problem = halt({
    item: "base",
    error: { kind: "needed-by-plugins", plugins: ["newer"] },
  });
  await show({ names: ["업무"], preview: { problem } });
  expect(await page().findByRole("alert")).toHaveTextContent(
    /Antigravity: base. 켜져 있는 다른 플러그인\(newer\)이/,
  );
});

test("if it stops halfway, it says what was changed and what was not", async () => {
  const written = [{ tool: "claude-code" as const, file: "~/settings.json" }];
  await show({ names: ["업무"], refuse: { kind: "halted", ...halt({ written }) } });
  await partOf("Codex");
  await click("불러오기");
  await click("불러오기");
  const alert = await page().findByRole("alert");
  expect(alert).toHaveTextContent(/업무 프리셋을 끝까지 불러오지 못했어요/);
  expect(alert).toHaveTextContent("바뀜: Claude Code (~/settings.json)");
  expect(alert).toHaveTextContent(
    "그대로임: Antigravity (~/skills.json), Codex (~/config.toml)",
  );
  // Only for what was changed.
  expect(page().getByText(/reload-plugins/)).toBeVisible();
  expect(page().queryByText(/Codex를 재시작/)).toBeNull();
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

test("a file with presets that cannot be read is not written to", async () => {
  const error = { file: "~/presets.json", position: { line: 3, column: 7 }, message: "x" };
  await show({ presets: { list: [], error } });
  const alert = page().getByRole("alert");
  expect(alert).toHaveTextContent(/~\/presets.json/);
  expect(alert).toHaveTextContent("3번째 줄 7번째 글자");
  expect(page().queryByRole("textbox")).toBeNull();
  expect(within(alert).getByRole("button", { name: "새로고침" })).toBeVisible();
});
