// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_ENDPOINTS, type EndpointStatus } from "@shared/infra";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.parse("2026-01-01T00:10:00Z");

interface QueryState {
  data?: { endpoints: EndpointStatus[]; checkedAt: string };
  isPending: boolean;
  isFetching: boolean;
  refetch: () => void;
}

let query: QueryState;

vi.mock("./use-infra-api", () => ({
  useInfraStatus: () => query,
  useNow: () => NOW,
}));

import { StatusGrid } from "./status-grid";

function ep(label: string, up: boolean | null, latencyMs: number | null): EndpointStatus {
  const base = PUBLIC_ENDPOINTS.find((p) => p.label === label)!;
  return { name: base.name, label: base.label, group: base.group, up, latencyMs };
}

function allEndpoints(up: boolean | null, latencyMs: number | null = 120): EndpointStatus[] {
  return PUBLIC_ENDPOINTS.map((p) => ep(p.label, up, latencyMs));
}

function render(): HTMLElement {
  const container = document.createElement("div");
  act(() => createRoot(container).render(<StatusGrid />));
  return container;
}

const overallText = (el: HTMLElement) => el.querySelector('[role="status"]')?.textContent ?? "";
const cards = (el: HTMLElement) => Array.from(el.querySelectorAll("li"));

beforeEach(() => {
  query = { isPending: false, isFetching: false, refetch: vi.fn() };
});

describe("StatusGrid loading", () => {
  beforeEach(() => {
    query = { isPending: true, isFetching: true, refetch: vi.fn() };
  });

  it("shows the skeleton for every public endpoint with a Checking badge", () => {
    const el = render();
    expect(cards(el)).toHaveLength(PUBLIC_ENDPOINTS.length);
    for (const li of cards(el)) expect(li.textContent).toContain("Checking");
    expect(overallText(el)).toBe("Checking services…");
  });

  it("hides latency numbers and shows the checking label on the refresh button", () => {
    const el = render();
    const button = el.querySelector("button")!;
    expect(button.textContent).toBe("checking…");
    expect(button.disabled).toBe(true);
    for (const li of cards(el)) expect(li.textContent).toContain("…");
  });
});

describe("StatusGrid overall state", () => {
  it("reports all systems operational without an up/total counter", () => {
    query.data = { endpoints: allEndpoints(true), checkedAt: "2026-01-01T00:09:00Z" };
    const el = render();
    expect(overallText(el)).toBe("All systems operational");
  });

  it("reports partial degradation with an up/total counter", () => {
    const endpoints = allEndpoints(true);
    endpoints[0] = { ...endpoints[0], up: false };
    query.data = { endpoints, checkedAt: "2026-01-01T00:09:00Z" };
    const el = render();
    expect(overallText(el)).toBe(`Partially degraded${endpoints.length - 1}/${endpoints.length}`);
  });

  it("reports services unreachable when every endpoint is down", () => {
    query.data = { endpoints: allEndpoints(false, null), checkedAt: "2026-01-01T00:09:00Z" };
    const el = render();
    expect(overallText(el)).toBe(`Services unreachable0/${PUBLIC_ENDPOINTS.length}`);
  });

  it("reports status unknown when nothing was measured", () => {
    query.data = { endpoints: allEndpoints(null, null), checkedAt: "2026-01-01T00:09:00Z" };
    const el = render();
    expect(overallText(el)).toBe(`Status unknown0/${PUBLIC_ENDPOINTS.length}`);
  });
});

describe("StatusGrid endpoint cards", () => {
  it("renders Up, Down and Unknown badges with formatted latency", () => {
    query.data = {
      endpoints: [
        ep("school.tunaos.org", true, 250),
        ep("reef.tunaos.org", false, null),
        ep("hub.tunaos.org", null, null),
        ep("hive.reilly.asia", true, 2400),
        ep("matrix.reilly.asia", true, 90),
      ],
      checkedAt: "2026-01-01T00:09:00Z",
    };
    const el = render();
    const byLabel = (label: string) => cards(el).find((li) => li.textContent?.includes(label))!;
    expect(byLabel("school.tunaos.org").textContent).toContain("Up");
    expect(byLabel("school.tunaos.org").textContent).toContain("250 ms");
    expect(byLabel("reef.tunaos.org").textContent).toContain("Down");
    expect(byLabel("reef.tunaos.org").textContent).toContain("—");
    expect(byLabel("hub.tunaos.org").textContent).toContain("Unknown");
    expect(byLabel("hive.reilly.asia").textContent).toContain("2.4 s");
  });

  it("scales the latency bar by tier and flags slow responses", () => {
    query.data = {
      endpoints: [ep("school.tunaos.org", true, 100), ep("reef.tunaos.org", true, 800), ep("hub.tunaos.org", true, 3000)],
      checkedAt: "2026-01-01T00:09:00Z",
    };
    const el = render();
    const bar = (i: number) => cards(el)[i].querySelector('[aria-hidden="true"] > div')!;
    expect(bar(0).className).toContain("w-1/4");
    expect(bar(0).className).toContain("teal");
    expect(bar(1).className).toContain("w-1/2");
    expect(bar(2).className).toContain("w-full");
    expect(bar(2).className).toContain("orange");
  });

  it("groups endpoints under the Hive and Matrix headings", () => {
    query.data = { endpoints: allEndpoints(true), checkedAt: "2026-01-01T00:09:00Z" };
    const el = render();
    const lists = el.querySelectorAll("ul");
    expect(lists).toHaveLength(2);
    expect(Array.from(el.querySelectorAll("h3")).map((h) => h.textContent)).toEqual(["Hive agent fleet", "Matrix"]);
    const hiveCount = PUBLIC_ENDPOINTS.filter((p) => p.group === "hive").length;
    expect(lists[0].querySelectorAll("li")).toHaveLength(hiveCount);
    expect(lists[1].querySelectorAll("li")).toHaveLength(PUBLIC_ENDPOINTS.length - hiveCount);
  });
});

describe("StatusGrid refresh button", () => {
  it("shows when the status was checked and refetches on click", () => {
    query.data = { endpoints: allEndpoints(true), checkedAt: "2026-01-01T00:09:00Z" };
    const el = render();
    const button = el.querySelector("button")!;
    expect(button.textContent).toBe("checked 1m ago");
    expect(button.disabled).toBe(false);
    act(() => button.click());
    expect(query.refetch).toHaveBeenCalledTimes(1);
  });

  it("is disabled while a refetch is in flight", () => {
    query.data = { endpoints: allEndpoints(true), checkedAt: "2026-01-01T00:09:00Z" };
    query.isFetching = true;
    const el = render();
    expect(el.querySelector("button")!.disabled).toBe(true);
  });

  it("offers a retry and falls back to unknown cards when the request failed", () => {
    const el = render();
    expect(el.querySelector("button")!.textContent).toBe("unavailable, retry");
    expect(cards(el)).toHaveLength(PUBLIC_ENDPOINTS.length);
    for (const li of cards(el)) expect(li.textContent).toContain("Unknown");
    expect(overallText(el)).toBe("Status unknown");
  });
});
