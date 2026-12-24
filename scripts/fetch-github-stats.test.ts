import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ARTIFACT_PATH, loadGithubStats, parseArtifact } from "../shared/github-stats-artifact";
import { generateGithubStats, writeArtifact } from "./fetch-github-stats";

const NOW = new Date("2026-01-02T03:04:05Z");
const ok = (stars: unknown, forks: unknown) =>
  new Response(JSON.stringify({ stargazers_count: stars, forks_count: forks }));

const artifact = {
  v: 1,
  generatedAt: NOW.toISOString(),
  stats: { "a/one": { stars: 1, forks: 2 } },
  failures: [{ repo: "a/two", reason: "HTTP 500" }],
};

describe("generateGithubStats", () => {
  it("records counts under lowercase ids with generation metadata", async () => {
    const fetcher = vi.fn(async (_url: string, _init?: RequestInit) => ok(5, 0));
    const result = await generateGithubStats({ repos: ["A/One"], token: "tok", now: NOW, fetcher });
    expect(result).toEqual({
      v: 1,
      generatedAt: "2026-01-02T03:04:05.000Z",
      stats: { "a/one": { stars: 5, forks: 0 } },
      failures: [],
    });
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("https://api.github.com/repos/A/One");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer tok" });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("keeps successful repos and names each failed one", async () => {
    const replies: Record<string, () => Response> = {
      "a/good": () => ok(3, 4),
      "a/http": () => new Response("", { status: 403 }),
      "a/down": () => { throw new Error("connect refused"); },
      "a/shape": () => ok("3", 4),
      "a/null": () => new Response("null"),
      "a/html": () => new Response("<html>"),
    };
    const result = await generateGithubStats({
      repos: Object.keys(replies),
      now: NOW,
      fetcher: async (url) => replies[url.replace("https://api.github.com/repos/", "")](),
    });
    expect(result.stats).toEqual({ "a/good": { stars: 3, forks: 4 } });
    expect(result.failures).toEqual([
      { repo: "a/http", reason: "HTTP 403" },
      { repo: "a/down", reason: "connect refused" },
      { repo: "a/shape", reason: "malformed response" },
      { repo: "a/null", reason: "malformed response" },
      { repo: "a/html", reason: expect.any(String) },
    ]);
  });

  it("gives up on a repo that exceeds the timeout", async () => {
    const result = await generateGithubStats({
      repos: ["a/slow"],
      timeoutMs: 5,
      fetcher: (_url, init) =>
        new Promise((_resolve, reject) => {
          init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason));
        }),
    });
    expect(result.stats).toEqual({});
    expect(result.failures).toEqual([{ repo: "a/slow", reason: expect.stringMatching(/timeout/i) }]);
  });
});

describe("artifact loading", () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "github-stats-")); });
  afterEach(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  it("round-trips a written artifact and reports its age and gaps", () => {
    const file = path.join(dir, "nested", "stats.json");
    writeArtifact(parseArtifact(artifact), file);
    const log = vi.fn();
    expect(loadGithubStats(file, log)).toEqual(artifact.stats);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("1 repos, 1 failed, generated 2026-01-02T03:04:05.000Z"));
  });

  it("falls back to an empty map, saying so, when the artifact is missing", () => {
    const log = vi.fn();
    expect(loadGithubStats(path.join(dir, "none.json"), log)).toEqual({});
    expect(log).toHaveBeenCalledWith(expect.stringContaining("no counts"));
  });

  it.each([
    ["invalid JSON", "{"],
    ["another version", JSON.stringify({ ...artifact, v: 2 })],
    ["a malformed count", JSON.stringify({ ...artifact, stats: { "a/one": { stars: "1", forks: 2 } } })],
  ])("falls back to an empty map for %s", (_name, content) => {
    const file = path.join(dir, "bad.json");
    fs.writeFileSync(file, content);
    const log = vi.fn();
    expect(loadGithubStats(file, log)).toEqual({});
    expect(log).toHaveBeenCalledWith(expect.stringContaining("no counts"));
  });
});

describe("vite.config.ts", () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("takes its stats from the local artifact without network I/O", async () => {
    const fetcher = vi.fn(async () => ok(99, 99));
    vi.stubGlobal("fetch", fetcher);
    vi.spyOn(console, "log").mockImplementation(() => {});
    const read = fs.readFileSync;
    vi.spyOn(fs, "readFileSync").mockImplementation(((file: fs.PathOrFileDescriptor, ...rest: unknown[]) =>
      file === ARTIFACT_PATH ? JSON.stringify(artifact) : (read as Function)(file, ...rest)) as typeof fs.readFileSync);

    const { default: config } = await import("../vite.config");
    const resolved = await (config as unknown as () => { define: Record<string, string> })();
    expect(JSON.parse(resolved.define.__GITHUB_STATS__)).toEqual(artifact.stats);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
