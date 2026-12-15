# Contributing

The MapVX plugin for Claude Code is proprietary software (see [LICENSE](LICENSE)). Its source is
public so you can see what you install, but MapVX develops it: we do not accept code contributions
from outside MapVX, and pull requests from outside the team are closed without review.

## How you can help

- **Report a bug or ask for a feature** in an issue: what you did, what you expected, what happened,
  and the plugin version (`version` in `plugin/.claude-plugin/plugin.json`). Under the license's
  "Feedback" section, MapVX may use what you suggest.
- **Report a security problem** privately, as [SECURITY.md](SECURITY.md) says, never in an issue.
- **If you are a MapVX customer**, you can also go through your MapVX contact.

Never put real data in an issue: no api keys, tokens or passwords, no viewer address with its `#k=…`
launch key, and no client's places, metrics or content.

## For the MapVX team

You need Node.js 24 (the tests need 22.18 or later; CI uses 24).

```bash
npm install --omit=optional   # also installs the git hooks (husky)
npm run build                 # plugin/dist, plugin/viewer/vendor, the notices and plugin/LICENSE
npm test
claude --plugin-dir ./plugin  # try your copy in Claude Code
```

The README's "Development" section lists every script.

- `plugin/dist/`, `plugin/viewer/vendor/`, `plugin/THIRD_PARTY_NOTICES.md` and `plugin/LICENSE` are
  built files that are committed, because a plugin installs with no build step. After changing
  `server/`, `widget*/`, `scripts/build.mjs`, `LICENSE` or a dependency, run `npm run build` and
  commit what it writes. CI fails when they do not match the sources.
- Add or update tests in `test/` for what you change in `server/` or `widget/`.
- A new tool, skill or agent needs its entry in `docs/src/data/catalog.ts`, in Spanish and in
  English (`en`): `test/docsCoverage.test.ts` and the docs build check it.
- This repository is public: no client data, internal links, credentials or local paths in code,
  commits, pull requests or screenshots. Use invented data, labelled as such.

Commit messages follow Conventional Commits, with an optional gitmoji in front, checked by
commitlint on each commit (`:sparkles: feat(viewer): show the floor's places`). Releases come from
them (see "Releasing" in the README): `feat` makes a minor release, `fix`, `perf` and `refactor` a
patch; `docs`, `test`, `ci`, `build`, `style` and `chore` release nothing. Do not bump versions or
edit `CHANGELOG.md` by hand.
