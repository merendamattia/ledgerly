#!/usr/bin/env bun
// Repository hooks, run by Bun only (replaces the Python pre-commit framework).
//   bun scripts/check.ts            -> checks staged files (git pre-commit hook)
//   bun scripts/check.ts --all      -> checks every tracked file (CI)
//   bun scripts/check.ts commit-msg <file>  -> Conventional Commit subject (git commit-msg hook)
// ponytail: checks the working-tree copy of staged files, not the index blob;
// partial staging (`git add -p`) can pass a line the commit doesn't contain.
import { $ } from "bun";

const TYPES = "feat|fix|docs|style|refactor|test|chore|ci|build|perf|ops|merge|revert";
const SUBJECT = new RegExp(`^(${TYPES})(\\([^)]+\\))?!?: .+`);
const MAX_ADDED_BYTES = 500 * 1024;

const [mode, arg] = Bun.argv.slice(2);
const root = (await $`git rev-parse --show-toplevel`.text()).trim();
process.chdir(root);

if (mode === "commit-msg") {
  const subject = (await Bun.file(arg).text()).split("\n").find((line) => line && !line.startsWith("#")) ?? "";
  if (!SUBJECT.test(subject) && !subject.startsWith("Merge ")) {
    console.error(`Not a Conventional Commit: "${subject}"\nExpected <${TYPES}>(scope)?!: subject`);
    process.exit(1);
  }
  process.exit(0);
}

const all = mode === "--all";
const lines = (out: string) => out.split("\n").filter(Boolean);
const files = lines(
  all ? await $`git ls-files`.text() : await $`git diff --cached --name-only --diff-filter=ACMR`.text(),
);
const added = all ? [] : lines(await $`git diff --cached --name-only --diff-filter=A`.text());
const problems: string[] = [];

for (const path of files) {
  const file = Bun.file(path);
  if (!(await file.exists())) continue;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.subarray(0, 8000).includes(0)) continue; // binary
  const text = new TextDecoder().decode(bytes);

  text.split("\n").forEach((line, i) => {
    if (/[ \t]+\r?$/.test(line)) problems.push(`${path}:${i + 1} trailing whitespace`);
    if (/^(<{7}|>{7})( |$)|^={7}$/.test(line)) problems.push(`${path}:${i + 1} merge conflict marker`);
  });
  if (text.length > 0 && (!text.endsWith("\n") || text.endsWith("\n\n"))) {
    problems.push(`${path} must end with exactly one newline`);
  }
  try {
    if (/\.ya?ml$/.test(path)) Bun.YAML.parse(text);
    if (path.endsWith(".json")) JSON.parse(text);
  } catch (error) {
    problems.push(`${path} does not parse: ${(error as Error).message}`);
  }
}
for (const path of added) {
  if (Bun.file(path).size > MAX_ADDED_BYTES) problems.push(`${path} is larger than 500 KB`);
}

const touches = (prefix: string, ext: RegExp) => all || files.some((f) => f.startsWith(prefix) && ext.test(f));
if (touches("src/frontend/", /\.(ts|tsx|js|jsx|mjs)$/)) {
  const lint = await $`bun --bun eslint`.cwd("src/frontend").nothrow(); // not `bun run lint`: its prelint rewrites release-info.ts
  if (lint.exitCode !== 0) problems.push("eslint (frontend) failed");
}
if (touches("src/backend/", /\.ts$/)) {
  const tsc = await $`bun run typecheck`.cwd("src/backend").nothrow();
  if (tsc.exitCode !== 0) problems.push("tsc --noEmit (backend) failed");
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`check: ${files.length} file(s) ok`);
