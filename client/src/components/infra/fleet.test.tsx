import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FACT_HOSTS, type FactHost, type FleetFacts, type FleetPayload } from "@shared/fleet";
import { CLUSTER_NODES, FLEET, hostAnchor } from "./data";
import { Fleet } from "./fleet";
import { STALE_AFTER_MS } from "./fleet-format";

const NOW = Date.parse("2026-01-10T00:00:00.000Z");
const HOSTS = [...FLEET, ...CLUSTER_NODES].flatMap((g) => g.hosts);
const UNAVAILABLE = "Live device facts are unavailable right now";

const api = vi.hoisted(() => ({ useFleetFacts: vi.fn(), useNow: vi.fn() }));
vi.mock("./use-infra-api", () => api);

beforeEach(() => {
  api.useNow.mockReturnValue(NOW);
});

function hostFacts(over: Partial<FleetFacts> = {}): FleetFacts {
  return {
    schema: 1,
    host: "himachal",
    updated: new Date(NOW - 2 * 3_600_000).toISOString(),
    groups: [],
    os: { name: "Bluefin", version: "43", codename: null, kernel: null },
    hardware: {
      vendor: null,
      model: null,
      form_factor: null,
      arch: "x86_64",
      cpu: "Intel(R) Core(TM) i7-1165G7 @ 2.80GHz",
      cpu_threads: 8,
      gpus: [],
      memory_gb: 15.6,
    },
    virtualization: null,
    uptime_days: null,
    last_apply: { at: null, ok: true },
    ...over,
  };
}

/** A payload with the given facts; every other host has not reported. */
function payload(facts: Partial<Record<FactHost, FleetFacts>> = {}): FleetPayload {
  return {
    hosts: Object.fromEntries(FACT_HOSTS.map((name) => [name, facts[name] ?? null])),
    fetchedAt: new Date(NOW).toISOString(),
  };
}

function render(query: { data?: FleetPayload; isPending?: boolean; isError?: boolean }) {
  api.useFleetFacts.mockReturnValue({ data: undefined, isPending: false, isError: false, ...query });
  return renderToStaticMarkup(<Fleet />);
}

const text = (html: string | undefined) => html?.replace(/<[^>]+>/g, "");
const articleIds = (html: string) => Array.from(html.matchAll(/<article id="([^"]*)"/g), (m) => m[1]);
/** The markup of one host's card. */
const card = (html: string, name: FactHost) => html.split(`<article id="host-${name}"`)[1]?.split("</article>")[0];
/** The text of the value labelled `label`. */
const value = (html: string | undefined, label: string) => text(html?.split(`>${label}</dt>`)[1]?.split("</dd>")[0]);

const himachal = (over?: Partial<FleetFacts>) => card(render({ data: payload({ himachal: hostFacts(over) }) }), "himachal");

describe("Fleet hosts", () => {
  it("renders an anchored card for every host", () => {
    expect(articleIds(render({ data: payload() }))).toEqual(HOSTS.map(hostAnchor));
  });

  it("says live facts are unavailable on error and still lists every host", () => {
    const html = render({ isError: true });
    expect(html).toContain(UNAVAILABLE);
    expect(value(html, "Reporting")).toBe(`—of ${FACT_HOSTS.length} machines`);
    expect(articleIds(html)).toEqual(HOSTS.map(hostAnchor));
  });

  it("does not claim facts are unavailable when the request succeeded", () => {
    expect(render({ data: payload() })).not.toContain(UNAVAILABLE);
  });
});

describe("Fleet live facts", () => {
  it("says a host without facts has no report yet, but not while loading", () => {
    const html = render({ data: payload({ himachal: hostFacts() }) });
    expect(card(html, "dilli")).toContain("No report yet");
    expect(card(html, "himachal")).not.toContain("No report yet");
    expect(render({ isPending: true })).not.toContain("No report yet");
  });

  it("shows the OS, CPU and memory a host reported", () => {
    const html = himachal();
    expect(value(html, "OS")).toBe("Bluefin 43");
    expect(value(html, "CPU")).toBe("Intel Core i7-1165G7 · 8 threads");
    expect(value(html, "Memory")).toBe("16 GB");
  });

  it.each([
    [true, "last apply ok"],
    [false, "last apply failed"],
    [null, "last apply unknown"],
  ])("shows a last apply with ok=%s as '%s'", (ok, label) => {
    expect(text(himachal({ last_apply: { at: null, ok } }))).toContain(label);
  });

  it("marks a report stale only once it is older than the threshold", () => {
    const aged = (ms: number) => text(himachal({ updated: new Date(NOW - ms).toISOString() }));
    expect(aged(STALE_AFTER_MS)).toContain("reported 3d ago");
    expect(aged(STALE_AFTER_MS)).not.toContain("stale");
    expect(aged(STALE_AFTER_MS + 1)).toContain("reported 3d ago · stale");
  });

  it("treats a report without a time as stale", () => {
    expect(text(himachal({ updated: null }))).toContain("report time unknown · stale");
  });
});

describe("Fleet summary", () => {
  it("counts the hosts that reported out of the total", () => {
    const html = render({ data: payload({ himachal: hostFacts(), goa: hostFacts({ host: "goa" }) }) });
    expect(value(html, "Reporting")).toBe(`2of ${FACT_HOSTS.length} machines`);
  });

  it("shows a dash instead of a count while loading", () => {
    expect(value(render({ isPending: true }), "Reporting")).toBe(`—of ${FACT_HOSTS.length} machines`);
  });
});
