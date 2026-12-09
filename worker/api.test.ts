import { afterEach, describe, expect, it, vi } from "vitest";
import { activityIsEmpty, buildActivity, buildFleet, buildStatus, fleetIsEmpty, type Fetcher } from "./api";
import { FACT_HOSTS, FACTS_RAW_BASE } from "../shared/fleet";
import { PUBLIC_ENDPOINTS } from "../shared/infra";

const PUNJAB = {
  schema: 1,
  host: "punjab",
  updated: "2026-09-24T14:50:55Z",
  os: { name: "Ubuntu", version: "24.04" },
  hardware: { vendor: "Amazon EC2", model: "t3.large", cpu_threads: "2", memory_gb: 7.6, mac: "de:ad:be:ef:00:01" },
  address: "10.0.0.5",
};

function fakeFetch(files: Record<string, string | (() => Promise<Response>)>) {
  const seen: string[] = [];
  const fetcher = async (url: string) => {
    seen.push(url);
    const host = url.slice(FACTS_RAW_BASE.length).replace(/\.json$/, "");
    const f = files[host];
    if (typeof f === "function") return f();
    if (f === undefined) return new Response("404: Not Found", { status: 404 });
    return new Response(f, { status: 200 });
  };
  return { fetcher, seen };
}

describe("buildFleet", () => {
  const now = new Date("2026-09-24T15:00:00Z");

  it("returns every known host, with facts for reporters and null for the rest", async () => {
    const { fetcher, seen } = fakeFetch({ punjab: JSON.stringify(PUNJAB) });
    const body = await buildFleet(fetcher, now);
    expect(Object.keys(body.hosts).sort()).toEqual([...FACT_HOSTS].sort());
    expect(seen).toHaveLength(FACT_HOSTS.length);
    expect(seen).toContain(`${FACTS_RAW_BASE}punjab.json`);
    expect(body.fetchedAt).toBe("2026-09-24T15:00:00.000Z");
    const p = body.hosts.punjab!;
    expect(p.os.name).toBe("Ubuntu");
    expect(p.hardware.cpu_threads).toBe(2);
    expect(JSON.stringify(body)).not.toMatch(/10\.0\.0\.5|de:ad|address|"mac"/);
    for (const h of FACT_HOSTS) if (h !== "punjab") expect(body.hosts[h]).toBeNull();
    expect(fleetIsEmpty(body)).toBe(false);
  });

  it("degrades to null on network errors, bad JSON, non-objects and oversized files", async () => {
    const { fetcher } = fakeFetch({
      punjab: () => Promise.reject(new Error("boom")),
      goa: "{not json",
      dilli: "[1,2,3]",
      kanpur: JSON.stringify({ pad: "x".repeat(70_000) }),
      himachal: () => Promise.resolve(new Response("oops", { status: 500 })),
    });
    const body = await buildFleet(fetcher, now);
    expect(Object.values(body.hosts).every((h) => h === null)).toBe(true);
    expect(fleetIsEmpty(body)).toBe(true);
  });

  it("only fetches the requested host list", async () => {
    const { fetcher, seen } = fakeFetch({});
    const body = await buildFleet(fetcher, now, ["goa"]);
    expect(seen).toEqual([`${FACTS_RAW_BASE}goa.json`]);
    expect(body.hosts).toEqual({ goa: null });
  });
});

type Call = { url: string; init: RequestInit };

/** Routes each URL through `handler`; records every call so tests can assert on what was sent. */
function routedFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetcher: Fetcher = async (url, init) => {
    calls.push({ url, init });
    return handler(url, init);
  };
  return { fetcher, calls };
}

const RELEASE_API = "https://api.github.com/repos/hivecommons/hive/releases/latest";
const RELEASE_PAGE = "https://github.com/hivecommons/hive/releases/latest";

