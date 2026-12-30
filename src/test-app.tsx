// Shows the whole app with made-up answers from Rust.
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach } from "vitest";
import type { ChangeError, Overview, Plugin, Skill, SkillState, ToolReport } from "./api";
import { App } from "./App";
import type { View } from "./tools";

afterEach(clearMocks);

export function skill(folder: string, changes: Partial<Skill> = {}): Skill {
  return {
    id: `test/${folder}`,
    folder,
    name: folder,
    description: `About ${folder}`,
    source: "personal",
    plugin: null,
    pinned: false,
    state: "on",
    readOnly: null,
    problem: null,
    locations: [`~/skills/${folder}`],
    versions: ["one"],
    ...changes,
  };
}

export function plugin(name: string, changes: Partial<Plugin> = {}): Plugin {
  const parts = {
    commands: [],
    agents: [],
    hooks: [],
    mcpServers: [],
    lspServers: [],
    apps: [],
    rules: [],
    sidecars: [],
  };
  return {
    id: `test/plugins/${name}`,
    name,
    description: `About ${name}`,
    state: "on",
    readOnly: null,
    pinned: false,
    missing: [],
    neededBy: [],
    location: `~/plugins/${name}`,
    ...changes,
    parts: { ...parts, ...changes.parts },
  };
}

/** A skill that a plugin brought. */
export const skillOf = (plugin: string, folder: string, changes: Partial<Skill> = {}) =>
  skill(folder, { source: "plugin", plugin, readOnly: "plugin", ...changes });

export function report(changes: Partial<ToolReport>): ToolReport {
  return {
    tool: "claude-code",
    installed: true,
    folder: "~/folder",
    folderSource: "default",
    skills: [],
    plugins: [],
    settingsFiles: { skills: "~/settings", plugins: "~/settings" },
    configErrors: [],
    lastBackup: null,
    ...changes,
  };
}

export const TEST_HOME = "/tmp/made-up";

export const overview = (tools: ToolReport[], changes: Partial<Overview> = {}): Overview => ({
  testHome: TEST_HOME,
  language: null,
  theme: "modern",
  sharedFolder: "~/.agents/skills",
  tools,
  presets: { list: [], error: null },
  canUndoPresetIn: [],
  ...changes,
});

const otherTools = [
  report({ tool: "codex", installed: false }),
  report({ tool: "antigravity", skills: [skill("paint")] }),
];

/** Shows the app with fake answers from Rust. Returns the calls it made. */
export function show(claude: Partial<ToolReport>, locale = "ko-KR") {
  const calls: string[] = [];
  mockIPC((command) => {
    calls.push(command);
    if (command === "os_language") return locale;
    return overview([report(claude), ...otherTools]);
  });
  render(<App initialView="claude-code" />);
  return calls;
}

/**
 * Like `show`, but skills can be switched and settings restored. `refuse` makes
 * Rust say no, `until` makes it wait with its answer, and `gone` is a skill that is
 * no longer there after it said no.
 */
export function showSwitchable(
  tools: ToolReport[],
  {
    testHome = TEST_HOME as string | null,
    refuse = null as ChangeError | null,
    gone = "",
    until = Promise.resolve(),
    view = "claude-code" as View,
  } = {},
) {
  const sent: unknown[] = [];
  let current = overview(tools, { testHome });
  mockIPC(async (command, payload) => {
    if (command === "os_language") return "ko-KR";
    if (command === "set_enabled") {
      sent.push(payload);
      await until;
      if (refuse) throw refuse;
      const { id, on } = payload as { id: string; on: boolean };
      const state: SkillState = on ? "on" : "off";
      const tools = current.tools.map((tool) => {
        const plugins = tool.plugins.map((plugin) =>
          plugin.id === id ? { ...plugin, state } : plugin,
        );
        const name = tool.plugins.find((plugin) => plugin.id === id)?.name;
        const skills = tool.skills.map((skill) =>
          skill.id === id || (name && skill.plugin === name) ? { ...skill, state } : skill,
        );
        return { ...tool, plugins, skills };
      });
      current = { ...current, tools };
    }
    if (command === "set_pinned") {
      sent.push(payload);
      await until;
      if (refuse) {
        const left = ({ folder }: Skill) => folder !== gone;
        const tools = current.tools.map((tool) => ({ ...tool, skills: tool.skills.filter(left) }));
        current = { ...current, tools };
        throw refuse;
      }
      const { ids, on } = payload as { ids: string[]; on: boolean };
      const all = current.tools.flatMap(({ skills }) => skills);
      const folders = all.filter(({ id }) => ids.includes(id)).map(({ folder }) => folder);
      const tools = current.tools.map((tool) => ({
        ...tool,
        plugins: tool.plugins.map((plugin) =>
          ids.includes(plugin.id) ? { ...plugin, pinned: on } : plugin,
        ),
        skills: tool.skills.map((skill) =>
          folders.includes(skill.folder) ? { ...skill, pinned: on } : skill,
        ),
      }));
      current = { ...current, tools };
    }
    if (command === "restore_settings") {
      sent.push(payload);
      await until;
      if (refuse) throw refuse;
      const on = ({ skills }: ToolReport) =>
        skills.map((skill): Skill => ({ ...skill, state: "on" }));
      const tools = current.tools.map((tool) => ({ ...tool, skills: on(tool) }));
      current = { ...current, tools };
    }
    return current;
  });
  render(<App initialView={view} />);
  return sent;
}

/** The column in the middle. */
export const list = async () => within(await screen.findByRole("region", { name: "목록" }));
/** The page on the right. */
export const page = () => within(screen.getByRole("region", { name: "상세" }));

/** The small switch in the list. The one on the page also has the name of the tool. */
export const switchOf = (name: string) => screen.findByRole("switch", { name });

export const row = async (name: string) => (await (await list()).findByText(name)).closest("li")!;
/** The skills of a plugin are folded at the start. */
export const unfold = async (name: string) =>
  userEvent.click(await screen.findByRole("button", { name: `플러그인 · ${name} 스킬 목록` }));
/** What the line in the tab for all tools says about each tool, from left to right. */
export const states = async (name: string) =>
  within(await row(name))
    .getAllByRole("img")
    .map((icon) => icon.getAttribute("aria-label"));
export const select = async (name: string) =>
  userEvent.click(within(await row(name)).getByRole("button", { name: new RegExp(`^${name}`) }));
