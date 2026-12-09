// scripts/ghstats.ts runs main() on import, so these tests execute it as a
// child process (via tsx, as the ghstats workflow does) with a preloaded
// module that replaces global fetch and records every request.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const DAY = 86_400_000;

// The stub reads its scenario from STUB_SCENARIO and appends one JSON line per
// request to STUB_LOG. Search pages answer from `merged`/`created` node lists
// (the same nodes for every window; the script dedups them). issueCount is
// the node count unless the scenario overrides it, for every call
// (issueCount) or for the first call of a kind only (firstIssueCount).
const STUB = `
import { appendFileSync } from "node:fs";
const sc = JSON.parse(process.env.STUB_SCENARIO);
const counts = {};
const json = (status, body) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  let kind, vars = {};
  if (u.endsWith("/graphql")) {
    const b = JSON.parse(init.body);
    vars = b.variables;
    kind = b.query.includes("contributionsCollection") ? "profile" : b.query.includes("mergedAt") ? "merged" : "created";
  } else {
    kind = "rest:" + new URL(u).pathname;
  }
  counts[kind] = (counts[kind] ?? 0) + 1;
  appendFileSync(process.env.STUB_LOG, JSON.stringify({ kind, n: counts[kind], q: vars.q, after: vars.after ?? null, auth: init.headers?.Authorization, url: u }) + "\\n");
  const override = sc.respond?.[kind]?.[counts[kind] - 1];
  if (override) return json(override.status, override.body);
  if (kind === "profile") return json(200, { data: { user: sc.user } });
  if (kind === "merged" || kind === "created") {
    const nodes = kind === "merged" ? sc.merged : sc.created;
    const issueCount = (counts[kind] === 1 ? sc.firstIssueCount?.[kind] : undefined) ?? sc.issueCount?.[kind] ?? nodes.length;
    return json(200, { data: { search: { issueCount, pageInfo: { hasNextPage: false, endCursor: null }, nodes }, rateLimit: { remaining: 5000, resetAt: "2999-01-01T00:00:00Z" } } });
  }
  if (kind === "rest:/search/issues") return json(200, { items: sc.items });
  if (kind.endsWith("/events") || kind.endsWith("/events/public")) return json(200, sc.events);
  if (kind.startsWith("rest:/orgs/") ) return json(200, sc.org);
  return json(404, "not stubbed " + u);
};
`;

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ghstats-test-"));
  writeFileSync(path.join(dir, "stub.mjs"), STUB);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

type Req = { kind: string; n: number; q?: string; auth?: string; url: string };

function run(scenario: Record<string, unknown>, args: string[] = [], env: Record<string, string | undefined> = {}) {
  const log = path.join(dir, `log-${Math.random().toString(36).slice(2)}.jsonl`);
  writeFileSync(log, "");
  const res = spawnSync(
    process.execPath,
    ["--import", "tsx", "--import", pathToFileURL(path.join(dir, "stub.mjs")).href, "scripts/ghstats.ts", ...args],
    {
      cwd: ROOT,
      encoding: "utf8",
      env: { ...process.env, GITHUB_TOKEN: "tok", STUB_LOG: log, STUB_SCENARIO: JSON.stringify(scenario), ...env },
      timeout: 60_000,
    },
  );
  const requests: Req[] = readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  return { ...res, requests };
}

const iso = (ms: number) => new Date(ms).toISOString();
const now = Date.now();
const day = (n: number) => iso(now - n * DAY);

const user = {
  login: "hanthor",
  createdAt: "2010-01-01T00:00:00Z",
  followers: { totalCount: 12 },
  repositories: { totalCount: 34 },
  contributionsCollection: {
    totalCommitContributions: 100,
    totalPullRequestContributions: 20,
    totalPullRequestReviewContributions: 5,
    totalIssueContributions: 3,
    contributionCalendar: {
      totalContributions: 6,
      weeks: [
        { firstDay: "2026-01-04", contributionDays: [{ contributionCount: 1, date: "2026-01-04" }, { contributionCount: 2, date: "2026-01-05" }] },
        { firstDay: "2026-01-11", contributionDays: [{ contributionCount: 3, date: "2026-01-11" }] },
      ],
    },
  },
};

function pr(over: Record<string, unknown>) {
  return {
    number: 1,
    title: "t",
    url: "https://github.com/a/b/pull/1",
    createdAt: day(5),
    mergedAt: day(4),
    additions: 10,
    deletions: 2,
    changedFiles: 3,
    mergedBy: { login: "hanthor" },
    author: { __typename: "User", login: "hanthor" },
    repository: { nameWithOwner: "a/b" },
    ...over,
  };
}

const base = {
  user,
  merged: [] as unknown[],
  created: [] as unknown[],
  items: [] as unknown[],
  events: [] as unknown[],
  org: { created_at: "2022-02-02T00:00:00Z", followers: 7, public_repos: 9 },
};

