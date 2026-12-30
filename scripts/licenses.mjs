// Collects the licenses of everything that is inside the installers in one file, which the
// installers bring along (see "resources" in tauri.conf.json):
//
//   npm run licenses              after a dependency has changed
//   npm run licenses -- --check   fails if the file no longer fits, and changes nothing
//
// It stops when a license is new to us or a text is missing, because then a person has to look.
import { execFileSync } from "node:child_process";
import { existsSync, globSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const OUTPUT = "THIRD-PARTY-LICENSES.txt";
/** Texts that we keep ourselves, because the packages do not bring them. */
const KEPT = "src-tauri/licenses";

/** The systems that .github/workflows/installers.yml builds for. */
const SYSTEMS = [
  "x86_64-pc-windows-msvc",
  "aarch64-apple-darwin",
  "x86_64-apple-darwin",
  "x86_64-unknown-linux-gnu",
];

/**
 * Those that fit an app under the MIT license, with what their files are called and what their
 * texts say. If a package offers several, the first one whose text it brings is used.
 */
const LICENSES = {
  MIT: { file: /mit/i, text: /Permission is hereby granted, free of charge/ },
  Zlib: { file: /zlib/i, text: /provided 'as-is'/ },
  "BSD-3-Clause": { file: /bsd-3/i, text: /Redistribution and use[^]+Neither the name/ },
  "Unicode-3.0": { file: /unicode/i, text: /UNICODE LICENSE V3/ },
  "CC0-1.0": { file: /cc0/i, text: /CC0 1\.0 Universal/ },
  "Apache-2.0": { file: /apache/i, text: /TERMS AND CONDITIONS FOR USE/ },
  // Needs the text and a link to the source code, which are both in the file.
  "MPL-2.0": { file: /mpl/i, text: /Mozilla Public License Version 2\.0/i },
};
/** Offered by some packages next to one of those above. We do not use them. */
const NOT_USED = [/0bsd/i, /^unlicense/i, /llvm/i];

/** Crates without a license file, by their repository. The texts are from there. */
const KEPT_BY_REPOSITORY = {
  "https://github.com/dropbox/rust-alloc-no-stdlib": "alloc-no-stdlib.txt",
  "https://github.com/madsmtm/objc2": "objc2.txt",
  "https://github.com/OpenByteDev/dlopen2": "dlopen2.txt",
  "https://github.com/wravery/webview2-rs": "webview2-rs.txt",
};

/**
 * Crates also bring texts for code that they took from others: in one of their folders, or as a
 * comment in the code. The script looks for whole texts and stops at one in neither list.
 */
const TAKEN_FROM_OTHERS = {
  brotli: ["src/enc/entropy_encode.rs"],
  "brotli-decompressor": ["src/context.rs"],
  "futures-channel": ["src/mpsc/queue.rs"],
  glib: ["src/lib.rs"],
  "granit-parser": [".licenses/ChenYuheng-MIT", ".licenses/Ethiraric-MIT"],
  "is-wsl": ["src/lib.rs"],
  memoffset: ["src/raw_field.rs"],
  "regex-syntax": ["src/unicode_tables/LICENSE-UNICODE"],
  tao: ["src/keyboard.rs"],
};
const NOT_IN_THE_APP = {
  // The app uses the D-Bus of the system. This is only built with the feature "vendored".
  "libdbus-sys": /^vendor\//,
  // Only without the feature "gtk3".
  rfd: /^src\/backend\/xdg_desktop_portal\//,
  // Only without the feature "std".
  "tracing-core": /^src\/spin\//,
};

/** Only used for building, but a little of their own code or CSS ends up in the window. */
const BUILD_TOOLS = ["tailwindcss", "vite", "rolldown"];

const LICENSE_FILE = /^(un)?licen[cs]e|^copying|^copyright|^notice/i;
const CODE_FILE = /\.(rs|[chm]|cc|cpp|hpp|mm|s|asm|js)$/i;
const WHOLE_LICENSE =
  /permission is hereby granted|redistribution and use in|text of this notice|'as-is'|general public license/i;

const problems = [];

function read(file) {
  const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/^\n+|\n+$/g, "");
}

/**
 * What an expression such as "(MIT OR Apache-2.0) AND Unicode-3.0" lets us choose from, best
 * first: [["MIT", "Unicode-3.0"], ["Apache-2.0", "Unicode-3.0"]]. Licenses that we do not know
 * are left out, so nothing may be left.
 */
