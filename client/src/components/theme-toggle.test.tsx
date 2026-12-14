// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "./theme-provider";
import { ThemeToggle } from "./theme-toggle";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** jsdom has no matchMedia; "system" resolves against this query. */
function stubMatchMedia(dark: boolean) {
  vi.stubGlobal("matchMedia", () => ({
    matches: dark,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

/** In-memory Storage: newer Node versions expose a bare `localStorage` global that shadows jsdom's. */
function stubLocalStorage() {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
  });
  return data;
}

describe("ThemeToggle", () => {
  let container: HTMLDivElement;
  let root: Root;
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = stubLocalStorage();
    stubMatchMedia(false);
    document.documentElement.className = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <ThemeProvider>
          <ThemeToggle />
        </ThemeProvider>,
      ),
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = "";
    document.documentElement.className = "";
    document.documentElement.style.colorScheme = "";
    vi.unstubAllGlobals();
  });

  function trigger(): HTMLButtonElement {
    return container.querySelector("button") as HTMLButtonElement;
  }

  /** Radix opens the menu on a primary-button pointerdown, not on click. */
  function openMenu() {
    act(() => {
      trigger().dispatchEvent(
        new MouseEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, ctrlKey: false }),
      );
    });
  }

  function menuItems(): HTMLElement[] {
    return Array.from(document.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  }

  function choose(label: string) {
    openMenu();
    const item = menuItems().find((el) => el.textContent === label);
    expect(item, `menu item ${label}`).toBeDefined();
    act(() => item!.click());
  }

  it("exposes an accessible name for the icon-only trigger and hides both icons", () => {
    expect(trigger().textContent).toBe("Toggle theme");
    expect(trigger().querySelector(".sr-only")?.textContent).toBe("Toggle theme");
    const icons = trigger().querySelectorAll("svg");
    expect(icons).toHaveLength(2);
    icons.forEach((svg) => expect(svg.getAttribute("aria-hidden")).toBe("true"));
  });

  it("keeps the menu closed until the trigger is activated", () => {
    expect(menuItems()).toHaveLength(0);
    openMenu();
    expect(menuItems().map((el) => el.textContent)).toEqual(["Light", "Dark", "System"]);
  });

  it("applies the dark theme and persists it when Dark is chosen", () => {
    choose("Dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.classList.contains("light")).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe("dark");
    expect(storage.get("portfolio-theme")).toBe("dark");
  });

  it("applies the light theme and persists it when Light is chosen", () => {
    choose("Dark");
    choose("Light");
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(storage.get("portfolio-theme")).toBe("light");
  });

  it("follows the OS preference when System is chosen", () => {
    stubMatchMedia(true);
    choose("Light");
    choose("System");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(storage.get("portfolio-theme")).toBe("system");
  });

  it("closes the menu after a choice is made", () => {
    choose("Dark");
    expect(menuItems()).toHaveLength(0);
  });
});
