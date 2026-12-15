/**
 * semantic-release for the mapvx Claude Code plugin.
 *
 * Each push to main reads the commits since the last tag (Conventional Commits with an optional
 * gitmoji, as commitlint enforces) and, when one calls for it, releases: the version goes into
 * plugin/.claude-plugin/plugin.json (what Claude Code installs and compares to update) and
 * package.json, CHANGELOG.md gets the notes, a ":bookmark: chore(release)" commit lands on main,
 * and the vX.Y.Z tag and GitHub release are published. Nothing goes to npm.
 *
 * feat → minor, fix/perf/refactor → patch, a "!" or a BREAKING CHANGE footer → major; docs,
 * style, test, ci, build and chore release nothing.
 */

// An optional leading gitmoji, ":shortcode:" or a glyph, kept out of the subject.
const parserOpts = {
  headerPattern: /^(?::\w+:\s+|[^\w\s:]+\s+)?(\w*)(?:\(([^)]*)\))?!?: (.*)$/u,
  breakingHeaderPattern: /^(?::\w+:\s+|[^\w\s:]+\s+)?(\w*)(?:\(([^)]*)\))?!: (.*)$/u,
  headerCorrespondence: ["type", "scope", "subject"],
  noteKeywords: ["BREAKING CHANGE", "BREAKING-CHANGE"],
}

const SECTIONS = {
  feat: "Features",
  fix: "Bug Fixes",
  perf: "Performance Improvements",
  refactor: "Code Refactoring",
}

module.exports = {
  tagFormat: "v${version}",
  branches: ["main"],
  plugins: [
    [
      "@semantic-release/commit-analyzer",
      {
        preset: "conventionalcommits",
        parserOpts,
        releaseRules: [
          { breaking: true, release: "major" },
          { revert: true, release: "patch" },
          { type: "feat", release: "minor" },
          { type: "fix", release: "patch" },
          { type: "perf", release: "patch" },
          { type: "refactor", release: "patch" },
          { type: "docs", release: false },
          { type: "style", release: false },
          { type: "test", release: false },
          { type: "ci", release: false },
          { type: "build", release: false },
          { type: "chore", release: false },
        ],
      },
    ],
    [
      "@semantic-release/release-notes-generator",
      {
        preset: "conventionalcommits",
        parserOpts,
        presetConfig: {
          types: Object.entries(SECTIONS).map(([type, section]) => ({ type, section })),
        },
      },
    ],
    [
      "@semantic-release/changelog",
      {
        changelogFile: "CHANGELOG.md",
        changelogTitle:
          "# Changelog\n\nEvery version of the `mapvx` plugin. semantic-release writes each new section from the commits on `main`; the sections up to 0.7.0 were written by hand.",
      },
    ],
    // package.json and package-lock.json; the plugin is never published to npm.
    ["@semantic-release/npm", { npmPublish: false }],
    [
      "@semantic-release/exec",
      { prepareCmd: "node scripts/set-version.mjs ${nextRelease.version}" },
    ],
    [
      "@semantic-release/git",
      {
        assets: [
          "CHANGELOG.md",
          "package.json",
          "package-lock.json",
          "plugin/.claude-plugin/plugin.json",
        ],
        message:
          ":bookmark: chore(release): ${nextRelease.version} [skip ci]\n\n${nextRelease.notes}",
      },
    ],
    [
      "@semantic-release/github",
      { successComment: false, failComment: false, releasedLabels: false },
    ],
  ],
}
