import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface LockEntry {
  bundleDependencies?: string[];
}

const lock = JSON.parse(
  readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"),
) as { packages: Record<string, LockEntry> };

describe("package-lock.json", () => {
  // Without these entries npm has to download the parent's tarball to find
  // them, which npm 12 refuses (EALLOWREMOTE), so Renovate cannot update the
  // lockfile on any pull request.
  it("lists every bundled dependency under the package that bundles it", () => {
    const missing = Object.entries(lock.packages).flatMap(([path, entry]) =>
      (entry.bundleDependencies ?? [])
        .map((name) => `${path}/node_modules/${name}`)
        .filter((bundled) => !(bundled in lock.packages)),
    );

    expect(missing).toEqual([]);
  });
});
