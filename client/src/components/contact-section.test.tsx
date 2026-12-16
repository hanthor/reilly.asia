// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { LINKEDIN_URL, MATRIX_URL } from "@/lib/social-links";
import ContactSection from "./contact-section";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(): HTMLElement {
  const container = document.createElement("div");
  act(() => createRoot(container).render(<ContactSection />));
  return container;
}

function link(el: HTMLElement, title: string): HTMLAnchorElement {
  const a = Array.from(el.querySelectorAll("a")).find((x) => x.textContent?.startsWith(title));
  if (!a) throw new Error(`no contact link titled ${title}`);
  return a;
}

describe("ContactSection", () => {
  it("anchors itself as #contact so the navigation can scroll to it", () => {
    expect(render().querySelector("section")?.id).toBe("contact");
  });

  it("lists email, Matrix and LinkedIn in that order", () => {
    const titles = Array.from(render().querySelectorAll("a")).map(
      (a) => a.querySelector("div > div")?.textContent,
    );
    expect(titles).toEqual(["Email", "Matrix", "LinkedIn"]);
  });

  it("links the email entry with mailto: and shows the address as its subtitle", () => {
    const a = link(render(), "Email");
    const href = a.getAttribute("href") ?? "";
    expect(href).toMatch(/^mailto:[^@\s]+@[^@\s]+$/);
    expect(a.textContent).toContain(href.slice("mailto:".length));
  });

  it("opens mailto: in the same tab, with no target or rel", () => {
    const a = link(render(), "Email");
    expect(a.hasAttribute("target")).toBe(false);
    expect(a.hasAttribute("rel")).toBe(false);
  });

  it("opens Matrix and LinkedIn in a new tab with noopener noreferrer", () => {
    const el = render();
    for (const [title, url] of [
      ["Matrix", MATRIX_URL],
      ["LinkedIn", LINKEDIN_URL],
    ]) {
      const a = link(el, title);
      expect(a.getAttribute("href")).toBe(url);
      expect(a.getAttribute("target")).toBe("_blank");
      expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });
});
