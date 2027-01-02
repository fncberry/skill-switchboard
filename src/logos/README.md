# Logos

These are not under the MIT license of this project. They are trademarks of their owners, and only
here to say which tool a tab is about. Skill Switchboard is not affiliated with any of them.

| File | Owner | From |
|---|---|---|
| `claude.svg` | Anthropic | "Claude Spark - Clay" in https://www.anthropic.com/press-kit |
| `openai-black.svg`, `openai-white.svg` | OpenAI | "OAI_OpenAI-Blossom" in "OpenAI logos" on https://openai.com/brand/ |
| `antigravity.svg` | Google | "antigravity-symbol-full-color" on https://antigravity.google/press/ |

They were downloaded on 2026-12-30. Do not change them: no other colors or shapes, and no cropping,
also not of the empty space around them.

If an owner does not want its logo here:

1. Delete the file, and its import and its line in `LOGOS` in `src/components/ViewIcon.tsx`. The tab
   then shows our own drawing, and no longer a small one before the count.
2. Take it out of the list of files in `src/AllTab.test.tsx` and of the table above. For OpenAI,
   also delete the check for the white file below that list.
3. Take its owner out of the text about the logos in `scripts/licenses.mjs`, `README.md` and
   `README.ko.md`, and run `npm run licenses`.
