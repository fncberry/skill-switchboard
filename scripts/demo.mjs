// Runs the app against a made-up home folder, so you can switch skills without
// your own skills and settings being read or changed. Everything in the folder is
// invented here, and it is deleted when the app closes.
//
//   npm run app:demo            skills in every state
//   npm run app:demo broken     settings files that cannot be parsed
//   npm run app:demo empty      no tool installed
//   npm run app:demo links      .claude is a link inside the home folder, which works,
//                               and .codex is a link out of it, which is refused
//   npm run app:demo moved      Codex is in work/codex, to be picked in the settings
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const scene = process.argv[2] ?? "full";
if (!["full", "broken", "empty", "links", "moved"].includes(scene)) {
  console.error(`Unknown scene "${scene}". Use full, broken, empty, links or moved.`);
  process.exit(1);
}

const home = mkdtempSync(join(tmpdir(), "skill-switchboard-demo-"));
const at = (path) => join(home, ...path.split("/"));
const codex = scene === "moved" ? "work/codex" : ".codex";

// The app takes no other folder for a made-up home than one that has this file.
write(".skill-switchboard-test-home", "Made by scripts/demo.mjs\n");

function write(path, text) {
  mkdirSync(dirname(at(path)), { recursive: true });
  writeFileSync(at(path), text);
}

function skill(folder, description, name = folder.split("/").at(-1)) {
  write(`${folder}/SKILL.md`, `---\nname: ${name}\ndescription: ${description}\n---\nDemo\n`);
}

function plugin(name, manifest) {
  write(`plugins/${name}/.claude-plugin/plugin.json`, JSON.stringify({ name, ...manifest }));
}

function link(from, folder) {
  mkdirSync(dirname(at(from)), { recursive: true });
  symlinkSync(folder, at(from), "junction");
}

/** A second made-up folder, for links that lead out of the home folder. */
const elsewhere =
  scene === "links" ? mkdtempSync(join(tmpdir(), "skill-switchboard-other-")) : null;
if (elsewhere) {
  mkdirSync(at("dotfiles/claude"), { recursive: true });
  link(".claude", at("dotfiles/claude"));
  link(".codex", elsewhere);
}