function choices(expression) {
  const words = expression.replaceAll("/", " OR ").match(/[()]|[^\s()]+/g) ?? [];
  const names = Object.keys(LICENSES);
  const either = () => {
    const all = both();
    while (words[0] === "OR") all.push(...(words.shift(), both()));
    return all;
  };
  const both = () => {
    let all = one();
    while (words[0] === "AND") {
      const next = (words.shift(), one());
      all = all.flatMap((some) => next.map((more) => [...some, ...more]));
    }
    return all;
  };
  const one = () => {
    const word = words.shift();
    if (word === "(") {
      const inside = either();
      return words.shift() === ")" ? inside : [];
    }
    if (words[0] === "WITH") return (words.splice(0, 2), []);
    return names.includes(word) ? [[word]] : [];
  };
  const all = either();
  const worst = (choice) => Math.max(...choice.map((name) => names.indexOf(name)));
  return words.length > 0 ? [] : all.sort((a, b) => worst(a) - worst(b));
}

/** The texts at the top of a package, without those of licenses that we do not use. */
function textsIn(folder, used) {
  const others = Object.keys(LICENSES).filter((name) => !used.includes(name));
  const unwanted = [...NOT_USED, ...others.map((name) => LICENSES[name].file)];
  return readdirSync(folder)
    .filter((name) => LICENSE_FILE.test(name) && !name.endsWith(".spdx"))
    .filter((name) => !unwanted.some((pattern) => pattern.test(name)))
    .sort()
    .map((name) => read(join(folder, name)));
}

/** Of a file with code the comments about a license, of any other file everything. */
function notices(file, about) {
  const text = read(file);
  if (!CODE_FILE.test(file)) return text;
  // A block of //, of /// or //!, or between /* and */.
  const blocks = /(?:^[ \t]*\/\/(?![/!]).*\n?)+|(?:^[ \t]*\/\/[/!].*\n?)+|\/\*[^]*?\*\//gm;
  const comments = text.match(blocks) ?? [];
  return comments
    .filter((comment) => about.test(comment))
    .map((comment) => comment.replace(/^[ \t]*(?:\/\/[/!]?|\/?\*+\/?) ?/gm, "").trim())
    .join("\n\n");
}