describe("buildStatus", () => {
  afterEach(() => vi.useRealTimers());

  it("probes every public endpoint and reports up only for 2xx", async () => {
    const { fetcher, calls } = routedFetch((url) => {
      if (url === RELEASE_API) return Response.json({ tag_name: "v5.35.5", html_url: "https://github.com/hivecommons/hive/releases/tag/v5.35.5" });
      if (url.startsWith("https://school.tunaos.org")) return new Response("down", { status: 503 });
      if (url.startsWith("https://reef.tunaos.org")) return new Response(null, { status: 302 });
      return new Response("ok", { status: 200 });
    });
    const body = await buildStatus({}, fetcher);

    expect(body.endpoints.map((e) => e.name)).toEqual(PUBLIC_ENDPOINTS.map((p) => p.name));
    const byLabel = Object.fromEntries(body.endpoints.map((e) => [e.label, e.up]));
    expect(byLabel["school.tunaos.org"]).toBe(false);
    expect(byLabel["reef.tunaos.org"]).toBe(false);
    expect(byLabel["matrix.reilly.asia"]).toBe(true);
    for (const e of body.endpoints.filter((e) => e.up)) expect(typeof e.latencyMs).toBe("number");
    expect(Number.isNaN(Date.parse(body.checkedAt))).toBe(false);

    const probes = calls.filter((c) => c.url !== RELEASE_API);
    expect(probes.map((c) => c.url)).toEqual(PUBLIC_ENDPOINTS.map((p) => `https://${p.label}${p.path}`));
    for (const c of probes) {
      expect(c.init.redirect).toBe("manual");
      expect(c.init.cache).toBe("no-store");
      expect(c.init.signal).toBeInstanceOf(AbortSignal);
    }
  });

  it("marks an endpoint down with null latency when the probe throws", async () => {
    const { fetcher } = routedFetch((url) => {
      if (url.startsWith("https://matrix.reilly.asia")) throw new Error("connection refused");
      if (url === RELEASE_API) return Response.json({ tag_name: "v1.0.0" });
      return new Response("ok");
    });
    const body = await buildStatus({}, fetcher);
    const matrix = body.endpoints.find((e) => e.label === "matrix.reilly.asia")!;
    expect(matrix).toMatchObject({ up: false, latencyMs: null });
    expect(body.endpoints.filter((e) => e.up)).toHaveLength(PUBLIC_ENDPOINTS.length - 1);
  });

  it("aborts a probe that hangs past the timeout", async () => {
    vi.useFakeTimers();
    const hang: Fetcher = (_url, init) =>
      new Promise((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))));
    const pending = buildStatus({}, hang);
    // Probes and the release API time out together; the redirect fallback then starts its own timer.
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(5000);
    const body = await pending;
    expect(body.endpoints.every((e) => !e.up && e.latencyMs === null)).toBe(true);
    expect(body.hive).toEqual({ latestRelease: null, releaseUrl: null });
  });

  it("takes the release tag from the GitHub API and sends the token only when configured", async () => {
    const { fetcher, calls } = routedFetch((url) =>
      url === RELEASE_API
        ? Response.json({ tag_name: "v5.35.5", html_url: "https://github.com/hivecommons/hive/releases/tag/v5.35.5" })
        : new Response("ok"),
    );
    const anon = await buildStatus({}, fetcher);
    expect(anon.hive).toEqual({ latestRelease: "v5.35.5", releaseUrl: "https://github.com/hivecommons/hive/releases/tag/v5.35.5" });
    const anonHeaders = calls.find((c) => c.url === RELEASE_API)!.init.headers as Record<string, string>;
    expect(anonHeaders.Authorization).toBeUndefined();
    expect(anonHeaders.Accept).toBe("application/vnd.github+json");

    calls.length = 0;
    await buildStatus({ GITHUB_TOKEN: "ghp_test" }, fetcher);
    const authHeaders = calls.find((c) => c.url === RELEASE_API)!.init.headers as Record<string, string>;
    expect(authHeaders.Authorization).toBe("Bearer ghp_test");
  });

  it("reports a null releaseUrl when the API payload has a tag but no html_url", async () => {
    const { fetcher } = routedFetch((url) => (url === RELEASE_API ? Response.json({ tag_name: "v2.0.0" }) : new Response("ok")));
    expect((await buildStatus({}, fetcher)).hive).toEqual({ latestRelease: "v2.0.0", releaseUrl: null });
  });

  it("falls back to the releases/latest redirect when the API is rate limited", async () => {
    const { fetcher, calls } = routedFetch((url) => {
      if (url === RELEASE_API) return new Response("rate limited", { status: 403 });
      if (url === RELEASE_PAGE) return new Response(null, { status: 302, headers: { Location: "/hivecommons/hive/releases/tag/v5.36.0" } });
      return new Response("ok");
    });
    const body = await buildStatus({}, fetcher);
    expect(body.hive).toEqual({ latestRelease: "v5.36.0", releaseUrl: "https://github.com/hivecommons/hive/releases/tag/v5.36.0" });
    expect(calls.find((c) => c.url === RELEASE_PAGE)!.init.redirect).toBe("manual");
  });

  it("falls back to the redirect when the API body carries no tag_name", async () => {
    const { fetcher } = routedFetch((url) => {
      if (url === RELEASE_API) return Response.json({});
      if (url === RELEASE_PAGE) return new Response(null, { status: 302, headers: { Location: "https://github.com/hivecommons/hive/releases/tag/v5.37.1" } });
      return new Response("ok");
    });
    expect((await buildStatus({}, fetcher)).hive.latestRelease).toBe("v5.37.1");
  });

  it("reports null release info when the redirect has no tag or no Location", async () => {
    const noLocation = routedFetch((url) => (url === RELEASE_API ? new Response("x", { status: 500 }) : new Response("ok")));
    expect((await buildStatus({}, noLocation.fetcher)).hive).toEqual({ latestRelease: null, releaseUrl: null });

    const noTag = routedFetch((url) => {
      if (url === RELEASE_API) return new Response("x", { status: 500 });
      if (url === RELEASE_PAGE) return new Response(null, { status: 302, headers: { Location: "/hivecommons/hive/releases" } });
      return new Response("ok");
    });
    expect((await buildStatus({}, noTag.fetcher)).hive).toEqual({ latestRelease: null, releaseUrl: null });
  });

  it("reports null release info when both the API and the redirect fail", async () => {
    const { fetcher } = routedFetch((url) => {
      if (url === RELEASE_API || url === RELEASE_PAGE) throw new Error("offline");
      return new Response("ok");
    });
    expect((await buildStatus({}, fetcher)).hive).toEqual({ latestRelease: null, releaseUrl: null });
  });

  it("treats a malformed API body as a miss and falls back", async () => {
    const { fetcher } = routedFetch((url) => {
      if (url === RELEASE_API) return new Response("<html>", { status: 200 });
      if (url === RELEASE_PAGE) return new Response(null, { status: 302, headers: { Location: "/hivecommons/hive/releases/tag/v9.9.9" } });
      return new Response("ok");
    });
    expect((await buildStatus({}, fetcher)).hive.latestRelease).toBe("v9.9.9");
  });
});

