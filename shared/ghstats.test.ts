import { describe, expect, it } from "vitest";
import { EVENT_LIMIT, clampSince, createdPrQuery, isBotLogin, mergeFromSearchItem, mergedPrQuery, normalizeEvent, normalizeEvents, parseRange, parseScope, parseSnapshot, periodAverages, rangeDays, trailingUtcDays } from "./ghstats";

describe("scope", () => {
  it("defaults to the user", () => {
    expect(parseScope(null)).toBe("user");
    expect(parseScope("anything")).toBe("user");
    expect(parseScope("org")).toBe("org");
  });

  it("builds the search for each scope", () => {
    expect(mergedPrQuery("user")).toBe("author:hanthor is:pr is:merged is:public");
    expect(mergedPrQuery("org")).toBe("org:tuna-os is:pr is:merged is:public");
    expect(createdPrQuery("org")).toBe("org:tuna-os is:pr is:public");
  });
});

describe("isBotLogin", () => {
  it("flags GitHub Apps and automation users", () => {
    expect(isBotLogin("hanthor-hive-agent[bot]")).toBe(true);
    expect(isBotLogin("renovate[bot]")).toBe(true);
    expect(isBotLogin("dependabot")).toBe(true);
    expect(isBotLogin("hanthor")).toBe(false);
    expect(isBotLogin("renovated-human")).toBe(false);
  });
});

describe("mergeFromSearchItem", () => {
  it("keeps the PR author when the search item has one", () => {
    const m = mergeFromSearchItem({
      number: 7,
      title: "fix",
      html_url: "https://github.com/tuna-os/docs/pull/7",
      created_at: "2026-11-18T00:00:00Z",
      repository_url: "https://api.github.com/repos/tuna-os/docs",
      pull_request: { merged_at: "2026-11-18T01:00:00Z" },
      user: { login: "tuna-reef-hive[bot]" },
    });
    expect(m).toMatchObject({ repo: "tuna-os/docs", number: 7, author: "tuna-reef-hive[bot]" });
  });
});

