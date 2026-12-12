// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Navigation from "./navigation";
import { socialLinks } from "@/lib/social-links";

// The theme toggle needs a ThemeProvider and a dropdown; it is not under test.
vi.mock("@/components/theme-toggle", () => ({ ThemeToggle: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SECTION_IDS = ["about", "consulting", "experience", "projects", "talks", "contact"];

describe("Navigation", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true, writable: true });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = "";
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const nav = () => container.querySelector("nav") as HTMLElement;
  const render = () => act(() => root.render(<Navigation />));
  const scrollTo = (y: number) =>
    act(() => {
      (window as { scrollY: number }).scrollY = y;
      window.dispatchEvent(new Event("scroll"));
    });

  describe("desktop bar", () => {
    it("is labelled as the main navigation landmark", () => {
      render();
      expect(nav().getAttribute("aria-label")).toBe("Main");
    });

    it("lists the page sections in page order, then Infra and TunaOS", () => {
      render();
      const desktop = container.querySelector("div.hidden.lg\\:flex") as HTMLElement;
      const hrefs = [...desktop.querySelectorAll("a")].map((a) => a.getAttribute("href"));
      expect(hrefs).toEqual([...SECTION_IDS.map((id) => `#${id}`), "/infra/", "https://tunaos.org"]);
      expect([...desktop.querySelectorAll("a")].map((a) => a.textContent)).toEqual([
        "About",
        "Services",
        "Experience",
        "Projects",
        "Talks",
        "Contact",
        "Infra",
        "TunaOS",
      ]);
    });

    it("opens TunaOS in a new tab without leaking the opener", () => {
      render();
      const tuna = container.querySelector('a[href="https://tunaos.org"]') as HTMLAnchorElement;
      expect(tuna.getAttribute("target")).toBe("_blank");
      expect(tuna.getAttribute("rel")).toBe("noopener noreferrer");
    });

    it("renders every social link as a labelled, external icon link", () => {
      render();
      for (const { href, label } of socialLinks) {
        const a = container.querySelector(`a[aria-label="${label}"]`) as HTMLAnchorElement;
        expect(a.getAttribute("href")).toBe(href);
        expect(a.getAttribute("target")).toBe("_blank");
        expect(a.getAttribute("rel")).toBe("noopener noreferrer");
      }
    });

    it("links the brand back to #top", () => {
      render();
      const brand = container.querySelector('a[href="#top"]') as HTMLAnchorElement;
      expect(brand.textContent).toContain("James Reilly");
    });
  });

  describe("scroll state", () => {
    it("starts with a transparent border when the page is at the top", () => {
      render();
      expect(nav().className).toContain("border-transparent");
      expect(nav().className).not.toContain("shadow-sm");
    });

    it("reads the scroll position on mount, so a reload mid-page is already bordered", () => {
      (window as { scrollY: number }).scrollY = 300;
      render();
      expect(nav().className).toContain("border-earth-rust");
      expect(nav().className).toContain("shadow-sm");
    });

    it("adds the border and shadow once the page scrolls and drops them back at the top", () => {
      render();
      scrollTo(1);
      expect(nav().className).toContain("border-earth-rust");
      expect(nav().className).toContain("shadow-sm");
      scrollTo(0);
      expect(nav().className).toContain("border-transparent");
      expect(nav().className).not.toContain("shadow-sm");
    });

    it("registers a passive scroll listener and removes it on unmount", () => {
      const add = vi.spyOn(window, "addEventListener");
      const remove = vi.spyOn(window, "removeEventListener");
      render();
      const added = add.mock.calls.find(([type]) => type === "scroll");
      expect(added?.[2]).toEqual({ passive: true });
      act(() => root.unmount());
      expect(remove.mock.calls.some(([type, fn]) => type === "scroll" && fn === added?.[1])).toBe(true);
      // afterEach unmounts again; give it a live root to unmount.
      root = createRoot(container);
    });
  });

  describe("mobile menu", () => {
    const openMenu = () => {
      render();
      const trigger = container.querySelector('button[aria-label="Open menu"]') as HTMLButtonElement;
      act(() => trigger.click());
    };
    const dialog = () => document.body.querySelector('[role="dialog"]') as HTMLElement | null;

    it("is closed until the hamburger is pressed, then shows the same links", () => {
      render();
      expect(dialog()).toBeNull();
      openMenu();
      const sheet = dialog() as HTMLElement;
      expect(sheet).not.toBeNull();
      const hrefs = [...sheet.querySelectorAll("a")]
        .map((a) => a.getAttribute("href"))
        .filter((h) => h && (h.startsWith("#") || h.startsWith("/") || h.includes("tunaos")));
      expect(hrefs).toEqual([...SECTION_IDS.map((id) => `#${id}`), "/infra/", "https://tunaos.org"]);
      expect(sheet.textContent).toContain("Site navigation");
    });

    it("closes the sheet instead of following an anchor straight away", () => {
      const target = document.createElement("section");
      target.id = "about";
      target.scrollIntoView = vi.fn();
      document.body.appendChild(target);
      openMenu();
      const link = (dialog() as HTMLElement).querySelector('a[href="#about"]') as HTMLAnchorElement;
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      act(() => void link.dispatchEvent(event));
      expect(event.defaultPrevented).toBe(true);
      expect(window.location.hash).toBe("");
    });

    it("scrolls to, records and focuses the section once the sheet has closed", async () => {
      vi.useFakeTimers();
      const target = document.createElement("section");
      target.id = "talks";
      target.scrollIntoView = vi.fn();
      const focus = vi.spyOn(target, "focus");
      document.body.appendChild(target);
      const replaceState = vi.spyOn(window.history, "replaceState");

      openMenu();
      const link = (dialog() as HTMLElement).querySelector('a[href="#talks"]') as HTMLAnchorElement;
      act(() => link.click());
      await act(async () => {
        await vi.runAllTimersAsync();
      });

      expect(dialog()).toBeNull();
      expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
      expect(replaceState).toHaveBeenCalledWith(null, "", "#talks");
      expect(target.getAttribute("tabindex")).toBe("-1");
      expect(focus).toHaveBeenCalledWith({ preventScroll: true });
      // Focus stays on the section instead of returning to the hamburger.
      expect(document.activeElement).toBe(target);
    });

    it("follows a picked link only once: a later dismissal does not scroll again", async () => {
      vi.useFakeTimers();
      const target = document.createElement("section");
      target.id = "talks";
      target.scrollIntoView = vi.fn();
      document.body.appendChild(target);
      const settle = () =>
        act(async () => {
          await vi.runAllTimersAsync();
        });

      openMenu();
      act(() => ((dialog() as HTMLElement).querySelector('a[href="#talks"]') as HTMLAnchorElement).click());
      await settle();
      expect(target.scrollIntoView).toHaveBeenCalledTimes(1);

      act(() => (container.querySelector('button[aria-label="Open menu"]') as HTMLButtonElement).click());
      act(() => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      await settle();
      expect(dialog()).toBeNull();
      expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
    });

    it("does nothing when the target section is missing from the page", async () => {
      vi.useFakeTimers();
      const replaceState = vi.spyOn(window.history, "replaceState");
      const onError = vi.fn((e: ErrorEvent) => e.preventDefault());
      window.addEventListener("error", onError);
      openMenu();
      const link = (dialog() as HTMLElement).querySelector('a[href="#contact"]') as HTMLAnchorElement;
      act(() => link.click());
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      window.removeEventListener("error", onError);
      expect(dialog()).toBeNull();
      expect(replaceState).not.toHaveBeenCalled();
      expect(onError).not.toHaveBeenCalled();
    });

    it("does not scroll when the sheet is dismissed without picking a link", async () => {
      vi.useFakeTimers();
      const target = document.createElement("section");
      target.id = "about";
      target.scrollIntoView = vi.fn();
      document.body.appendChild(target);
      openMenu();
      act(() => {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(dialog()).toBeNull();
      expect(target.scrollIntoView).not.toHaveBeenCalled();
    });
  });
});
