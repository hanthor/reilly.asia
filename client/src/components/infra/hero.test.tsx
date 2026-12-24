import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_ENDPOINTS, type ActivityPayload, type StatusPayload } from "@shared/infra";
import { InfraHero } from "./hero";

const CHECKED_AT = "2026-01-01T00:00:00.000Z";
const TOTAL = PUBLIC_ENDPOINTS.length;

const api = vi.hoisted(() => ({ useInfraStatus: vi.fn(), useInfraActivity: vi.fn(), useNow: vi.fn() }));
vi.mock("./use-infra-api", () => api);

beforeEach(() => {
  api.useNow.mockReturnValue(Date.parse(CHECKED_AT) + 12_000);
});

/** A payload whose first `down` endpoints are down and the rest up. */
function statusPayload(down = 0, hive: Partial<StatusPayload["hive"]> = {}): StatusPayload {
  return {
    checkedAt: CHECKED_AT,
    endpoints: PUBLIC_ENDPOINTS.map(({ name, label, group }, i) => ({
      name, label, group, up: i >= down, latencyMs: i >= down ? 120 : null,
    })),
    hive: { latestRelease: null, releaseUrl: null, ...hive },
  };
}

function activityPayload(ci: Partial<ActivityPayload["ci"]> = {}): ActivityPayload {
  return {
    windowDays: 30,
    fetchedAt: CHECKED_AT,
    mergedTotal: 1234,
    mergedRenovate: 800,
    mergedHive: 56,
    ci: { conclusion: "success", url: null, at: CHECKED_AT, ...ci },
  };
}

type Query<T> = { data?: T; isPending?: boolean };

function render({ status = {}, activity = {} }: { status?: Query<StatusPayload>; activity?: Query<ActivityPayload> }) {
  api.useInfraStatus.mockReturnValue({ data: undefined, isPending: false, ...status });
  api.useInfraActivity.mockReturnValue({ data: undefined, isPending: false, ...activity });
  return renderToStaticMarkup(<InfraHero />);
}

const text = (html: string | undefined) => html?.replace(/<[^>]+>/g, "");
const href = (html: string | undefined) => html?.match(/<a href="([^"]*)"/)?.[1];

/** The markup of the readout value labelled `label`. */
const row = (html: string, label: string) => html.split(`>${label}</dt>`)[1]?.split("</dd>")[0].replace(/^<dd[^>]*>/, "");
/** The text of the live "checked … ago" note. */
const checked = (html: string) => html.match(/aria-live="polite">([^<]*)</)?.[1];

describe("InfraHero service status", () => {
  it("says it is checking while the requests are pending", () => {
    const html = render({ status: { isPending: true }, activity: { isPending: true } });
    expect(text(row(html, "services"))).toBe("checking…");
    expect(checked(html)).toBe("…");
    expect(text(row(html, "hive upstream"))).toBe("…");
    expect(text(row(html, "PRs merged · 30d"))).toBe("…");
    expect(text(row(html, "CI on master"))).toBe("…");
  });

  it("says unknown and offline when loading ended without data", () => {
    const html = render({});
    expect(text(row(html, "services"))).toBe("unknown");
    expect(checked(html)).toBe("offline");
  });

  it.each([
    ["every endpoint is up", 0],
    ["some endpoints are down", 2],
    ["every endpoint is down", TOTAL],
  ])("counts the endpoints that are up when %s", (_, down) => {
    const html = render({ status: { data: statusPayload(down) } });
    expect(text(row(html, "services"))).toBe(`${TOTAL - down}/${TOTAL} up`);
    expect(checked(html)).toBe("checked 12s ago");
  });
});

describe("InfraHero Hive release", () => {
  it("links the release to its releaseUrl", () => {
    const releaseUrl = "https://github.com/hivecommons/hive/releases/tag/v5.35.5";
    const release = row(render({ status: { data: statusPayload(0, { latestRelease: "v5.35.5", releaseUrl }) } }), "hive upstream");
    expect(text(release)).toBe("v5.35.5");
    expect(href(release)).toBe(releaseUrl);
  });

  it("falls back to the releases page when there is no releaseUrl", () => {
    const release = row(render({ status: { data: statusPayload(0, { latestRelease: "v5.35.5" }) } }), "hive upstream");
    expect(text(release)).toBe("v5.35.5");
    expect(href(release)).toBe("https://github.com/hivecommons/hive/releases");
  });

  it("shows an unlinked dash when there is no release", () => {
    const release = row(render({ status: { data: statusPayload() } }), "hive upstream");
    expect(text(release)).toBe("—");
    expect(release).not.toContain("<a ");
  });
});

describe("InfraHero activity", () => {
  it("shows the merged PR count", () => {
    expect(text(row(render({ activity: { data: activityPayload() } }), "PRs merged · 30d"))).toBe("1,234");
  });

  it("links the CI state to the run when it has a url", () => {
    const url = "https://github.com/hanthor/dotfiles/actions/runs/1";
    const ci = row(render({ activity: { data: activityPayload({ conclusion: "failure", url }) } }), "CI on master");
    expect(text(ci)).toBe("failing");
    expect(href(ci)).toBe(url);
  });

  it("shows the CI state as plain text when it has no url", () => {
    const ci = row(render({ activity: { data: activityPayload() } }), "CI on master");
    expect(text(ci)).toBe("passing");
    expect(ci).not.toContain("<a ");
  });
});
