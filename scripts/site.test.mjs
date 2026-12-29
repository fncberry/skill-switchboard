// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { withRelease } from "./site.mjs";

const page = readFileSync("site/index.html", "utf8");
const names = [
  "Skill.Switchboard_1.2.3_x64-setup.exe",
  "Skill.Switchboard_1.2.3_universal.dmg",
  "Skill.Switchboard_1.2.3_amd64.deb",
  "Skill.Switchboard-1.2.3-1.x86_64.rpm",
];
const release = (files) => ({
  tag_name: "v1.2.3",
  assets: files.map((name) => ({ name, browser_download_url: `https://example.com/v1.2.3/${name}` })),
});

test("every download link and the version follow the release", () => {
  const html = withRelease(page, release(names));
  const links = [...html.matchAll(/<a data-os="(\w+)"[^>]* href="([^"]+)"/g)].map((link) => [link[1], link[2]]);
  expect(links).toEqual([
    ["windows", `https://example.com/v1.2.3/${names[0]}`],
    ["mac", `https://example.com/v1.2.3/${names[1]}`],
    ["deb", `https://example.com/v1.2.3/${names[2]}`],
    ["rpm", `https://example.com/v1.2.3/${names[3]}`],
  ]);
  expect(html).toContain('<span class="version">v1.2.3</span>');
  // Nothing else on the page may name a version of the app.
  expect(html.replaceAll("1.2.3", "")).not.toMatch(/v\d+\.\d+\.\d+|Switchboard[_-]\d/);
});

test("a release without all four files is not published on the site", () => {
  expect(() => withRelease(page, release(names.slice(1)))).toThrow("_x64-setup.exe");
  expect(() => withRelease(page, release([...names, "Other_1.2.3_amd64.deb"]))).toThrow("found 2");
});

test("a page that no longer has the links is noticed", () => {
  expect(() => withRelease(page.replace('data-os="rpm"', ""), release(names))).toThrow("rpm");
});
