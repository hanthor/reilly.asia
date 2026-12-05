import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildGhStats, getLiveEvents, getSnapshot } from "./ghstats-api";
import { ORG_SNAPSHOT_URL, SNAPSHOT_URL, type GhEvent, type GhSnapshot } from "../shared/ghstats";

const fetchMock = vi.fn();

function jsonResponse(body: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(body), { status: 200, ...init });
}

function snapshot(extra: Partial<GhSnapshot> = {}): GhSnapshot {
  return {
    v: 1,
    login: "hanthor",
    generatedAt: "2026-12-01T00:00:00Z",
    fullAt: "2026-12-01T00:00:00Z",
    profile: { createdAt: "2020-01-01T00:00:00Z", followers: 1, publicRepos: 2 },
    calendar: null,
    totals: null,
    repos: [],
    prs: [],
    recent: [],
    events: [],
    ...extra,
  };
}

const pushEvent = {
  id: "1",
  type: "PushEvent",
  repo: { name: "hanthor/dotfiles" },
  created_at: "2026-12-01T00:00:00Z",
  payload: { ref: "refs/heads/main" },
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("getSnapshot", () => {
  it("fetches the user snapshot by default", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(snapshot()));
    expect(await getSnapshot({})).toMatchObject({ login: "hanthor" });
    expect(fetchMock.mock.calls[0][0]).toBe(SNAPSHOT_URL);
  });

  it("fetches the org snapshot for the org scope", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(snapshot({ login: "tuna-os", scope: "org" })));
    expect(await getSnapshot({}, "org")).toMatchObject({ scope: "org" });
    expect(fetchMock.mock.calls[0][0]).toBe(ORG_SNAPSHOT_URL);
  });

  it("returns null on a non-ok response", async () => {
    fetchMock.mockResolvedValueOnce(new Response("nope", { status: 404 }));
    expect(await getSnapshot({})).toBeNull();
  });

  it("returns null when the body is not JSON", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 200 }));
    expect(await getSnapshot({})).toBeNull();
  });

  it("returns null when fetch rejects", async () => {
    fetchMock.mockRejectedValueOnce(new Error("network down"));
    expect(await getSnapshot({})).toBeNull();
  });

  it("aborts the request after 15 s and returns null", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );
    const pending = getSnapshot({});
    await vi.advanceTimersByTimeAsync(14_999);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toBeNull();
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
  });
});

describe("getLiveEvents", () => {
  const since = new Date("2026-11-30T00:00:00Z");

  it("reads the public user events with the app User-Agent and no auth when no token is set", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([pushEvent]));
    const events = await getLiveEvents({}, since);
    expect(events).toEqual<GhEvent[]>([
      {
        id: "1",
        verb: "pushed to",
        repo: "hanthor/dotfiles",
        subject: "main",
        url: "https://github.com/hanthor/dotfiles",
        at: "2026-12-01T00:00:00Z",
      },
    ]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.github.com/users/hanthor/events/public?per_page=30");
    expect(init.headers).toEqual({ "User-Agent": "reilly.asia-ghstats" });
  });

  it("reads the org events for the org scope", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    await getLiveEvents({}, since, "org");
    expect(fetchMock.mock.calls[0][0]).toBe("https://api.github.com/orgs/tuna-os/events?per_page=30");
  });

  it("sends the token as an Authorization header when configured", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([]));
    await getLiveEvents({ GITHUB_TOKEN: "abc" }, since);
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({ Authorization: "token abc" });
  });

  it("drops events that normalizeEvents treats as noise", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse([{ ...pushEvent, id: "2", type: "GollumEvent" }, pushEvent]));
    const events = await getLiveEvents({}, since);
    expect(events?.map((e) => e.id)).toEqual(["1"]);
  });

  it("returns null when GitHub rate-limits the request", async () => {
    fetchMock.mockResolvedValueOnce(new Response("rate limited", { status: 403 }));
    expect(await getLiveEvents({}, since)).toBeNull();
  });

  it("returns null when the body is not JSON", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 200 }));
    expect(await getLiveEvents({}, since)).toBeNull();
  });

  it("returns null when fetch rejects", async () => {
    fetchMock.mockRejectedValueOnce(new Error("network down"));
    expect(await getLiveEvents({}, since)).toBeNull();
  });
});

describe("buildGhStats", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T12:00:00Z"));
  });

  function route(snap: Response, events: Response): void {
    fetchMock.mockImplementation(async (url: string) => (url.startsWith("https://api.github.com/") ? events : snap));
  }

  it("returns nulls without a snapshot, even when live events are available", async () => {
    route(new Response("gone", { status: 500 }), jsonResponse([pushEvent]));
    expect(await buildGhStats({})).toEqual({ snapshot: null, live: null });
  });

  it("builds the live block from fresh events over a 3 day window", async () => {
    route(jsonResponse(snapshot({ events: [] })), jsonResponse([pushEvent]));
    const { snapshot: snap, live } = await buildGhStats({});
    expect(snap).toMatchObject({ login: "hanthor" });
    expect(live).toMatchObject({
      fetchedAt: "2026-12-04T12:00:00.000Z",
      since: "2026-12-01T12:00:00.000Z",
      merged: null,
      truncated: false,
    });
    expect(live?.events?.map((e) => e.id)).toEqual(["1"]);
  });

  it("falls back to the snapshot events when the live API fails", async () => {
    const recorded: GhEvent = { id: "snap", verb: "starred", repo: "a/b", subject: null, url: "https://github.com/a/b", at: "2026-12-01T00:00:00Z" };
    route(jsonResponse(snapshot({ events: [recorded] })), new Response("limited", { status: 403 }));
    const { live } = await buildGhStats({});
    expect(live?.events).toEqual([recorded]);
  });

  it("keeps an empty live event list rather than falling back to the snapshot", async () => {
    const recorded: GhEvent = { id: "snap", verb: "starred", repo: "a/b", subject: null, url: "https://github.com/a/b", at: "2026-12-01T00:00:00Z" };
    route(jsonResponse(snapshot({ events: [recorded] })), jsonResponse([]));
    const { live } = await buildGhStats({});
    expect(live?.events).toEqual([]);
  });

  it("uses the org snapshot and org events for the org scope", async () => {
    route(jsonResponse(snapshot({ login: "tuna-os", scope: "org" })), jsonResponse([]));
    await buildGhStats({}, "org");
    const urls = fetchMock.mock.calls.map((c) => c[0]);
    expect(urls).toContain(ORG_SNAPSHOT_URL);
    expect(urls).toContain("https://api.github.com/orgs/tuna-os/events?per_page=30");
  });
});