describe("range", () => {
  it("defaults to the year", () => {
    expect(parseRange(null)).toBe("year");
    expect(parseRange("decade")).toBe("year");
    expect(parseRange("week")).toBe("week");
    expect(rangeDays("month")).toBe(30);
  });

  it("lists the trailing UTC days ending today", () => {
    const days = trailingUtcDays(7, new Date("2026-03-02T23:30:00Z"));
    expect(days).toEqual(["2026-02-24", "2026-02-25", "2026-02-26", "2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
  });

  it("averages per day, week and month", () => {
    expect(periodAverages(70, 7)).toEqual({ day: 10, week: 70, month: 304.375 });
    expect(periodAverages(5, 0).day).toBe(0);
  });
});

describe("clampSince", () => {
  const now = new Date("2026-12-04T12:03:00Z");

  it("falls back to three days ago when the value is missing or unparseable", () => {
    expect(clampSince(null, now).toISOString()).toBe("2026-12-01T12:00:00.000Z");
    expect(clampSince("yesterday-ish", now).toISOString()).toBe("2026-12-01T12:00:00.000Z");
  });

  it("raises a value older than three days to the floor", () => {
    expect(clampSince("2020-01-01T00:00:00Z", now).toISOString()).toBe("2026-12-01T12:00:00.000Z");
  });

  it("caps a future value at now, rounded down to 5 minutes", () => {
    expect(clampSince("2030-01-01T00:00:00Z", now).toISOString()).toBe("2026-12-04T12:00:00.000Z");
  });

  it("rounds an in-range value down to a 5-minute boundary", () => {
    expect(clampSince("2026-12-03T08:07:59Z", now).toISOString()).toBe("2026-12-03T08:05:00.000Z");
  });
});

describe("normalizeEvent", () => {
  const base = { id: "9", repo: { name: "hanthor/dotfiles" }, created_at: "2026-12-01T00:00:00Z" };
  const repoUrl = "https://github.com/hanthor/dotfiles";
  const ev = (type: string, payload: unknown) => normalizeEvent({ ...base, type, payload });

  it("rejects non-objects and events missing id, repo, time or payload", () => {
    expect(normalizeEvent(null)).toBeNull();
    expect(normalizeEvent("push")).toBeNull();
    expect(normalizeEvent([])).toBeNull();
    expect(normalizeEvent({ ...base, type: "PushEvent" })).toBeNull();
    expect(normalizeEvent({ ...base, id: "", type: "PushEvent", payload: {} })).toBeNull();
    expect(normalizeEvent({ ...base, repo: {}, type: "PushEvent", payload: {} })).toBeNull();
    expect(normalizeEvent({ ...base, created_at: undefined, type: "PushEvent", payload: {} })).toBeNull();
  });

  it("ignores event types it does not show", () => {
    expect(ev("GollumEvent", {})).toBeNull();
  });

  it.each([
    ["opened", "opened PR"],
    ["reopened", "reopened PR"],
    ["merged", "merged"],
    ["closed", "closed PR"],
  ])("maps a %s pull request to %j", (action, verb) => {
    const e = ev("PullRequestEvent", { action, number: 4, pull_request: { title: "Fix it", html_url: `${repoUrl}/pull/4` } });
    expect(e).toEqual({ id: "9", verb, repo: "hanthor/dotfiles", subject: "Fix it", url: `${repoUrl}/pull/4`, at: "2026-12-01T00:00:00Z" });
  });

  it("builds the PR title and url from the number when the payload has no pull_request", () => {
    expect(ev("PullRequestEvent", { action: "opened", number: 4 })).toMatchObject({ subject: "#4", url: `${repoUrl}/pull/4` });
    expect(ev("PullRequestEvent", { action: "opened" })).toMatchObject({ subject: null, url: repoUrl });
  });

  it("skips PR actions such as labeled or synchronize", () => {
    expect(ev("PullRequestEvent", { action: "labeled", number: 4 })).toBeNull();
    expect(ev("PullRequestEvent", { number: 4 })).toBeNull();
  });

  it("prefers the comment url for an issue comment and falls back to the issue, then the repo", () => {
    const issue = { title: "Bug", html_url: `${repoUrl}/issues/2` };
    expect(ev("IssueCommentEvent", { issue, comment: { html_url: `${repoUrl}/issues/2#c1` } })).toMatchObject({
      verb: "commented on",
      subject: "Bug",
      url: `${repoUrl}/issues/2#c1`,
    });
    expect(ev("IssueCommentEvent", { issue })).toMatchObject({ url: `${repoUrl}/issues/2` });
    expect(ev("IssueCommentEvent", {})).toMatchObject({ subject: null, url: repoUrl });
  });

  it("reports opened, closed and reopened issues and skips other actions", () => {
    const issue = { title: "Bug", html_url: `${repoUrl}/issues/2` };
    expect(ev("IssuesEvent", { action: "opened", issue })).toMatchObject({ verb: "opened issue", subject: "Bug" });
    expect(ev("IssuesEvent", { action: "closed", issue })).toMatchObject({ verb: "closed issue" });
    expect(ev("IssuesEvent", { action: "reopened", issue })).toMatchObject({ verb: "reopened issue" });
    expect(ev("IssuesEvent", { action: "labeled", issue })).toBeNull();
  });

  it("links a review to the review, then the PR, then the repo", () => {
    const pr = { title: "Fix it", html_url: `${repoUrl}/pull/4` };
    expect(ev("PullRequestReviewEvent", { pull_request: pr, review: { html_url: `${repoUrl}/pull/4#r1` } })).toMatchObject({
      verb: "reviewed",
      url: `${repoUrl}/pull/4#r1`,
    });
    expect(ev("PullRequestReviewEvent", { pull_request: pr })).toMatchObject({ url: `${repoUrl}/pull/4` });
    expect(ev("PullRequestReviewEvent", {})).toMatchObject({ subject: null, url: repoUrl });
  });

  it("strips refs/heads/ from a push and tolerates a missing ref", () => {
    expect(ev("PushEvent", { ref: "refs/heads/feature/x" })).toMatchObject({ verb: "pushed to", subject: "feature/x", url: repoUrl });
    expect(ev("PushEvent", {})).toMatchObject({ subject: null });
  });

  it("reports created repositories and tags but not branches", () => {
    expect(ev("CreateEvent", { ref_type: "repository" })).toMatchObject({ verb: "created repo", subject: null });
    expect(ev("CreateEvent", { ref_type: "tag", ref: "v1.2.0" })).toMatchObject({ verb: "tagged", subject: "v1.2.0" });
    expect(ev("CreateEvent", { ref_type: "branch", ref: "x" })).toBeNull();
  });

  it("names a release by tag, then by name", () => {
    const html_url = `${repoUrl}/releases/tag/v1`;
    expect(ev("ReleaseEvent", { release: { tag_name: "v1", name: "One", html_url } })).toMatchObject({ verb: "released", subject: "v1", url: html_url });
    expect(ev("ReleaseEvent", { release: { name: "One" } })).toMatchObject({ subject: "One", url: repoUrl });
    expect(ev("ReleaseEvent", {})).toMatchObject({ subject: null });
  });

  it("reports forks and stars", () => {
    expect(ev("ForkEvent", {})).toMatchObject({ verb: "forked", subject: null, url: repoUrl });
    expect(ev("WatchEvent", {})).toMatchObject({ verb: "starred", subject: null, url: repoUrl });
  });
});

describe("normalizeEvents", () => {
  const push = (id: number) => ({
    id: String(id),
    type: "PushEvent",
    repo: { name: "a/b" },
    created_at: "2026-12-01T00:00:00Z",
    payload: { ref: "refs/heads/main" },
  });

  it("returns an empty list for anything that is not an array", () => {
    expect(normalizeEvents(null)).toEqual([]);
    expect(normalizeEvents({ message: "Bad credentials" })).toEqual([]);
  });

  it("drops unusable entries and keeps order", () => {
    const out = normalizeEvents([push(1), { type: "GollumEvent" }, null, push(2)]);
    expect(out.map((e) => e.id)).toEqual(["1", "2"]);
  });

  it("stops at EVENT_LIMIT", () => {
    const out = normalizeEvents(Array.from({ length: EVENT_LIMIT + 10 }, (_, i) => push(i)));
    expect(out).toHaveLength(EVENT_LIMIT);
    expect(out[EVENT_LIMIT - 1].id).toBe(String(EVENT_LIMIT - 1));
  });
});

describe("parseSnapshot", () => {
  const ok = { v: 1, repos: [], prs: [], generatedAt: "2026-12-01T00:00:00Z" };

  it("returns a well-formed snapshot unchanged", () => {
    expect(parseSnapshot(ok)).toBe(ok);
  });

  it.each([
    ["null", null],
    ["an array", []],
    ["a wrong version", { ...ok, v: 2 }],
    ["missing repos", { ...ok, repos: undefined }],
    ["missing prs", { ...ok, prs: "x" }],
    ["a non-string generatedAt", { ...ok, generatedAt: 5 }],
  ])("rejects %s", (_name, raw) => {
    expect(parseSnapshot(raw)).toBeNull();
  });
});
