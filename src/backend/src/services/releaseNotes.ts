import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { AppError } from "../core/errors.ts";
import { logger } from "../core/logger.ts";

// CHANGELOG.md is the only source of release notes. The backend image ships the file at the
// same repository-relative path (/app/CHANGELOG.md), so the notes always belong to the code
// this process runs, whichever commit was deployed.
const changelogPath = fileURLToPath(new URL("../../../../CHANGELOG.md", import.meta.url));

export type ReleaseSection = {
  title: string;
  items: string[];
};

export type ReleaseInfo = {
  version: string;
  date: string | null;
  sections: ReleaseSection[];
};

const releaseHeadingPattern =
  /^(?:\[)?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?)(?:\])?(?:\([^)]*\))?(?:\s+\((\d{4}-\d{2}-\d{2})\))?\s*$/;
const sectionHeadingPattern = /^#{1,6}\s+(.+?)\s*$/;
const changeItemPattern = /^\s*[-*+]\s+(.+?)\s*$/;

function releaseHeading(line: string): { version: string; date: string | null } | null {
  const heading = line.match(sectionHeadingPattern);
  if (!heading) return null;

  const release = heading[1].trim().match(releaseHeadingPattern);
  if (!release) return null;

  return { version: release[1], date: release[2] ?? null };
}

function cleanMarkdown(value: string): string {
  return value
    .replace(/\[([^\]]+)\]\([^)]*\)/g, (_, label: string) =>
      /^[0-9a-f]{6,40}$/i.test(label.trim()) ? "" : label,
    )
    .replace(/\(\s*\)/g, "")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parses the newest semantic-release section from a Markdown changelog. */
export function parseLatestRelease(changelog: string): ReleaseInfo {
  const lines = changelog.replace(/\r\n?/g, "\n").split("\n");
  // The first heading after an optional "# Changelog" title must be the newest release: a
  // malformed one fails instead of falling through to an older release below it.
  const start = lines.findIndex(
    (line) => sectionHeadingPattern.test(line) && !/^#\s+Changelog\s*$/i.test(line),
  );
  const release = start === -1 ? null : releaseHeading(lines[start]);
  if (!release) {
    throw new Error("CHANGELOG.md does not contain a semantic release heading");
  }

  const sections: ReleaseSection[] = [];
  let currentSection: ReleaseSection | null = null;

  for (const line of lines.slice(start + 1)) {
    if (releaseHeading(line)) break;

    const heading = line.match(sectionHeadingPattern);
    if (heading) {
      currentSection = { title: cleanMarkdown(heading[1]), items: [] };
      sections.push(currentSection);
      continue;
    }

    const item = line.match(changeItemPattern);
    if (item && currentSection) {
      currentSection.items.push(cleanMarkdown(item[1]));
      continue;
    }

    if (currentSection && currentSection.items.length > 0 && line.trim()) {
      const continuation = cleanMarkdown(line);
      if (continuation) {
        const index = currentSection.items.length - 1;
        currentSection.items[index] = `${currentSection.items[index]} ${continuation}`;
      }
    }
  }

  return {
    ...release,
    sections: sections.filter((section) => section.items.length > 0),
  };
}

// The image's CHANGELOG.md never changes while the process runs: read it once. A new deploy is a
// new process, so the cached release changes exactly with the deploy.
const releaseByPath = new Map<string, ReleaseInfo>();

/**
 * The release this backend serves: the first release of the CHANGELOG.md shipped in its image.
 * Missing or unparseable notes are a 503, never an older release.
 */
export async function getCurrentRelease(path = changelogPath): Promise<ReleaseInfo> {
  const cached = releaseByPath.get(path);
  if (cached) return cached;
  try {
    const release = parseLatestRelease(await readFile(path, "utf8"));
    releaseByPath.set(path, release);
    return release;
  } catch (error) {
    logger.error("Release notes unavailable", { path, error: String(error) });
    throw new AppError(503, "Release notes unavailable");
  }
}
