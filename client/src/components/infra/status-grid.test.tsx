// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PUBLIC_ENDPOINTS, type StatusPayload } from "@shared/infra";
import { StatusGrid } from "./status-grid";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CHECKED_AT = "2026-01-01T00:00:00.000Z";

const api = vi.hoisted(() => ({ useInfraStatus: vi.fn(), useNow: vi.fn() }));
vi.mock("./use-infra-api", () => api);

let container: HTMLElement;
let root: Root;
const refetch = vi.fn();

beforeEach(() => {
  refetch.mockReset();
  api.useNow.mockReturnValue(Date.parse(CHECKED_AT) + 12_000);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

/** A payload whose nth endpoint has the nth `up` value; the last value repeats. */
function payload(...ups: (boolean | null)[]): StatusPayload {
  return {
    checkedAt: CHECKED_AT,
    endpoints: PUBLIC_ENDPOINTS.map(({ name, label, group }, i) => {
      const up = ups[Math.min(i, ups.length - 1)];
      return { name, label, group, up, latencyMs: up ? 120 : null };
    }),
    hive: { latestRelease: null, releaseUrl: null },
  };
}

function render(query: { data?: StatusPayload; isPending?: boolean; isFetching?: boolean }) {
  api.useInfraStatus.mockReturnValue({ data: undefined, isPending: false, isFetching: false, refetch, ...query });
  act(() => root.render(<StatusGrid />));
}

const overall = () => container.querySelector('[role="status"]')?.textContent;
const button = () => container.querySelector("button") as HTMLButtonElement;
const cards = () => Array.from(container.querySelectorAll("li"));

/** The state label on the card for the endpoint at `index` in PUBLIC_ENDPOINTS. */
function cardState(index: number) {
  const { label } = PUBLIC_ENDPOINTS[index];
  const card = cards().find((li) => li.querySelector("p + p")?.textContent === label);
  return card?.querySelector("span.rounded-full")?.textContent;
}

describe("StatusGrid overall status", () => {
  it("says it is checking while the first request is pending", () => {
    render({ isPending: true, isFetching: true });
    expect(overall()).toBe("Checking services…");
    expect(button().textContent).toBe("checking…");
  });

  it("reports operational, without a count, when every endpoint is up", () => {
    render({ data: payload(true) });
    expect(overall()).toBe("All systems operational");
  });

  it("reports degraded with the up/total count when some endpoints are down", () => {
    render({ data: payload(false, false, true) });
    const total = PUBLIC_ENDPOINTS.length;
    expect(overall()).toBe(`Partially degraded${total - 2}/${total}`);
  });

  it("reports unreachable when every endpoint is down", () => {
    render({ data: payload(false) });
    expect(overall()).toBe(`Services unreachable0/${PUBLIC_ENDPOINTS.length}`);
  });

  it("reports unknown, without a count, when there is no data", () => {
    render({});
    expect(overall()).toBe("Status unknown");
    expect(button().textContent).toBe("unavailable, retry");
  });
});

describe("StatusGrid endpoint cards", () => {
  it("labels each card Up, Down or Unknown from its own result", () => {
    render({ data: payload(true, false, null) });
    expect(cardState(0)).toBe("Up");
    expect(cardState(1)).toBe("Down");
    expect(cardState(2)).toBe("Unknown");
  });

  it("lists every public endpoint as Checking while pending", () => {
    render({ isPending: true, isFetching: true });
    expect(PUBLIC_ENDPOINTS.map((_, i) => cardState(i))).toEqual(PUBLIC_ENDPOINTS.map(() => "Checking"));
  });

  it("falls back to every public endpoint as Unknown when there is no data", () => {
    render({});
    expect(PUBLIC_ENDPOINTS.map((_, i) => cardState(i))).toEqual(PUBLIC_ENDPOINTS.map(() => "Unknown"));
  });
});

describe("StatusGrid refresh button", () => {
  it("shows how long ago the data was checked", () => {
    render({ data: payload(true) });
    expect(button().textContent).toBe("checked 12s ago");
  });

  it("calls refetch when clicked", () => {
    render({ data: payload(true) });
    expect(button().disabled).toBe(false);
    act(() => button().click());
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("is disabled while fetching", () => {
    render({ data: payload(true), isFetching: true });
    expect(button().disabled).toBe(true);
    act(() => button().click());
    expect(refetch).not.toHaveBeenCalled();
  });
});
