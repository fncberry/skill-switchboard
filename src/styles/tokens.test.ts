import { expect, test } from "vitest";
import { THEMES } from "../api";
import css from "./tokens.css?raw";

type Colors = Record<string, string>;

/** Text needs 4.5 (WCAG 1.4.3), outlines and marks need 3 (WCAG 1.4.11). */
const PAIRS: [minimum: number, color: string, behind: string][] = [
  [4.5, "ink", "side list page pick hover info bad-soft"],
  [4.5, "soft", "side list page pick hover"],
  [4.5, "off", "list hover"],
  [4.5, "on", "side list page pick hover"],
  [4.5, "on-ink", "on"],
  [4.5, "bad", "list page pick hover bad-soft"],
  // The answer that deletes something.
  [4.5, "page", "bad"],
  // The icon of a tool where a skill is off.
  [3, "off", "pick"],
  [3, "edge", "side list page pick hover info bad-soft"],
  // The outline of what has the focus.
  [3, "on", "bad-soft info"],
  [3, "bad", "page bad-soft"],
];

/** The colors of every theme, by its name and "light" or "dark". */
function readThemes() {
  const themes: Record<string, Colors> = {};
  const [colors] = css.split("@theme");
  for (const [, dark, name, body] of colors.matchAll(
    /(@media \(prefers-color-scheme: dark\) \{\s*(?::root,\s*)?)?\[data-theme="(\w+)"\] \{([^}]*)\}/g,
  )) {
    themes[`${name} ${dark ? "dark" : "light"}`] = Object.fromEntries(
      [...body.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(([, color, value]) => [color, value]),
    );
  }
  return themes;
}

function luminance(color: string) {
  const [red, green, blue] = [1, 3, 5]
    .map((at) => parseInt(color.slice(at, at + 2), 16) / 255)
    .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string) {
  const [dark, light] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

const themes = readThemes();

/** The colors that are mixed from others, such as "85% of on with ink". */
const MIXES = [
  ...css.matchAll(
    /--color-([\w-]+): color-mix\(in srgb, var\(--([\w-]+)\) (\d+)%, var\(--([\w-]+)\)\);/g,
  ),
].map(([, name, color, percent, other]) => ({ name, color, share: Number(percent) / 100, other }));

function mix(one: string, other: string, share: number) {
  const parts = [1, 3, 5].map((at) => {
    const [a, b] = [one, other].map((color) => parseInt(color.slice(at, at + 2), 16));
    return Math.round(a * share + b * (1 - share));
  });
  return `#${parts.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

test("every theme has the same colors, for light and for dark", () => {
  const expected = THEMES.flatMap((theme) => [`${theme} dark`, `${theme} light`]);
  expect(Object.keys(themes).sort()).toEqual(expected.sort());
  const used = [...css.matchAll(/--color-[\w-]+: var\(--([\w-]+)\);/g)].map(([, color]) => color);
  expect(used).toContain("on-ink");
  for (const [name, colors] of Object.entries(themes)) {
    expect(Object.keys(colors).sort(), name).toEqual(used.sort());
  }
});

test("contrast themes of the system replace every color", () => {
  const block = css.match(/@media \(forced-colors: active\) \{\s*:root \{([^}]*)\}/)![1];
  const replaced = [...block.matchAll(/--([\w-]+): [A-Z]\w+;/g)].map(([, color]) => color);
  expect(replaced.sort()).toEqual(Object.keys(themes["modern light"]).sort());
});

test("without a choice the colors are those of the default theme", () => {
  expect(css.match(/:root,\s*\[data-theme="modern"\] \{/g)).toHaveLength(2);
});

test.each(Object.entries(themes))("filled buttons can be read under the mouse in %s", (_, colors) => {
  const textOn: Record<string, string> = { "on-hover": "on-ink", "bad-hover": "page" };
  expect(MIXES.map(({ name }) => name)).toEqual(Object.keys(textOn));
  for (const { name, color, share, other } of MIXES) {
    const behind = mix(colors[color], colors[other], share);
    expect(contrast(colors[textOn[name]], behind), name).toBeGreaterThanOrEqual(4.5);
  }
});

test.each(Object.entries(themes))("text and outlines stand out in %s", (_, colors) => {
  const tooFaint = PAIRS.flatMap(([minimum, color, behind]) =>
    behind
      .split(" ")
      .filter((back) => contrast(colors[color], colors[back]) < minimum)
      .map((back) => `${color} on ${back}: ${contrast(colors[color], colors[back]).toFixed(2)}`),
  );
  expect(tooFaint).toEqual([]);
});
