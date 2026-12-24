import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Section } from "./section";

const base = { id: "status", index: "01", eyebrow: "Live status", title: "What's running" };

describe("Section", () => {
  it("is labelled by its own heading", () => {
    const html = renderToStaticMarkup(<Section {...base} title="Running">body</Section>);
    expect(html).toMatch(/<section id="status" aria-labelledby="status-heading"/);
    expect(html).toMatch(/<h2 id="status-heading"[^>]*>Running<\/h2>/);
  });

  it("renders its children and hides the index from assistive technology", () => {
    const html = renderToStaticMarkup(<Section {...base}><em>body</em></Section>);
    expect(html).toContain("<em>body</em>");
    expect(html).toMatch(/<span aria-hidden="true">01 \/ <\/span>Live status/);
  });

  it("renders intro and aside when supplied", () => {
    const html = renderToStaticMarkup(
      <Section {...base} intro="Some intro" aside={<b>Some aside</b>}>body</Section>,
    );
    expect(html).toMatch(/<p [^>]*>Some intro<\/p>/);
    expect(html).toMatch(/<div class="shrink-0"><b>Some aside<\/b><\/div>/);
  });

  it("leaves out the intro and aside wrappers when they are not supplied", () => {
    const html = renderToStaticMarkup(<Section {...base}>body</Section>);
    // Only the eyebrow paragraph remains.
    expect(html.match(/<p[ >]/g)).toHaveLength(1);
    expect(html).not.toContain("shrink-0");
  });

  it("merges a caller-supplied className onto the section", () => {
    const html = renderToStaticMarkup(<Section {...base} className="bg-test">body</Section>);
    expect(html).toMatch(/<section [^>]*class="[^"]*\bbg-test\b/);
  });
});
