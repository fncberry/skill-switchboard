# Skill Switchboard

English | [한국어](README.ko.md)

A desktop app that shows the skills installed for Claude Code, Codex and Antigravity in one window, and switches each of them on or off.

**[Website and download](https://fncberry.github.io/skill-switchboard/)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/window-en-dark.png">
  <img src="docs/images/window-en-light.png" width="1040" alt="The window in three columns: the tools on the left, the list of skills with the pinned ones on top and an icon for each tool, and the page of the selected skill with one switch each for Claude Code, Codex and Antigravity.">
</picture>

*The skills in this picture are made up.*

- **One list for three tools.** Icons show in which tools a skill is on. A skill that several tools have gets a switch for each. Switching it in one tool leaves the others alone.
- **Plugins.** Switch whole plugins of all three tools, and see first what goes on and off with them: skills, agents, hooks, MCP servers and more.
- **Presets.** Save what is on and off under a name, and go back to it in one step. The app shows first what would change.
- **Pins.** Keep the skills and plugins you switch often at the top of the list.
- **Reasons.** If something can't be switched here, the app says why and where you can do it.

The app only changes settings. It does not install, move or delete skills, and it makes no network requests. The window is in English or Korean.

This is an independent project, not affiliated with Anthropic, OpenAI or Google. They do not make, endorse or support it.

## Install

Download the file for your system from [Releases](https://github.com/fncberry/skill-switchboard/releases).

| System | File name ends in |
|---|---|
| Windows 10 or 11 | `_x64-setup.exe` |
| macOS 13.3 or later, on Apple Silicon or Intel | `_universal.dmg` |
| Ubuntu 24.04 or later, Debian 13 or later | `_amd64.deb` |
| Fedora | `.x86_64.rpm` |

A beta user checked 0.1.0 on a real Mac. Later versions have only passed the automatic tests on macOS. If you find a problem on any system, please report it in [Issues](https://github.com/fncberry/skill-switchboard/issues). Do not attach settings files, backups or keys: settings files and their backups can contain keys.

**The installers are not signed**, because the certificates cost money every year. That is why Windows and macOS warn you. The warning means that they don't know the app, not that they found something in it. Only continue if you downloaded the file from the page above.

### Windows

1. If the browser holds the file back, keep it. In Edge: **…** next to the file > **Keep** > **Show more** > **Keep anyway**.
2. Open the file. If **Windows protected your PC** appears, click **More info**, then **Run anyway**.
3. Follow the installer. It installs for your account only and needs no administrator password. If WebView2, which shows the window, is missing on your PC, the installer downloads it from Microsoft.

If Windows 11 says that **Smart App Control** blocked the app, there is no "Run anyway". Microsoft offers [no exception for single apps](https://support.microsoft.com/en-us/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions): the app only runs with Smart App Control turned off, and that removes this protection for every app on the PC.

More from Microsoft: [SmartScreen and unsigned files](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation)

### macOS

Open the `.dmg` file and drag Skill Switchboard into Applications. What comes next depends on your macOS version.

**macOS 15 or later**

1. Open the app. macOS says that it was not opened. Click **Done**, not **Move to Trash**.
2. Open System Settings > **Privacy & Security**, scroll down to **Security**, and click **Open Anyway** next to the name of the app. The button is there for about an hour after step 1.
3. Confirm, and enter your password.

**macOS 13.3 to 14:** In the Finder, open the Applications folder and Control-click the app. Choose **Open**, then click **Open** once more. This does not work in Launchpad.

You do this once. More from Apple: [Open a Mac app from an unknown developer](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unknown-developer-mh40616/mac)

### Linux

In the folder with the downloaded file, run the line for your system. This also installs what the app needs.

```sh
sudo apt install ./Skill.Switchboard_*_amd64.deb    # Ubuntu, Debian
sudo dnf install ./Skill.Switchboard-*.x86_64.rpm   # Fedora
```

For other systems there is no file yet, so [build it yourself](#build-it-yourself).

### Check the file

Next to each file, the release page shows its SHA-256 value. To compare, run `Get-FileHash <file>` in PowerShell, `shasum -a 256 <file>` on macOS, or `sha256sum <file>` on Linux.

### Remove the app

Removing the app does not change your skills: what you switched off stays off. If you want it back on, switch it on in the app first.

- **Windows:** Settings > Apps > Installed apps > **…** next to Skill Switchboard > Uninstall. Leave **Delete the application data** unticked if you want to keep the backups. With the tick, the uninstaller asks once more: **Yes** deletes all backups and the copies of your original settings, **No** keeps them and all other data of the app.
- **macOS:** Move Skill Switchboard from Applications to the Trash. The [backup folder](#where-the-backups-are) stays.
- **Linux:** `sudo apt remove skill-switchboard` or `sudo dnf remove skill-switchboard`. The backup folder stays.

## What it changes

A switch changes one settings file of that tool, and only the entry for that skill or plugin. Skill folders and links are never touched.

| Tool | File | Entry |
|---|---|---|
| Claude Code | `~/.claude/settings.json` | `skillOverrides` for skills, `enabledPlugins` for plugins |
| Codex | `~/.codex/config.toml` | `[[skills.config]]` for skills, `enabled` in `[plugins."<name>@<marketplace>"]` for plugins |
| Antigravity skills | `~/.gemini/config/skills.json` | `exclude` |
| Antigravity plugins | `~/.gemini/config/config.json` | `enabled` inside `plugins` |

`~` is your home folder, on Windows `C:\Users\<your name>`.

- If you moved a folder with `CLAUDE_CONFIG_DIR` or `CODEX_HOME`, or picked one in the settings, the file there is changed.
- If the file does not exist yet, it is made with the first change.
- If the file has a syntax error, nothing is written, and the app shows where the error is.
- If the file is a link, the real file is changed and the link stays. If the link leads out of your home folder, nothing is written.

The app itself remembers your presets, pins, language, theme and picked folders in its own folder. A preset only holds which skills and plugins are on, and nothing else from your settings.

**When a change takes effect:** For Claude Code plugins, enter `/reload-plugins` in sessions that are already open, or start a new one. Restart Codex. Antigravity plugins change with the next new conversation.

## Presets

If different work needs different skills and plugins, save each setup and switch between them.

1. Switch everything the way you want it. In the **Presets** tab, choose **Save the current state**, enter a name and pick the tools to include.
2. Later, select the preset to see what it would turn on and off in each tool. Click **Load** and confirm.

- Only skills and plugins that can be switched in the app are included.
- What you installed after saving stays as it is, and what is no longer there is skipped. The app shows how many of each before you load.
- If there is a problem with one settings file, nothing is changed. If writing fails halfway, the app says which files were changed.
- After loading, click **Undo loading** in the message to bring back all files it changed at once. If one of them has been changed since, nothing is undone and the app names the file.
- If you have closed the message or the app, click **Restore last backup** once in the tab of each tool that changed.

## Going back

Right before each change, the app copies the settings file to a backup folder on your computer.

- **Switch it back on:** This is enough in most cases. It only changes the entry for that skill or plugin. Everything else in the file stays.
- **One step back:** Open the tab of the tool and click **Restore last backup** at the bottom right. This brings the whole file back, so later changes by other programs are gone too. The current file is backed up first, so restoring twice takes you back to where you were. Antigravity has two files: the one that was changed last is brought back, and the app shows first which one that is. If a preset changed both, both are brought back.
- **The very first file:** See [Back to the very first file](#back-to-the-very-first-file). You lose newer settings that way.

| In the backup folder | What it is |
|---|---|
| `original.json`, `original.toml` | From right before the app's first change. Never deleted or overwritten. |
| `original-no-file.txt` | There was no settings file, and the app made it. |
| `2026-01-31T09-30-00.000000Z.json` | From right before a change at that time (UTC). The ten newest are kept. |

> [!WARNING]
> **Backups can contain secrets.** They are exact copies, so keys you keep in the settings, for example under `env` in `settings.json`, are in them too. They stay on this computer, but a program that backs up or syncs your whole computer may copy them. Do not attach a backup file to a bug report.

### Back to the very first file

`original.json` or `original.toml` is the settings file from right before the app's first change. The app does not put it back for you, because that is rarely what you want: **everything that you or a program changed in the file since then is lost**, such as permissions, the model or MCP servers.

Do this for each tool you want to go back:

1. Open the tab of the tool and click **Open backup folder** at the bottom right.
2. Copy the current settings file to a safe place. [What it changes](#what-it-changes) says where it is. The app makes no backup of what you do by hand.
3. Copy the original over the current settings file, and give it the name of that file, such as `settings.json`.

If there is an `original-no-file.txt` instead, there was no settings file back then. Only delete the current one if nothing in it is yours.

### Where the backups are

| System | Folder |
|---|---|
| Windows | `%LOCALAPPDATA%\io.github.fncberry.skillswitchboard\backups` |
| macOS | `~/Library/Application Support/io.github.fncberry.skillswitchboard/backups` |
| Linux | `~/.local/share/io.github.fncberry.skillswitchboard/backups` |

Each settings file has a folder of its own in there, named after the place of the file:

| Tool | Folder inside `backups` |
|---|---|
| Claude Code | `~/.claude/settings.json/` |
| Codex | `~/.codex/config.toml/` |
| Antigravity skills | `~/.gemini/config/skills.json/` |
| Antigravity plugins | `~/.gemini/config/config.json/` |

If your settings file is a link or in another folder, the path of the real file is used instead. Here, `~` and `settings.json` are the names of folders. If the `~` folder looks empty, show hidden files: Command-Shift-Period on macOS, Ctrl+H in most Linux file managers. Do not use `~` for this folder in a terminal, because there it means your real home folder.

## Good to know

- **A tool is not found:** Pick its folder in the settings. The app looks at the folder you picked, then at the environment variables, then at the usual place. Variables that are only set in your shell's startup file are not visible to an app that is started by its icon.
- **Project settings win.** If a skill or plugin of Claude Code is off here but on in one project, look at `.claude/settings.json` and `.claude/settings.local.json` in that project. For Codex plugins, the `.codex/config.toml` of a trusted project wins in the same way.
- **Plugins that need each other:** The app does not switch off a plugin that another one needs. It can't see this for plugins that are installed or switched on only for a project, or synced from claude.ai.
- **Antigravity goes by folder name.** A project skill or plugin with the same folder name goes off as well. Switching off was checked in the CLI and the app, but only in the CLI was it checked that the skills then leave the conversation. The VS Code extension has not been checked yet.
- **Not in the list:** The plugin that is built into the Antigravity app (Swarm) does not show up here.
- **Antigravity plugins that ask you something first:** The app does not switch on a plugin that needs a value from you, such as an API key, or your consent. Switching it on in the settings file would skip that step. Use **Plugins > Installed** in Antigravity or `/plugin` in its CLI. Switching it off works here.
- **Skills with a lock** can't be switched one by one here. For skills inside a plugin, switch the whole plugin. Skills and plugins synced from claude.ai, Codex plugins installed in your ChatGPT account, the skills built into Codex, and skills in older or CLI-only Antigravity folders can only be looked at. The page of each skill says why.

## Privacy

No network requests, no usage data. The text of a `SKILL.md` is only shown and never run.

## Build it yourself

You need [Node.js](https://nodejs.org) 24 or later, [Rust](https://rustup.rs) 1.101 or later, and [what Tauri needs on your system](https://v2.tauri.app/start/prerequisites/).

```sh
npm install
npm run app:demo   # with made-up skills in a temporary home folder
npm run app        # with your real skills: a switch changes your real settings
npm run check      # type check, clippy, license notices and all tests, in temporary folders only
npx tauri build    # makes an installer
```

The requirements and how each tool behaves are described in [docs/SPEC.md](docs/SPEC.md) (in Korean).

## Not there yet

- Skills of single projects, WSL, installing and deleting skills, adding other tools
- Switching single skills inside a plugin, and the Codex admin folder (`/etc/codex/skills`)
- Switching skills and plugins that are synced from claude.ai, Codex plugins installed in your ChatGPT account, and skills in older Antigravity folders
- Antigravity skills in version folders, or loaded with `entries` and `inherits` in `skills.json`

## License

[MIT](LICENSE). The app also contains software by others. Their licenses are in [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt), which is installed with the app.

The logos in [src/logos](src/logos) are not under the MIT license. They are trademarks of Anthropic, OpenAI and Google, and only say which tool is meant.
