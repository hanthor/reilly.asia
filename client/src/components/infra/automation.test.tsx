import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActivityPayload } from "@shared/infra";
import { Automation } from "./automation";
import { MECHANISMS, PIPELINE } from "./data";

const CI_AT = "2026-01-01T00:00:00.000Z";
const RUN_URL = "https://github.com/hanthor/dotfiles/actions/runs/1";

const api = vi.hoisted(() => ({ useInfraActivity: vi.fn(), useNow: vi.fn() }));
vi.mock("./use-infra-api", () => api);

beforeEach(() => {
  api.useNow.mockReturnValue(Date.parse(CI_AT) + 3 * 60_000);
});

function payload({ ci, ...rest }: Partial<Omit<ActivityPayload, "ci">> & { ci?: Partial<ActivityPayload["ci"]> } = {}): ActivityPayload {
  return {
    windowDays: 14,
    fetchedAt: CI_AT,
    mergedTotal: 1234,
    mergedRenovate: 800,
    mergedHive: 56,
    ...rest,
    ci: { conclusion: "success", url: null, at: CI_AT, ...ci },
  };
}

function render(query: { data?: ActivityPayload; isPending?: boolean }) {
  api.useInfraActivity.mockReturnValue({ data: undefined, isPending: false, ...query });
  return renderToStaticMarkup(<Automation />);
}

const text = (html: string | undefined) => html?.replace(/<[^>]+>/g, "");

/** The markup of the <dd> that follows the <dt> whose text starts with `label`. */
const value = (html: string, label: string) => html.split(`>${label}`)[1]?.match(/<dd[^>]*>(.*?)<\/dd>/)?.[1];

const COUNTS = ["PRs merged", "merged by Renovate", "merged by Hive agents (safe paths only)"];
const counts = (html: string) => COUNTS.map((label) => text(value(html, label)));

describe("Automation counts", () => {
  it("shows the merged counts from the payload", () => {
    expect(counts(render({ data: payload() }))).toEqual(["1,234", "800", "56"]);
  });

  it("shows a dash for a count the API could not produce, but keeps a real zero", () => {
    const data = payload({ mergedTotal: 0, mergedRenovate: null, mergedHive: null });
    expect(counts(render({ data }))).toEqual(["0", "—", "—"]);
  });

  it("shows dashes when loading ended without data", () => {
    expect(counts(render({}))).toEqual(["—", "—", "—"]);
  });

  it("shows neither counts nor a CI state while pending", () => {
    const html = render({ isPending: true });
    expect(counts(html)).toEqual(["", "", ""]);
    expect(text(value(html, "CI on master"))).toBe("");
  });

  it("names the payload's window, or 30 days without data", () => {
    expect(render({ data: payload() })).toContain("last 14 days");
    expect(render({})).toContain("last 30 days");
  });
});

describe("Automation CI state", () => {
  it.each([
    ["success", "passing"],
    ["failure", "failing"],
    [null, "—"],
  ])("shows conclusion %s as %s, linked only when there is a url", (conclusion, label) => {
    const linked = value(render({ data: payload({ ci: { conclusion, url: RUN_URL } }) }), "CI on master");
    expect(text(linked)).toBe(label);
    expect(linked).toContain(`<a href="${RUN_URL}"`);

    const plain = value(render({ data: payload({ ci: { conclusion, url: null } }) }), "CI on master");
    expect(text(plain)).toBe(label);
    expect(plain).not.toContain("<a ");
  });

  it("says how long ago CI ran only when the time is known", () => {
    expect(render({ data: payload() })).toContain("CI on master, 3m ago</dt>");
    expect(render({ data: payload({ ci: { at: null } }) })).toContain("CI on master</dt>");
  });
});

describe("Automation static content", () => {
  it("renders every mechanism and every pipeline step in order", () => {
    const html = render({});
    const titles = Array.from(html.matchAll(/<h3[^>]*>([^<]*)<\/h3><\/div><p/g), (m) => m[1]);
    expect(titles).toEqual(MECHANISMS.map((m) => m.title));

    const steps = html.match(/<ol[^>]*>(.*?)<\/ol>/)?.[1].split("</li>").slice(0, -1);
    expect(steps?.map((s) => text(s)?.replace("→", ""))).toEqual(PIPELINE.map((step, i) => `0${i + 1}${step}`));
  });
});
