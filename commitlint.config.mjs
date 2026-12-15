// Conventional Commits with an optional leading gitmoji, as ":sparkles: feat(viewer): …".
// The header pattern is the one semantic-release reads (.releaserc.cjs), so a commit that passes
// here is one the release understands.
export default {
  extends: ["@commitlint/config-conventional"],
  parserPreset: {
    parserOpts: {
      headerPattern: /^(?::\w+:\s+|[^\w\s:]+\s+)?(\w*)(?:\(([^)]*)\))?!?: (.*)$/u,
      breakingHeaderPattern: /^(?::\w+:\s+|[^\w\s:]+\s+)?(\w*)(?:\(([^)]*)\))?!: (.*)$/u,
      headerCorrespondence: ["type", "scope", "subject"],
    },
  },
  rules: {
    // Subjects name things as they are ("MapVX", "SDK", "CHANGELOG.md"), and release commits
    // carry their notes in the body.
    "subject-case": [0],
    "body-max-line-length": [0],
    "footer-max-line-length": [0],
    "header-max-length": [2, "always", 120],
  },
}
