import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { HANDBOOK_TIMEOUT_MS } from "./index";

type Env = Parameters<typeof worker.fetch>[1];
type Ctx = Parameters<typeof worker.fetch>[2];

const env = { ASSETS: { fetch: async () => new Response("asset") } } as unknown as Env;
const ctx = { waitUntil: () => undefined } as unknown as Ctx;
const handbook = () => new Request("https://reilly.asia/infra/handbook/servers/");

describe("handbook proxy", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("returns the upstream response when it answers in time", async () => {
    vi.stubGlobal("fetch", async () => new Response("<h1>book</h1>", { status: 200 }));
    const res = await worker.fetch(handbook(), env, ctx);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("<h1>book</h1>");
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=300");
  });

  it("aborts an upstream that never answers and returns 504", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", (_url: string, init?: RequestInit) => {
      if (!init?.signal) return Promise.resolve(new Response("no signal: request would hang"));
      return new Promise<Response>((_resolve, reject) => {
        init.signal!.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    });
    const pending = worker.fetch(handbook(), env, ctx);
    await vi.advanceTimersByTimeAsync(HANDBOOK_TIMEOUT_MS);
    const res = await pending;
    expect(res.status).toBe(504);
  });
});
