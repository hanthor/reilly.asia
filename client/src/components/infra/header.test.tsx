import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Architecture } from "./architecture";
import { Automation } from "./automation";
import { HANDBOOK } from "./data";
import { Fleet } from "./fleet";
import { InfraHeader } from "./header";
import { Stack } from "./stack";
import { StatusGrid } from "./status-grid";

vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => null }));
vi.mock("./use-infra-api", () => {
  const pending = () => ({ data: undefined, isPending: true, isFetching: true, isError: false, refetch: () => {} });
  return { useInfraStatus: pending, useInfraActivity: pending, useFleetFacts: pending, useNow: () => 0 };
});

const html = renderToStaticMarkup(<InfraHeader />);
const nav = html.match(/<nav aria-label="Page sections".*<\/nav>/)?.[0] ?? "";

describe("InfraHeader", () => {
  it("starts with a skip link to the main content", () => {
    expect(html).toMatch(/<header[^>]*><a href="#main"[^>]*>Skip to content<\/a>/);
  });

  it("links to the handbook", () => {
    expect(nav).toMatch(new RegExp(`<a href="${HANDBOOK}"[^>]*>Handbook</a>`));
  });

  it("links to the id of every page section, in page order", () => {
    const page = renderToStaticMarkup(
      <>
        <StatusGrid />
        <Architecture />
        <Automation />
        <Fleet />
        <Stack />
      </>,
    );
    const sectionIds = Array.from(page.matchAll(/<section id="([^"]*)"/g), (m) => m[1]);
    const targets = Array.from(nav.matchAll(/<a href="#([^"]*)"/g), (m) => m[1]);
    expect(targets).toEqual(["status", "architecture", "automation", "fleet", "stack"]);
    expect(targets).toEqual(sectionIds);
  });
});
