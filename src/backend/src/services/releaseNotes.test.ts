import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getCurrentRelease, parseLatestRelease } from "./releaseNotes.ts";

test("parses the first release across heading depths and grouped changes", () => {
  const changelog = `# Changelog

## [2.1.3](https://example.com/compare/v2.1.2...v2.1.3) (2026-08-31)

### Features

* **frontend:** show release notes ([abc123](https://example.com/commit/abc123))

### Bug Fixes

- **settings:** keep acknowledgements per user

# [2.1.2](https://example.com/compare/v2.1.1...v2.1.2) (2026-08-20)

### Features

* this older release must not be included
`;

  expect(parseLatestRelease(changelog)).toEqual({
    version: "2.1.3",
    date: "2026-08-31",
    sections: [
      {
        title: "Features",
        items: ["frontend: show release notes"],
      },
      {
        title: "Bug Fixes",
        items: ["settings: keep acknowledgements per user"],
      },
    ],
  });
});

test("parses a release without a date and stops before another release heading", () => {
  const changelog = `# Changelog

### [1.0.0](https://example.com/compare/v0.9.0...v1.0.0)

### BREAKING CHANGES

* drop the legacy endpoint

## 0.9.0 (2026-01-01)

### Features

* older note
`;

  expect(parseLatestRelease(changelog)).toEqual({
    version: "1.0.0",
    date: null,
    sections: [{ title: "BREAKING CHANGES", items: ["drop the legacy endpoint"] }],
  });
});

const twoReleases = `# Changelog

## [2.10.3](https://example.com/compare/v2.10.2...v2.10.3) (2026-12-08)

### Bug Fixes

* **accounts:** newest

## [2.10.2](https://example.com/compare/v2.10.1...v2.10.2) (2026-12-08)

### Bug Fixes

* **accounts:** older
`;

test("a malformed newest release heading fails instead of announcing the older release", () => {
  // Only the first (newest) heading is broken; the older 2.10.2 heading stays valid.
  for (const malformed of [
    twoReleases.replace("(2026-12-08)", "(2026-12-8)"),
    twoReleases.replace("[2.10.3]", "[2.x.3]"),
  ]) {
    expect(() => parseLatestRelease(malformed)).toThrow("semantic release heading");
  }
});

test("serves the newest release of a file and fails with 503 when it has none", async () => {
  const directory = await mkdtemp(join(tmpdir(), "ledgerly-release-"));
  try {
    const valid = join(directory, "CHANGELOG.md");
    const invalid = join(directory, "EMPTY.md");
    await writeFile(valid, twoReleases);
    await writeFile(invalid, "# Changelog\n");

    expect(await getCurrentRelease(valid)).toMatchObject({ version: "2.10.3", date: "2026-12-08" });
    await expect(getCurrentRelease(invalid)).rejects.toMatchObject({ status: 503 });
    await expect(getCurrentRelease(join(directory, "missing.md"))).rejects.toMatchObject({ status: 503 });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("serves the release of the repository CHANGELOG.md", async () => {
  const changelog = await Bun.file(new URL("../../../../CHANGELOG.md", import.meta.url)).text();
  expect(await getCurrentRelease()).toEqual(parseLatestRelease(changelog));
});