/** Stops at a text in a folder or in the code of a crate that nobody has looked at yet. */
function lookForMore({ name, version, folder }, texts) {
  const onOneLine = (text) => text.replace(/\s+/g, " ");
  const known = onOneLine(texts);
  const entries = readdirSync(folder, { recursive: true, withFileTypes: true });
  for (const entry of entries.filter((entry) => entry.isFile())) {
    const file = join(entry.parentPath, entry.name);
    const path = relative(folder, file).replaceAll("\\", "/");
    if (!path.includes("/") || /^(tests?|benches|examples)\//.test(path)) continue;
    if (TAKEN_FROM_OTHERS[name]?.includes(path) || NOT_IN_THE_APP[name]?.test(path)) continue;
    if (!CODE_FILE.test(path) && !LICENSE_FILE.test(entry.name)) continue;
    if (!known.includes(onOneLine(notices(file, WHOLE_LICENSE)))) {
      problems.push(`${name} ${version} has another license in ${path}. Is that in the app?`);
    }
  }
}

function cargo(...args) {
  const stdio = ["ignore", "pipe", "inherit"];
  const options = { cwd: "src-tauri", encoding: "utf8", maxBuffer: 1 << 28, stdio };
  return execFileSync("cargo", args, options);
}

/** Every crate that is linked into the program on one of the systems. */
function crates() {
  const tree = ["tree", "--locked", "--edges", "normal,no-proc-macro", "--prefix", "none"];
  const linked = new Set(
    SYSTEMS.flatMap((system) => cargo(...tree, "--target", system).match(/^\S+ v\S+/gm)),
  );
  const { packages } = JSON.parse(cargo("metadata", "--locked", "--format-version", "1"));
  return packages
    .filter(({ name, version, source }) => source && linked.has(`${name} v${version}`))
    .map(({ name, version, license, repository, manifest_path }) => ({
      name,
      version,
      license,
      address: `https://crates.io/crates/${name}/${version}`,
      folder: dirname(manifest_path),
      kept: KEPT_BY_REPOSITORY[repository?.replace(/\/$/, "")],
    }));
}

/** Every npm package that is packed into the window. */
function npmPackages() {
  const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"));
  const start = "node_modules/";
  const paths = Object.keys(packages).filter((path) => path && !packages[path].dev);
  const shipped = [...paths, ...BUILD_TOOLS.map((name) => start + name)];

  // Vite packs whatever the app imports, even if package.json only lists it for development.
  const files = globSync("src/**/*.{ts,tsx,css}").filter((file) => !/\.test\.|test-/.test(file));
  const imports = /(?:from|import)\s*\(?\s*["']((?:@[^/"']+\/)?[^./"'][^/"']*)/g;
  for (const file of files) {
    for (const [, name] of readFileSync(file, "utf8").matchAll(imports)) {
      if (!shipped.includes(start + name)) {
        problems.push(`${file} uses ${name}. Move it to "dependencies" in package.json.`);
      }
    }
  }

  return shipped.map((path) => {
    const name = path.slice(path.lastIndexOf(start) + start.length);
    const { version, license } = packages[path];
    const address = `https://www.npmjs.com/package/${name}/v/${version}`;
    return { name, version, license, address, folder: path };
  });
}

/**
 * Parts that no lock file knows, because they come with a tool. A version in the name of a file
 * is the one it was written for, so that it is looked at again when the tool is replaced.
 */
function keptParts() {
  const version = (text, pattern) => text.match(pattern)[1];
  const workflow = readFileSync(".github/workflows/installers.yml", "utf8");
  const lock = readFileSync("src-tauri/Cargo.lock", "utf8");
  const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"));
  const names = [
    `rust-${version(workflow, /RUST_VERSION: "(.+)"/)}.txt`,
    `webview2-com-sys-${version(lock, /name = "webview2-com-sys"\nversion = "(.+)"/)}.txt`,
    `tauri-cli-${packages["node_modules/@tauri-apps/cli"].version}.txt`,
    "esbuild.txt",
  ];
  return names.flatMap((name) => {
    const file = `${KEPT}/${name}`;
    if (existsSync(file)) return [read(file)];
    problems.push(`${file} is missing. Look what the new version contains, and renew the old file.`);
    return [];
  });
}

/** Packages with the same text share one part of the file. */
const parts = new Map();
for (const one of [...crates(), ...npmPackages()]) {
  const { name, version, license, address, folder, kept } = one;
  const allowed = choices(license ?? "");
  if (allowed.length === 0) {
    problems.push(`${name} ${version} is under "${license}". If that fits, add it to LICENSES.`);
    continue;
  }
  const taken = TAKEN_FROM_OTHERS[name] ?? [];
  const more = taken.map((file) => notices(join(folder, file), /copyright/i));
  const texts = allowed.map((used) => {
    const own = textsIn(folder, used);
    if (own.length === 0 && kept) own.push(read(`${KEPT}/${kept}`));
    // After the license of Vite come those of what it is made of, which is not in the app.
    const [start] = own.join("\n\n").split("\n\n# Licenses of bundled dependencies");
    const text = [start, ...more].join("\n\n");
    return used.every((license) => LICENSES[license].text.test(text)) ? text : null;
  });
  const text = texts.find(Boolean);
  if (!text) {
    problems.push(`${name} ${version} brings no text for "${license}". Add the one of its repository to ${KEPT}.`);
    continue;
  }
  if (address.startsWith("https://crates.io/")) lookForMore(one, text);
  parts.set(text, [...(parts.get(text) ?? []), `${name} ${version} (${license})\n  ${address}`]);
}

const order = (a, b) => (a < b ? -1 : 1);
const sections = [...parts]
  .map(([text, packages]) => `${packages.sort(order).join("\n")}\n\n${text}`)
  .sort(order);
const head = `Skill Switchboard is under the MIT license:
https://github.com/fncberry/skill-switchboard/blob/main/LICENSE

It contains the software below, some of it only on Windows, macOS or Linux. Each part names
the software, says where its source code is, and has the text of its license.

The logos in the window are not under the MIT license. The one of Claude is a trademark of
Anthropic, the one of OpenAI a trademark of OpenAI, and the one of Antigravity a trademark of
Google. They only say which tool is meant. Skill Switchboard is an independent project, not
affiliated with these companies.`;
const content = `${[head, ...keptParts(), ...sections].join(`\n\n${"=".repeat(80)}\n\n`)}\n`;

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
if (!process.argv.includes("--check")) {
  writeFileSync(OUTPUT, content);
  console.log(`${OUTPUT} has ${parts.size} texts.`);
} else if (!existsSync(OUTPUT) || readFileSync(OUTPUT, "utf8") !== content) {
  console.error(`${OUTPUT} no longer fits the dependencies. Run "npm run licenses" and commit the result.`);
  process.exit(1);
}