describe("buildActivity", () => {
  const now = new Date("2026-09-24T15:00:00Z");
  const decode = (url: string) => decodeURIComponent(new URL(url).searchParams.get("q") ?? "");

  it("counts merged PRs over the 30-day window and reports the latest CI run", async () => {
    const { fetcher, calls } = routedFetch((url) => {
      if (url.includes("/search/issues")) {
        const q = decode(url);
        if (q.includes("author:app/renovate")) return Response.json({ total_count: 12 });
        if (q.includes("author:app/hanthor-hive-agent")) return Response.json({ total_count: 30 });
        return Response.json({ total_count: 50 });
      }
      return Response.json({ workflow_runs: [{ conclusion: "success", html_url: "https://github.com/hanthor/dotfiles/actions/runs/1", updated_at: "2026-09-24T14:00:00Z" }] });
    });
    const body = await buildActivity({ GITHUB_TOKEN: "ghp_test" }, now, fetcher);

    expect(body).toEqual({
      windowDays: 30,
      fetchedAt: "2026-09-24T15:00:00.000Z",
      mergedTotal: 50,
      mergedRenovate: 12,
      mergedHive: 30,
      ci: { conclusion: "success", url: "https://github.com/hanthor/dotfiles/actions/runs/1", at: "2026-09-24T14:00:00Z" },
    });

    const searches = calls.filter((c) => c.url.includes("/search/issues"));
    expect(searches).toHaveLength(3);
    for (const c of searches) {
      expect(decode(c.url)).toContain("repo:hanthor/dotfiles is:pr is:merged merged:>=2026-08-25");
      expect(c.url).toContain("per_page=1");
      expect((c.init.headers as Record<string, string>).Authorization).toBe("Bearer ghp_test");
    }
    const runs = calls.find((c) => c.url.includes("/actions/workflows/ci.yml/runs"))!;
    expect(runs.url).toBe("https://api.github.com/repos/hanthor/dotfiles/actions/workflows/ci.yml/runs?branch=master&status=completed&per_page=1");
  });

  it("degrades each field independently when GitHub fails part of the time", async () => {
    const { fetcher } = routedFetch((url) => {
      if (url.includes("/actions/")) return new Response("nope", { status: 500 });
      const q = decode(url);
      if (q.includes("author:app/renovate")) throw new Error("boom");
      if (q.includes("author:app/hanthor-hive-agent")) return Response.json({ total_count: "7" });
      return Response.json({ total_count: 0 });
    });
    const body = await buildActivity({}, now, fetcher);
    expect(body).toMatchObject({ mergedTotal: 0, mergedRenovate: null, mergedHive: null, ci: { conclusion: null, url: null, at: null } });
    expect(activityIsEmpty(body)).toBe(false);
  });

  it("returns null CI fields when there are no completed runs or the conclusion is null", async () => {
    const none = routedFetch((url) => (url.includes("/search/issues") ? Response.json({ total_count: 1 }) : Response.json({ workflow_runs: [] })));
    expect((await buildActivity({}, now, none.fetcher)).ci).toEqual({ conclusion: null, url: null, at: null });

    const noConclusion = routedFetch((url) =>
      url.includes("/search/issues")
        ? Response.json({ total_count: 1 })
        : Response.json({ workflow_runs: [{ conclusion: null, html_url: "u", updated_at: "t" }] }),
    );
    expect((await buildActivity({}, now, noConclusion.fetcher)).ci).toEqual({ conclusion: null, url: "u", at: "t" });
  });

  it("is empty only when every GitHub answer was missing", async () => {
    const { fetcher } = routedFetch(() => new Response("rate limited", { status: 403 }));
    const body = await buildActivity({}, now, fetcher);
    expect(body).toMatchObject({ mergedTotal: null, mergedRenovate: null, mergedHive: null });
    expect(activityIsEmpty(body)).toBe(true);
  });
});

describe("activityIsEmpty", () => {
  const empty = { windowDays: 30, fetchedAt: "x", mergedTotal: null, mergedRenovate: null, mergedHive: null, ci: { conclusion: null, url: null, at: null } };

  it("is true for all-null activity", () => {
    expect(activityIsEmpty(empty)).toBe(true);
  });

  it.each([
    ["mergedTotal", { mergedTotal: 0 }],
    ["mergedRenovate", { mergedRenovate: 0 }],
    ["mergedHive", { mergedHive: 0 }],
    ["ci.conclusion", { ci: { conclusion: "failure", url: null, at: null } }],
  ])("is false when only %s is present", (_name, patch) => {
    expect(activityIsEmpty({ ...empty, ...patch })).toBe(false);
  });
});
