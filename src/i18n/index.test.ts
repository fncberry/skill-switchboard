import { expect, test } from "vitest";
import { pickLanguage } from ".";

test.each([
  ["ko", "ko"],
  ["ko-KR", "ko"],
  ["ko_KR.UTF-8", "ko"],
  ["en-US", "en"],
  ["kok-IN", "en"],
  [null, "en"],
])("%s is shown in %s", (locale, language) => {
  expect(pickLanguage(locale)).toBe(language);
});
