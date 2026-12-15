// What must never reach a file of the documentation: the viewer's launch key (the fragment of its
// address), tokens, api keys and email addresses. Every capture goes through this before it is
// written; test/docsCoverage.test.ts checks the captured files again.
export const redact = (text) =>
  text
    .replace(/(https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\/[^\s"#]*)#[^\s"]+/g, "$1#…")
    .replace(/\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}\b/g, "[token]")
    .replace(/\bAIza[\w-]{30,}\b/g, "[api key]")
    .replace(/\b(?:sk|pk|key)_[A-Za-z0-9]{16,}\b/g, "[api key]")
    .replace(/\bsk-ant-[\w-]{10,}\b/g, "[api key]")
    // An address ends in a letter TLD; an SSH remote (git@github.com:) and a package spec
    // (name@1.2.3) are not addresses.
    .replace(/(?<![\w.+-])(?!git@)[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/gi, "[email]")
