import { describe, expect, it, vi } from "vitest";

vi.mock("./api", () => ({
  buildStatus: vi.fn(async () => ({ status: "ok" })),
  buildActivity: vi.fn(async () => ({ activity: true })),
  buildFleet: vi.fn(async () => ({ fleet: true })),
  activityIsEmpty: vi.fn(() => false),
  fleetIsEmpty: vi.fn(() => false),
}));
vi.mock("./ghstats-api", () => ({
  buildGhStats: vi.fn(async () => ({ snapshot: { ok: true } })),
}));

import worker from "./index";

type Env = Parameters<typeof worker.fetch>[1];

const assetsFetch = vi.fn(async (req: Request) => new Response(`asset:${new URL(req.url).pathname}`));
const env = { ASSETS: { fetch: assetsFetch } } as unknown as Env;
const ctx = { waitUntil: vi.fn() };

const get = (url: string, init?: RequestInit) => worker.fetch(new Request(url, init), env, ctx);

const CSP_RO =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

function expectBaselineHeaders(res: Response) {
  expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(res.headers.get("X-Frame-Options")).toBe("DENY");
  expect(res.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  expect(res.headers.get("Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
  expect(res.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
  expect(res.headers.get("Content-Security-Policy-Report-Only")).toBe(CSP_RO);
  // Report-only: the enforcing header must not be sent yet.
  expect(res.headers.get("Content-Security-Policy")).toBeNull();
}

describe("baseline security headers on Worker responses", () => {
  it("adds them to a static asset pass-through", async () => {
    const res = await get("https://reilly.asia/about");
    expect(res.status).toBe(200);
    expectBaselineHeaders(res);
  });

  it("adds them to a Worker-generated redirect", async () => {
    const res = await get("https://www.reilly.asia/about");
    expect(res.status).toBe(301);
    expectBaselineHeaders(res);
  });

  it("adds them to Worker-generated API responses", async () => {
    const res = await get("https://reilly.asia/infra/api/nope");
    expect(res.status).toBe(404);
    expectBaselineHeaders(res);
  });

  it("keeps a header the upstream response already sets", async () => {
    assetsFetch.mockResolvedValueOnce(
      new Response("framed", { headers: { "X-Frame-Options": "SAMEORIGIN" } }),
    );
    const res = await get("https://reilly.asia/embed");
    expect(res.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });
});
