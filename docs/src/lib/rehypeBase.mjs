// Prefixes the site's base to root-relative links and images in Markdown/MDX, so content is
// written as `/guides/security/` and works under /claude-plugin/ and /develop/claude-plugin/.
// Links that already carry the base, protocol-relative ones (`//host`) and anchors are left alone.
// Components in MDX (`<LinkCard href="/use-cases/accessible-routes/" />`) get the same treatment on their `href`.
// A skill's SKILL.md links its other files by name (`[checks.md](checks.md)`): the skill's page
// shows each one in a section with the id `file-<name>`, so in a skill's files (plugin/skills/)
// those links become anchors. Anywhere else such a link is left as it is.

/**
 * Adds the base to one root-relative link. Safe to call twice on the same link.
 * @param {string} base
 * @param {string} value
 */
export const withBase = (base, value) => {
  const prefix = base.replace(/\/$/, "")
  return typeof value === "string" &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.startsWith(`${prefix}/`)
    ? `${prefix}${value}`
    : value
}

/** @param {{ base: string }} options */
export const rehypeBase = ({ base }) => {
  /** @param {string} value */
  const fix = (value) => withBase(base, value)
  /** @param {any} node @param {boolean} skill */
  const visit = (node, skill) => {
    if (node.type === "element") {
      if (node.tagName === "a" && node.properties?.href) {
        const sibling = skill && /^([\w-]+)\.md$/.exec(String(node.properties.href))
        node.properties.href = sibling ? `#file-${sibling[1]}` : fix(node.properties.href)
      }
      if (node.tagName === "img" && node.properties?.src) node.properties.src = fix(node.properties.src)
    }
    if (node.type === "mdxJsxFlowElement" || node.type === "mdxJsxTextElement") {
      for (const attribute of node.attributes ?? []) {
        if (attribute.type === "mdxJsxAttribute" && attribute.name === "href") {
          attribute.value = fix(attribute.value)
        }
      }
    }
    for (const child of node.children ?? []) visit(child, skill)
  }
  return (/** @type {any} */ tree, /** @type {any} */ file) => {
    const source = String(file?.path ?? file?.history?.[0] ?? "").replaceAll("\\", "/")
    visit(tree, source.includes("/plugin/skills/"))
  }
}