if (scene !== "empty") {
  skill(".claude/skills/commit-notes", "Turns staged changes into a short commit message.");
  skill(".claude/skills/release-draft", "Drafts release notes from merged work.");
  skill(".claude/skills/table-check", "Checks spreadsheets: totals, empty cells and odd dates.");
  skill(".claude/skills/회의록 정리", "회의 메모를 결정한 일, 할 일, 담당자로 나눠 정리합니다.");
  skill(
    ".claude/skills/very-long",
    Array.from(
      { length: 24 },
      (_, i) => `Step ${i + 1} looks at one more part of the text and says what it would change.`,
    ).join(" "),
  );
  skill(".claude/skills/synced/demo-account/slides", "Builds a slide deck from an outline.");
  skill(".claude/skills/synced/demo-account/brand-voice", "Keeps the tone of your team.");
  write(
    ".claude/skills/synced/demo-account/manifest.json",
    JSON.stringify({
      skills: [
        { skillId: "slides", source: "anthropic" },
        { skillId: "brand-voice", source: "user" },
      ],
    }),
  );
  write(".claude/skills/no-details/SKILL.md", "This file has no details at the top.\n");
  plugin("demo-tools", { description: "Reviews and checks changes." });
  skill("plugins/demo-tools/skills/review", "Reads a change and lists what could break.");
  skill("plugins/demo-tools/skills/plan", "Splits a task into small steps.");
  write("plugins/demo-tools/commands/ship.md", "Demo\n");
  write("plugins/demo-tools/agents/checker.md", "Demo\n");
  const hook = { hooks: [{ type: "command", command: "echo demo" }] };
  write(
    "plugins/demo-tools/hooks/hooks.json",
    JSON.stringify({ hooks: { PostToolUse: [hook, hook], Stop: [hook] } }),
  );
  write("plugins/demo-tools/.mcp.json", JSON.stringify({ mcpServers: { "demo-files": {} } }));
  // Needs the one above, so that one stays on as long as this one is.
  plugin("demo-extras", { description: "More for demo-tools.", dependencies: ["demo-tools"] });
  skill("plugins/demo-extras/skills/changelog", "Turns reviews into a list of changes.");
  // Without skills, and off.
  plugin("demo-hooks", { description: "Only hooks.", hooks: { SessionStart: [hook] } });
  // On, but it needs a plugin that is off. The long name must not take another line when
  // the plugin is switched, because that would move the lines below.
  plugin("demo-stuck", { description: "Needs demo-hooks.", dependencies: ["demo-hooks"] });
  skill("plugins/demo-stuck/skills/waiting", "Not loaded until demo-hooks is on.");
  skill("plugins/demo-stuck/skills/waiting-until-hooks-are-on", "Not loaded either.");
  write(
    ".claude/plugins/installed_plugins.json",
    JSON.stringify({
      version: 2,
      plugins: Object.fromEntries(
        ["demo-tools", "demo-extras", "demo-hooks", "demo-stuck"].map((name) => [
          `${name}@demo`,
          [{ scope: "user", installPath: at(`plugins/${name}`) }],
        ]),
      ),
    }),
  );
  skill(".claude/plugins/synced/demo-account/demo-synced/skills/minutes", "Writes up a meeting.");

  skill(
    ".agents/skills/plain-words",
    "Rewrites stiff text so it is easy to read. Use it for emails, notices, help pages and error messages. " +
      "It keeps names, numbers and quotes as they are, asks before it changes the meaning, and lists every " +
      "sentence it was unsure about at the end so that you can decide. Do not use it for contracts or law.",
  );
  skill(".agents/skills/map-folder", "Draws a quick map of an unfamiliar folder.");
  link(".claude/skills/plain-words", at(".agents/skills/plain-words"));

  skill(".gemini/config/skills/map-folder", "Draws a quick map of an unfamiliar folder.");
  skill(".gemini/config/skills/color-names", "Suggests names for a color palette.");
  skill(".gemini/config/skills/kept-off", "Stays off, because skills.json also names its path.");
  skill(".gemini/antigravity/skills/old-helper", "Kept from an older version.");

  skill(`${codex}/skills/test-first`, "Writes a failing test before the fix.");
  // The same folder name as in Claude Code, but another skill.
  skill(`${codex}/skills/table-check`, "Checks tables in a database for missing keys.");
  skill(`${codex}/skills/quiet-notes`, "Off because of a rule with its name in config.toml.");
  skill(`${codex}/skills/.system/skill-maker`, "Helps you write a new skill.");
  write(`${codex}/skills/silent/SKILL.md`, "---\nname: silent\n---\n");
}

if (scene !== "empty" && scene !== "broken") {
  write(
    ".claude/settings.json",
    `{
  "enabledPlugins": {
    "demo-tools@demo": true,
    "demo-extras@demo": true,
    "demo-hooks@demo": false,
    "demo-stuck@demo": true
  },
  "skillOverrides": {
    "release-draft": "off",
    "table-check": "name-only"
  },
  "language": "korean"
}
`,
  );
  write(
    ".gemini/config/skills.json",
    `{
  // Not needed at the moment
  "exclude": [
    "map-folder", // in two places, both are hidden
    "/.gemini/config/skills/kept-off"
  ]
}
`,
  );
  write(
    `${codex}/config.toml`,
    `# Demo settings for Codex
model = "demo" # any model

# Written by hand. The app must never change this one.
[[skills.config]]
name = "quiet-notes"
enabled = false

[[skills.config]]
path = '${at(".agents/skills/plain-words/SKILL.md")}'
enabled = false

# The window
[tui]
notifications = true
`,
  );
}

if (scene === "broken") {
  write(".claude/settings.json", '{ "skillOverrides": { "release-draft": "off" ');
  write(".gemini/config/skills.json", '{ "exclude": [ "map-folder" ');
  write(`${codex}/config.toml`, "[[skills.config]\n");
}

console.log(`
Test home (deleted when the app closes): ${home}
  Claude Code   ${at(".claude/settings.json")}
  Antigravity   ${at(".gemini/config/skills.json")}
  Codex         ${at(`${codex}/config.toml`)}
  Backups       ${at("app-data/backups")}
`);
const tauri = join("node_modules", "@tauri-apps", "cli", "tauri.js");
const app = spawn(process.execPath, [tauri, "dev"], {
  stdio: "inherit",
  env: { ...process.env, SKILL_SWITCHBOARD_HOME: home },
});
process.on("SIGINT", () => {}); // Wait for the app to close, then clean up.
app.on("exit", (code) => {
  for (const folder of [home, elsewhere]) {
    if (folder) rmSync(folder, { recursive: true, force: true });
  }
  process.exit(code ?? 0);
});