describe("scripts/ghstats.ts", () => {
  it("fails fast without GITHUB_TOKEN and sends no request", () => {
    const r = run(base, [], { GITHUB_TOKEN: "" });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("GITHUB_TOKEN not set");
    expect(r.requests).toEqual([]);
  });

  it("builds a user snapshot: repo indexes, PR rows, dedup across windows, calendar and totals", () => {
    const merged = [
      pr({ number: 7, repository: { nameWithOwner: "a/b" }, createdAt: day(10), mergedAt: day(9) }),
      pr({ number: 9, repository: { nameWithOwner: "c/d" }, mergedBy: { login: "someone" }, additions: 5, deletions: 6, changedFiles: 7, createdAt: day(8), mergedAt: day(7) }),
      pr({ number: 3, repository: { nameWithOwner: "a/b" }, mergedAt: day(400), createdAt: day(401) }), // outside 365 days
      {}, // a non-PR search node has no repository
    ];
    const created = [
      { number: 9, createdAt: day(8), repository: { nameWithOwner: "c/d" } },
      { number: 7, createdAt: day(10), repository: { nameWithOwner: "a/b" } },
      { number: 2, createdAt: day(500), repository: { nameWithOwner: "a/b" } }, // outside 365 days
      {},
    ];
    const r = run({ ...base, merged, created });
    expect(r.status).toBe(0);
    const snap = JSON.parse(r.stdout);

    expect(snap).toMatchObject({ v: 1, login: "hanthor", scope: "user" });
    expect(snap.profile).toEqual({ createdAt: "2010-01-01T00:00:00Z", followers: 12, publicRepos: 34 });
    expect(snap.totals).toEqual({ commits: 100, prs: 20, reviews: 5, issues: 3 });
    expect(snap.calendar).toEqual({ start: "2026-01-04", counts: [1, 2, 3] });
    // Sorted by number descending, so the repo with PR 9 gets index 0.
    expect(snap.repos).toEqual(["c/d", "a/b"]);
    const s = (iso: string) => Math.floor(Date.parse(iso) / 1000);
    expect(snap.prs).toEqual([
      [0, 9, s(day(8)), s(day(7)), 5, 6, 7, 0],
      [1, 7, s(day(10)), s(day(9)), 10, 2, 3, 1],
    ]);
    // Created PR timestamps are deduped and ascending.
    expect(snap.createdPrs).toEqual([s(day(10)), s(day(8))]);
    expect(snap).not.toHaveProperty("authors");
    expect(snap.generatedAt).toBe(snap.fullAt);
    // Pretty-printed for the user scope.
    expect(r.stdout.split("\n").length).toBeGreaterThan(5);
  });

  it("covers the trailing 365 days in 53 weekly windows per search and authenticates every request", () => {
    const r = run(base);
    expect(r.status).toBe(0);
    expect(r.requests.filter((q) => q.kind === "merged")).toHaveLength(53);
    expect(r.requests.filter((q) => q.kind === "created")).toHaveLength(53);
    for (const q of r.requests) if (q.kind === "merged") expect(q.q).toMatch(/^author:hanthor is:pr is:merged is:public merged:\d{4}-\d\d-\d\d\.\.\d{4}-\d\d-\d\d$/);
    for (const q of r.requests) expect(q.auth).toBe("Bearer tok");
    // The newest window ends today (UTC); the oldest starts 364 days back.
    const merged = r.requests.filter((q) => q.kind === "merged").map((q) => q.q!.split("merged:")[1]);
    const today = new Date().toISOString().slice(0, 10);
    expect(merged[0].endsWith(today)).toBe(true);
    const oldest = new Date(`${today}T00:00:00Z`).getTime() - 364 * DAY;
    expect(merged.at(-1)!.split("..")[0]).toBe(iso(oldest).slice(0, 10));
  });

  it("splits a window that reports more than 1000 results into two ISO-time halves", () => {
    const r = run({ ...base, firstIssueCount: { merged: 1001 } });
    expect(r.status).toBe(0);
    const merged = r.requests.filter((q) => q.kind === "merged");
    // 53 windows plus the split of the first one into two halves.
    expect(merged).toHaveLength(55);
    const range = (q?: string) => q!.split("merged:")[1].split("..");
    const [whole0, whole1] = range(merged[0].q);
    const [left0, left1] = range(merged[1].q);
    const [right0, right1] = range(merged[2].q);
    expect(whole0).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(left0).toBe(`${whole0}T00:00:00Z`);
    expect(right1).toBe(`${whole1}T23:59:59Z`);
    // The halves are contiguous: the right half starts one second after the left ends.
    expect(Date.parse(right0) - Date.parse(left1)).toBe(1000);
  });

  it("gives up when a window still holds more than 1000 results at the minimum span", () => {
    const r = run({ ...base, issueCount: { merged: 1001 } });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/Search window exceeds 1000 results \(1001\)/);
    // Halving 7 days reaches the 60 s floor after a bounded number of calls.
    const merged = r.requests.filter((q) => q.kind === "merged");
    expect(merged.length).toBeGreaterThan(10);
    expect(merged.length).toBeLessThan(40);
  });

  it("retries a 502 from GraphQL and succeeds", () => {
    const r = run({ ...base, respond: { merged: [{ status: 502, body: "bad gateway" }] } });
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("GraphQL 502; retrying (1/3)");
    expect(r.requests.filter((q) => q.kind === "merged")).toHaveLength(54);
  }, 20_000);

  it("retries a truncated 200 body once", () => {
    const r = run({ ...base, respond: { merged: [{ status: 200, body: '{"data":{"sea' }] } });
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("GraphQL truncated response; retrying (1/3)");
  }, 20_000);

  it("exits 1 on a GraphQL errors payload without retrying", () => {
    const r = run({ ...base, respond: { merged: [{ status: 200, body: { errors: [{ message: "boom" }] } }] } });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("GraphQL errors:");
    expect(r.stderr).toContain("boom");
    expect(r.requests.filter((q) => q.kind === "merged")).toHaveLength(1);
  });

  it("exits 1 on a non-transient HTTP error", () => {
    const r = run({ ...base, respond: { merged: [{ status: 401, body: "bad credentials" }] } });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("GraphQL error 401: bad credentials");
    expect(r.requests.filter((q) => q.kind === "merged")).toHaveLength(1);
  });

  it("exits 1 on a REST failure", () => {
    const r = run({ ...base, respond: { "rest:/search/issues": [{ status: 403, body: "rate limited" }] } });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/REST error 403 \/search\/issues\?q=.*: rate limited/);
  });

  it("feeds recent merges and events through the shared normalizers", () => {
    const items = [
      {
        number: 5,
        title: "fix: x",
        html_url: "https://github.com/a/b/pull/5",
        created_at: day(2),
        repository_url: "https://api.github.com/repos/a/b",
        pull_request: { merged_at: day(1) },
        user: { login: "hanthor" },
      },
      { number: 6, title: "unmerged", html_url: "u", created_at: day(2), repository_url: "https://api.github.com/repos/a/b", pull_request: {} },
    ];
    const events = [
      { id: "1", type: "WatchEvent", created_at: day(1), repo: { name: "a/b" }, payload: {} },
      { id: "2", type: "LabelEvent", created_at: day(1), repo: { name: "a/b" }, payload: {} },
    ];
    const r = run({ ...base, items, events });
    expect(r.status).toBe(0);
    const snap = JSON.parse(r.stdout);
    expect(snap.recent).toEqual([
      { repo: "a/b", number: 5, title: "fix: x", url: "https://github.com/a/b/pull/5", createdAt: day(2), mergedAt: day(1), author: "hanthor" },
    ]);
    expect(snap.events.map((e: { id: string; verb: string }) => [e.id, e.verb])).toEqual([["1", "starred"]]);
    const rest = r.requests.find((q) => q.kind === "rest:/search/issues")!;
    expect(decodeURIComponent(rest.url)).toContain("author:hanthor is:pr is:merged is:public merged:>=");
    expect(rest.url).toContain("per_page=30&sort=updated&order=desc");
    expect(r.requests.some((q) => q.url.endsWith("/users/hanthor/events/public?per_page=100"))).toBe(true);
  });

  it("builds a compact org snapshot with bot suffixes and no calendar", () => {
    const merged = [
      pr({ number: 1, author: { __typename: "Bot", login: "hive-agent" } }),
      pr({ number: 2, author: { __typename: "Bot", login: "renovate[bot]" } }),
      pr({ number: 3, author: null }),
      pr({ number: 4, author: { __typename: "User", login: "alice" } }),
      pr({ number: 5, author: { __typename: "User", login: "alice" } }),
    ];
    const r = run({ ...base, merged }, ["--scope", "org"]);
    expect(r.status).toBe(0);
    const snap = JSON.parse(r.stdout);
    expect(snap).toMatchObject({ v: 1, login: "tuna-os", scope: "org", calendar: null, totals: null });
    expect(snap.profile).toEqual({ createdAt: "2022-02-02T00:00:00Z", followers: 7, publicRepos: 9 });
    // PRs sort by number descending: 5, 4, 3, 2, 1.
    expect(snap.authors).toEqual(["alice", "ghost", "renovate[bot]", "hive-agent[bot]"]);
    expect(snap.prAuthors).toEqual([0, 0, 1, 2, 3]);
    expect(r.stdout.trim().split("\n")).toHaveLength(1);
    expect(r.requests.some((q) => q.url.endsWith("/orgs/tuna-os"))).toBe(true);
    expect(r.requests.some((q) => q.url.endsWith("/orgs/tuna-os/events?per_page=100"))).toBe(true);
    expect(r.requests.filter((q) => q.kind === "profile")).toHaveLength(0);
    expect(r.requests.find((q) => q.kind === "merged")!.q).toMatch(/^org:tuna-os /);
  });

  it("falls back to the user scope for an unknown --scope value", () => {
    const r = run(base, ["--scope", "bogus"]);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).scope).toBe("user");
  });

  it("emits a null calendar when the contribution calendar has no weeks", () => {
    const empty = { ...user, contributionsCollection: { ...user.contributionsCollection, contributionCalendar: { totalContributions: 0, weeks: [] } } };
    const r = run({ ...base, user: empty });
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).calendar).toBeNull();
  });
});
