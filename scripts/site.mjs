// Points the download links of the site at a release: node scripts/site.mjs <release.json>
// GitHub runs this just before it publishes the site (.github/workflows/site.yml), so visitors
// get the newest files and their browsers never have to ask GitHub which ones those are.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const page = fileURLToPath(new URL("../site/index.html", import.meta.url));

// The end of the file name for each data-os in site/index.html.
const files = {
  windows: "_x64-setup.exe",
  mac: "_universal.dmg",
  deb: "_amd64.deb",
  rpm: ".x86_64.rpm",
};

/** The page with the version and files of `release`, which is what GitHub's API answers. */
export function withRelease(html, release) {
  const put = (before, value) => {
    const place = new RegExp(`(?<=${before})[^"<]+`, "g");
    const found = html.match(place)?.length ?? 0;
    if (found !== 1) throw new Error(`Expected ${before} once in the page, found it ${found} times.`);
    if (!/^[\w.:/+-]+$/.test(value)) throw new Error(`Unexpected characters in ${value}`);
    html = html.replace(place, value);
  };
  put('<span class="version">', release.tag_name);
  for (const [os, end] of Object.entries(files)) {
    const matching = release.assets.filter((asset) => asset.name.endsWith(end));
    if (matching.length !== 1) {
      throw new Error(`Expected one file ending in ${end} in ${release.tag_name}, found ${matching.length}.`);
    }
    put(`<a data-os="${os}"[^>]* href="`, matching[0].browser_download_url);
  }
  return html;
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const release = JSON.parse(readFileSync(process.argv[2], "utf8"));
  writeFileSync(page, withRelease(readFileSync(page, "utf8"), release));
  console.log(`The site now links to ${release.tag_name}.`);
}
