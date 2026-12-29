// Collects the licenses of everything that is inside the installers in one file, which the
// installers bring along (see "resources" in tauri.conf.json):
//
//   npm run licenses              after a dependency has changed
//   npm run licenses -- --check   fails if the file no longer fits, and changes nothing
//
// It stops when a license is new to us or a text is missing, because then a person has to look.
import { execFileSync } from "node:child_process";
import { existsSync, globSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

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

/** Those that fit an app under the MIT license. If a package offers several, the first is used. */
const LICENSES = {
  MIT: /mit/i,
  Zlib: /zlib/i,
  "BSD-3-Clause": /bsd-3/i,
  "Unicode-3.0": /unicode/i,
  "CC0-1.0": /cc0/i,
  "Apache-2.0": /apache/i,
  // Needs the text and a link to the source code, which are both in the file.
  "MPL-2.0": /mpl/i,
};
/** Offered by some packages next to one of those above. We do not use them. */
const NOT_USED = { "0BSD": /0bsd/i, Unlicense: /^unlicense/i, LLVM: /llvm/i };

/** Crates without a license file, by their repository. The texts are from there. */
const KEPT_BY_REPOSITORY = {
  "https://github.com/dropbox/rust-alloc-no-stdlib": "alloc-no-stdlib.txt",
  "https://github.com/madsmtm/objc2": "objc2.txt",
  "https://github.com/OpenByteDev/dlopen2": "dlopen2.txt",
  "https://github.com/wravery/webview2-rs": "webview2-rs.txt",
};

/** Only used for building, but a little of their own code or CSS ends up in the window. */
const BUILD_TOOLS = ["tailwindcss", "vite", "rolldown"];

const problems = [];

function read(file) {
  const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/^\n+|\n+$/g, "");
}

/**
 * The licenses to follow for an expression such as "(MIT OR Apache-2.0) AND Unicode-3.0", or
 * null if it leaves only ones that we do not know.
 */
function choose(expression) {
  const words = expression.replaceAll("/", " OR ").match(/[()]|[^\s()]+/g) ?? [];
  const names = Object.keys(LICENSES);
  const either = () => {
    const choices = [both()];
    while (words[0] === "OR") choices.push((words.shift(), both()));
    const worst = (choice) => Math.max(...choice.map((name) => names.indexOf(name)));
    return choices.filter(Boolean).sort((a, b) => worst(a) - worst(b))[0] ?? null;
  };
  const both = () => {
    let needed = one();
    while (words[0] === "AND") {
      const next = (words.shift(), one());
      needed = needed && next && [...needed, ...next];
    }
    return needed;
  };
  const one = () => {
    const word = words.shift();
    if (word === "(") {
      const inside = either();
      words.shift();
      return inside;
    }
    if (words[0] === "WITH") return (words.splice(0, 2), null);
    return names.includes(word) ? [word] : null;
  };
  return either();
}

/** The texts in the folder of a package, without those of licenses that we do not use. */
function textsIn(folder, used) {
  const files = readdirSync(folder)
    .filter((name) => /^(un)?licen[cs]e|^copying|^copyright|^notice/i.test(name))
    .filter((name) => !name.endsWith(".spdx"))
    .sort();
  const known = Object.entries({ ...LICENSES, ...NOT_USED });
  const others = known.filter(([name]) => !used.includes(name)).map(([, pattern]) => pattern);
  const wanted = files.filter((file) => !others.some((pattern) => pattern.test(file)));
  // A package can offer two licenses, but bring only the text of one.
  const enough = wanted.some((file) => !/^copyright|^notice/i.test(file));
  return (enough ? wanted : files).map((file) => read(join(folder, file)));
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
 * Parts that no lock file knows, because they come with a tool. The name of each file has the
 * version it was written for, so that it is looked at again when the tool is replaced.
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
for (const { name, version, license, address, folder, kept } of [...crates(), ...npmPackages()]) {
  const used = license && choose(license);
  if (!used) {
    problems.push(`${name} ${version} is under "${license}". If that fits, add it to LICENSES.`);
    continue;
  }
  let texts = textsIn(folder, used);
  if (texts.length === 0 && kept) texts = [read(`${KEPT}/${kept}`)];
  if (texts.length === 0) {
    problems.push(`${name} ${version} brings no text. Add the one of its repository to ${KEPT}.`);
  }
  // After the license of Vite come those of what it is made of, which is not in the app.
  const [text] = texts.join("\n\n").split("\n\n# Licenses of bundled dependencies");
  parts.set(text, [...(parts.get(text) ?? []), `${name} ${version} (${license})\n  ${address}`]);
}

const order = (a, b) => (a < b ? -1 : 1);
const sections = [...parts]
  .map(([text, packages]) => `${packages.sort(order).join("\n")}\n\n${text}`)
  .sort(order);
const head = `Skill Switchboard is under the MIT license:
https://github.com/fncberry/skill-switchboard/blob/main/LICENSE

It contains the software below, some of it only on Windows, macOS or Linux. Each part names
the software, says where its source code is, and has the text of its license.`;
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
