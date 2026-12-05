import { afterAll, expect, test } from "bun:test";

// The bug only shows east of UTC: local midnight is the previous UTC day.
const previousTz = process.env.TZ;
process.env.TZ = "Europe/Rome";
afterAll(() => {
  if (previousTz === undefined) delete process.env.TZ;
  else process.env.TZ = previousTz;
});
const { parseSnapshotDay } = await import("./snapshotImport.ts");

test("parseSnapshotDay keeps the CSV calendar day in a UTC+ zone", () => {
  expect(parseSnapshotDay("2026-11-01")?.toISOString()).toBe("2026-11-01T00:00:00.000Z");
  expect(parseSnapshotDay("01/11/2026")?.toISOString()).toBe("2026-11-01T00:00:00.000Z");
  expect(parseSnapshotDay("not a date")).toBeNull();
});
