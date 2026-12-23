// Copies what the site shares with the rest of the repository into site/, the
// only folder that's served: the library, and the README's description of the
// format. Run it after changing either. --check only says whether it's needed.
import { readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

const readme = read("README.md");
const start = readme.indexOf("\n## Format\n");
const end = readme.indexOf("\n## Install\n");
if (start < 0 || end < start) throw new Error('README.md needs "## Format" before "## Install"');

const files: Record<string, string> = {
  "site/lib/dd-json.ts": read("dd-json.ts"),
  "site/format.md": `---
description: How dd-json numbers its values, and what each @ reference points to.
---

# The dd-json format

<!-- Made from README.md by scripts/sync-site.ts: change it there. -->
${readme.slice(start + "\n## Format\n".length, end).replace(/^###/gm, "##")}`,
};

let stale = false;
for (const [path, content] of Object.entries(files)) {
  let current: string | undefined;
  try { current = read(path); } catch {}
  if (current === content) continue;
  if (process.argv.includes("--check")) {
    console.error(`${path} is out of date: run bun scripts/sync-site.ts`);
    stale = true;
  } else {
    writeFileSync(new URL(path, root), content);
    console.log(`wrote ${path}`);
  }
}
if (stale) process.exit(1);
