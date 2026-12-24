// Keeps README.md honest: the scripts and paths it documents must exist.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const readme = readFileSync(path.join(root, "README.md"), "utf8");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));

/** Paths in the Project Structure tree, rebuilt from its indentation. */
function treePaths(): string[] {
  const tree = readme.split("## Project Structure")[1]?.match(/```\w*\n([\s\S]*?)```/)?.[1] ?? "";
  const parents: string[] = [];
  return tree.split("\n").flatMap((line) => {
    const m = line.match(/^((?:│ {3}| {4})*)[├└]── (\S+)/);
    if (!m) return [];
    const depth = m[1].length / 4;
    parents.length = depth;
    parents[depth] = m[2];
    return [parents.join("")];
  });
}

describe("README", () => {
  it("documents every npm script, and only ones that exist", () => {
    const documented = [...readme.matchAll(/npm run ([\w:-]+)/g)].map((m) => m[1]);
    expect([...new Set(documented)].sort()).toEqual(Object.keys(pkg.scripts).sort());
  });

  it("lists only paths that exist in the project structure", () => {
    const paths = treePaths();
    expect(paths).toContain("client/src/");
    // dist/ is build output, absent from a fresh checkout.
    const missing = paths.filter((p) => !p.startsWith("dist/") && !existsSync(path.join(root, p)));
    expect(missing).toEqual([]);
  });

  it("lists every tracked directory at each level the project structure expands", () => {
    const paths = treePaths();
    const files = execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8" }).split("\n");
    const dirs = new Set(
      files.flatMap((file) => [...file.matchAll(/\//g)].map((m) => file.slice(0, m.index + 1))),
    );
    // The root is always expanded; another directory is once a child of it is listed.
    const parentOf = (p: string) => p.replace(/[^/]+\/?$/, "");
    const expanded = new Set(["", ...paths.map(parentOf)]);
    const omitted = [...dirs].filter((d) => expanded.has(parentOf(d)) && !paths.includes(d));
    expect(omitted).toEqual([]);
  });
});

describe("package.json", () => {
  it("declares the packages the vitest scripts need", () => {
    // test uses --coverage, test:ui uses --ui.
    for (const dep of ["vitest", "@vitest/coverage-v8", "@vitest/ui"]) {
      expect(pkg.devDependencies).toHaveProperty([dep]);
    }
  });
});
