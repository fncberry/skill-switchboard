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

const json = (path, value) => write(path, JSON.stringify(value));

// Longer than any column is wide. Nothing may be pushed to the side by them.
const longPlugin =
  "demo-plugin-with-a-name-that-goes-on-and-on-until-it-is-wider-than-the-list-and-the-page";
const longSkill =
  "skill-with-a-name-that-goes-on-and-on-until-it-is-wider-than-the-list-and-the-page-next-to-it";

function skill(folder, description, name = folder.split("/").at(-1)) {
  write(`${folder}/SKILL.md`, `---\nname: ${name}\ndescription: ${description}\n---\nDemo\n`);
}

function plugin(name, manifest) {
  json(`plugins/${name}/.claude-plugin/plugin.json`, { name, ...manifest });
}

/** Returns the folder of the plugin. */
function codexPlugin(place, description, skillName) {
  const folder = `${codex}/plugins/cache/${place}/1.0.0`;
  const name = place.split("/").at(-1);
  json(`${folder}/.codex-plugin/plugin.json`, { name, description });
  skill(`${folder}/skills/${skillName}`, `From ${name}.`);
  return folder;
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
  // Called the same, so the list has to say which folder is which.
  skill(".claude/skills/commit-notes-2024", "The same, for the old template.", "commit-notes");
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
  plugin(longPlugin, { description: "Only has a long name." });
  skill(`plugins/${longPlugin}/skills/short`, "From the plugin with the long name.");
  write(
    ".claude/plugins/installed_plugins.json",
    JSON.stringify({
      version: 2,
      plugins: Object.fromEntries(
        ["demo-tools", "demo-extras", "demo-hooks", "demo-stuck", longPlugin].map((name) => [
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
  // In all three tools.
  skill(`.agents/skills/${longSkill}`, "Only has a long name.");
  link(`.claude/skills/${longSkill}`, at(`.agents/skills/${longSkill}`));

  skill(".gemini/config/skills/map-folder", "Draws a quick map of an unfamiliar folder.");
  skill(".gemini/config/skills/color-names", "Suggests names for a color palette.");
  skill(".gemini/config/skills/kept-off", "Stays off, because skills.json also names its path.");
  skill(".gemini/antigravity/skills/old-helper", "Kept from an older version.");
  // The same name as in Claude Code, but a plugin of its own.
  const tools = ".gemini/config/plugins/demo-tools";
  json(`${tools}/plugin.json`, { name: "demo-tools", description: "Checks for Antigravity." });
  skill(`${tools}/skills/look-again`, "Reads a change a second time.");
  write(`${tools}/agents/checker.md`, "Demo\n");
  write(`${tools}/rules/style.md`, "Demo\n");
  json(`${tools}/hooks.json`, { "demo-hook": { PostToolUse: [] } });
  // Off, and not to be switched on here, because the user has not filled in the key yet.
  const weather = ".gemini/config/plugins/demo-weather";
  json(`${weather}/plugin.json`, { name: "demo-weather", description: "Needs a key first." });
  skill(`${weather}/skills/forecast`, "Tells the weather.");
  const variables = [{ name: "DEMO_KEY", title: "Demo key" }];
  json(`${weather}/mcp_config.json`, { mcpServers: { weather: { url: "demo", variables } } });

  skill(`${codex}/skills/test-first`, "Writes a failing test before the fix.");
  // The same folder name as in Claude Code, but another skill.
  skill(`${codex}/skills/table-check`, "Checks tables in a database for missing keys.");
  skill(`${codex}/skills/quiet-notes`, "Off because of a rule with its name in config.toml.");
  skill(`${codex}/skills/.system/skill-maker`, "Helps you write a new skill.");
  write(`${codex}/skills/silent/SKILL.md`, "---\nname: silent\n---\n");
  codexPlugin("demo/demo-tools", "Checks for Codex.", "second-look");
  codexPlugin("demo/demo-docs", "Off, because it is off in config.toml.", "write-docs");
  // Only the account knows whether this one is on, so the app does not switch it.
  const mail = codexPlugin("openai-curated-remote/demo-mail", "Reads mail.", "sort-mail");
  json(`${mail}/.app.json`, { apps: { "demo-mail": { id: "demo" } } });
  json(`${dirname(mail)}/.codex-remote-plugin-install.json`, { schema_version: 1 });

  const presets = {
    // Something for each tool, and something that is no longer there.
    Writing: {
      "claude-code": {
        "claude-code/personal/release-draft": true,
        "claude-code/personal/table-check": false,
        "claude-code/personal/long-gone": true,
        "claude-code/plugins/demo-extras@demo": false,
        "claude-code/plugins/demo-tools@demo": false,
      },
      antigravity: {
        "antigravity/map-folder": true,
        "antigravity/plugins/demo-tools": false,
        // Cannot be switched on here, because it still needs a key.
        "antigravity/plugins/demo-weather": true,
      },
      codex: { "codex/shared/plain-words": true, "codex/plugins/demo-docs@demo": true },
    },
    "회의 준비": {
      "claude-code": {
        "claude-code/personal/회의록 정리": true,
        "claude-code/personal/commit-notes": false,
      },
    },
    // demo-extras is not in it, is on, and needs demo-tools.
    "Not possible now": { "claude-code": { "claude-code/plugins/demo-tools@demo": false } },
  };
  json("app-data/presets.json", {
    presets: Object.entries(presets).map(([name, tools], at) => ({ id: `demo-${at}`, name, tools })),
  });
}

if (scene !== "empty" && scene !== "broken") {
  write(
    ".claude/settings.json",
    `{
  "enabledPlugins": {
    "demo-tools@demo": true,
    "demo-extras@demo": true,
    "demo-hooks@demo": false,
    "demo-stuck@demo": true,
    "${longPlugin}@demo": true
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
  // Antigravity keeps other things in this file, too. The app must never change those.
  write(
    ".gemini/config/config.json",
    `{
  "userSettings": { "demo": "<stays & stays>" },
  "plugins": {
    "demo-tools": { "installedFrom": { "id": "demo" }, "enabled": true }
  }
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

[plugins."demo-tools@demo"]
enabled = true # for now

[plugins."demo-docs@demo"]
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
  write(".gemini/config/config.json", '{ "plugins": { "demo-tools": { "enabled": "no" } } }');
  write(`${codex}/config.toml`, "[[skills.config]\n");
}

console.log(`
Test home (deleted when the app closes): ${home}
  Claude Code   ${at(".claude/settings.json")}
  Codex         ${at(`${codex}/config.toml`)}
  Antigravity   ${at(".gemini/config/skills.json")}
                ${at(".gemini/config/config.json")}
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
