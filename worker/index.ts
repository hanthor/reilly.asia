// Serves the static site. The Worker runs first for every request (see
// wrangler.jsonc) so it can send http:// and www. to https://reilly.asia;
// everything outside /infra then goes straight to the static assets.
// Under /infra:
//   /infra/             → the SPA's infrastructure landing page
//   /infra/handbook/*   → proxied from the handbook's GitHub Pages build
//                         (hanthor/dotfiles → hanthor.github.io/dotfiles), so it
//                         is always as fresh as the book with no site rebuild
//   /infra/api/status   → live public-endpoint health, cached 60s
//   /infra/api/activity → repo automation counts from GitHub, cached 1h
//   /infra/api/fleet    → per-machine device facts from the fleet-facts branch,
//                         sanitized, cached 10 min
//   /infra/<other>      → 301 to /infra/handbook/<other> (pre-landing links)
// /.well-known/caldav, /.well-known/carddav → 308 to id.reilly.asia
// /api/ghstats[?scope=org] → GitHub stats snapshot + live events, cached 15 min
// On stats.tunaos.org every page path serves the SPA, which renders the
// tuna-os org stats; /api/ghstats and /assets/* work as on reilly.asia.

import { buildActivity, buildFleet, buildStatus, activityIsEmpty, fleetIsEmpty, type ApiEnv } from "./api";
import { buildGhStats, type GhStatsEnv } from "./ghstats-api";
import { STATS_HOST, parseScope } from "../shared/ghstats";
import { canonicalRedirect, classifyInfraPath, davRedirect, rewriteHandbookLocation, visitorScheme } from "./routes";

interface Env extends ApiEnv {
  ASSETS: { fetch(request: Request): Promise<Response> };
}

interface Ctx {
  waitUntil(promise: Promise<unknown>): void;
}

const STATUS_TTL = 60;
const ACTIVITY_TTL = 3600;
const ACTIVITY_EMPTY_TTL = 300;
const FLEET_TTL = 600;
const GHSTATS_TTL = 900; // 15 minutes
const GHSTATS_EMPTY_TTL = 60; // snapshot missing or GitHub slow: retry soon
const FLEET_EMPTY_TTL = 60;
const HANDBOOK_TIMEOUT_MS = 5000;

function methodNotAllowed(): Response {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
}

async function proxyHandbook(request: Request, upstream: string): Promise<Response> {
  // Bounds the wait for response headers only; the body then streams through.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), HANDBOOK_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(upstream, {
      method: request.method,
      headers: { "User-Agent": "reilly.asia-infra-proxy" },
      cf: { cacheTtl: 300, cacheEverything: true },
      redirect: "manual",
      signal: ctrl.signal,
    });
  } catch (err) {
    if (!ctrl.signal.aborted) throw err;
    return new Response("Gateway Timeout", { status: 504, headers: { "Cache-Control": "no-store" } });
  } finally {
    clearTimeout(timer);
  }
  const headers = new Headers(res.headers);
  const location = headers.get("Location");
  if (location) {
    const rewritten = rewriteHandbookLocation(location, upstream);
    if (rewritten) headers.set("Location", rewritten);
  }
  headers.set("Cache-Control", "public, max-age=300");
  headers.delete("Set-Cookie");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

function json(body: unknown, maxAge: number): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": `public, max-age=${maxAge}`,
      "Access-Control-Allow-Origin": "*",
    },
  });
}

/** Serve from caches.default, or build + store. Never throws. */
async function cachedJson(
  request: Request,
  ctx: Ctx,
  build: () => Promise<{ body: unknown; ttl: number }>,
  version = "",
): Promise<Response> {
  const keyUrl = new URL(request.url);
  keyUrl.search = "";
  if (version) keyUrl.searchParams.set("_cache", version);
  const key = new Request(keyUrl.toString(), { method: "GET" });
  const cache = caches.default;
  try {
    const hit = await cache.match(key);
    if (hit) return hit;
  } catch {
    // Cache unavailable — fall through to a live build.
  }
  let res: Response;
  try {
    const { body, ttl } = await build();
    res = json(body, ttl);
    try {
      ctx.waitUntil(cache.put(key, res.clone()).catch(() => undefined));
    } catch {
      // ignore
    }
  } catch {
    res = json({ error: "unavailable" }, 30);
  }
  return res;
}

async function landing(request: Request, env: Env): Promise<Response> {
  // Fetch "/" not "/index.html": asset html_handling would redirect the latter.
  const res = await env.ASSETS.fetch(new Request(new URL("/", request.url), { method: request.method }));
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  return new Response(res.body, { status: res.status, headers });
}

// Mirrors the /* block in client/public/_headers. That file covers only static
// assets; Worker-generated responses (redirects, API, handbook proxy) need it too.
const CSP_REPORT_ONLY =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";
const BASELINE_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000",
  "Content-Security-Policy-Report-Only": CSP_REPORT_ONLY,
};

/** Add baseline headers the response does not already set. */
function withBaselineHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [name, value] of Object.entries(BASELINE_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

async function dispatch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    const url = new URL(request.url);
    // First, for every method: DAV clients send PROPFIND and OPTIONS, and 308
    // (unlike 301) tells them to keep the method.
    const dav = davRedirect(url.pathname);
    if (dav) return new Response(null, { status: 308, headers: { Location: dav, "Cache-Control": "max-age=3600" } });
    const canonical = canonicalRedirect(url, visitorScheme(request.headers.get("cf-visitor")));
    if (canonical) return Response.redirect(canonical, 301);
    if (url.hostname === STATS_HOST) {
      if (url.pathname === "/api/ghstats") {
        return cachedJson(request, ctx, async () => {
          const body = await buildGhStats(env, "org");
          return { body, ttl: body.snapshot ? GHSTATS_TTL : GHSTATS_EMPTY_TTL };
        }, "v4-org");
      }
      if (/\.[a-z0-9]+$/i.test(url.pathname)) return env.ASSETS.fetch(request);
      return landing(request, env);
    }
    const route = classifyInfraPath(url.pathname, url.search);
    if (route.kind === "pass") return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed();

    switch (route.kind) {
      case "redirect":
        return Response.redirect(url.origin + route.location, 301);
      case "landing":
        return landing(request, env);
      case "handbook":
        return proxyHandbook(request, route.upstream);
      case "api-status":
        return cachedJson(request, ctx, async () => ({ body: await buildStatus(env), ttl: STATUS_TTL }));
      case "api-activity":
        return cachedJson(request, ctx, async () => {
          const body = await buildActivity(env);
          return { body, ttl: activityIsEmpty(body) ? ACTIVITY_EMPTY_TTL : ACTIVITY_TTL };
        });
      case "api-fleet":
        return cachedJson(request, ctx, async () => {
          const body = await buildFleet();
          return { body, ttl: fleetIsEmpty(body) ? FLEET_EMPTY_TTL : FLEET_TTL };
        });
      case "api-ghstats":
      {
        const scope = parseScope(url.searchParams.get("scope"));
        return cachedJson(request, ctx, async () => {
          const body = await buildGhStats(env, scope);
          return { body, ttl: body.snapshot ? GHSTATS_TTL : GHSTATS_EMPTY_TTL };
        }, scope === "org" ? "v4-org" : "v4");
      }
      case "api-not-found":
        return new Response(JSON.stringify({ error: "not found" }), {
          status: 404,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        });
    }
}

export default {
  async fetch(request: Request, env: Env, ctx: Ctx): Promise<Response> {
    return withBaselineHeaders(await dispatch(request, env, ctx));
  },
};
