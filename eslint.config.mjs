import js from "@eslint/js"
import eslintConfigPrettier from "eslint-config-prettier"
import globals from "globals"
import tseslint from "typescript-eslint"

// Formatting is Prettier's (eslint-config-prettier turns the conflicting rules off); ESLint
// looks for mistakes only.
export default tseslint.config(
  {
    ignores: [
      "node_modules/**",
      "coverage/**",
      ".scannerwork/**",
      ".claude/**",
      // Built or vendored, committed on purpose.
      "plugin/dist/**",
      "plugin/viewer/vendor/**",
      "plugin/.claude-plugin/types/**",
      "widget/generated.js",
      // The documentation site has its own toolchain (astro check); its build output and
      // dependencies are not the plugin's.
      "docs/node_modules/**",
      "docs/dist/**",
      "docs/.astro/**",
      "docs/src/**",
      "docs/astro.config.mjs",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // The viewer page and the widgets run in the browser.
    files: [
      "plugin/viewer/**/*.js",
      "widget/**/*.js",
      "widget-metrics/**/*.js",
      "widget-appearance/**/*.js",
    ],
    languageOptions: { sourceType: "script", globals: { ...globals.browser } },
  },
  {
    files: ["widget/**/*.js", "widget-metrics/**/*.js", "widget-appearance/**/*.js"],
    languageOptions: { sourceType: "module" },
  },
  {
    // The server, the scripts, the tests and the tool configs run in Node.
    files: [
      "server/**/*.ts",
      "scripts/**/*.{js,mjs,cjs,ts}",
      "test/**/*.ts",
      "docs/capture/**/*.{js,mjs}",
      "*.{js,mjs,cjs}",
    ],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // The capture harness's host page runs in the browser.
    files: ["docs/capture/host.js"],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ["**/*.cjs"],
    languageOptions: { sourceType: "commonjs" },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" },
      ],
    },
  },
  eslintConfigPrettier
)
