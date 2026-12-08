// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider, useTheme } from "./theme-provider";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Listener = () => void;

/** A controllable prefers-color-scheme query; jsdom has no matchMedia. */
function stubMatchMedia(initialDark: boolean) {
  const listeners = new Set<Listener>();
  const media = {
    matches: initialDark,
    addEventListener: vi.fn((_: string, fn: Listener) => listeners.add(fn)),
    removeEventListener: vi.fn((_: string, fn: Listener) => listeners.delete(fn)),
  };
  vi.stubGlobal("matchMedia", () => media);
  return {
    media,
    listeners,
    setDark(dark: boolean) {
      media.matches = dark;
      act(() => listeners.forEach((fn) => fn()));
    },
  };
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
}

let current: ReturnType<typeof useTheme>;
function Probe() {
  current = useTheme();
  return null;
}

describe("ThemeProvider", () => {
  let container: HTMLDivElement;
  let root: Root;

  const mount = (props: Partial<React.ComponentProps<typeof ThemeProvider>> = {}) =>
    act(() =>
      root.render(
        <ThemeProvider {...props}>
          <Probe />
        </ThemeProvider>,
      ),
    );
  const html = () => document.documentElement;

  beforeEach(() => {
    stubLocalStorage();
    html().className = "";
    html().style.colorScheme = "";
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("defaults to the system theme and applies the OS preference", () => {
    stubMatchMedia(true);
    mount();
    expect(current.theme).toBe("system");
    expect(html().classList.contains("dark")).toBe(true);
    expect(html().style.colorScheme).toBe("dark");
  });

  it("resolves system to light when the OS prefers light", () => {
    stubMatchMedia(false);
    mount();
    expect(html().classList.contains("light")).toBe(true);
    expect(html().classList.contains("dark")).toBe(false);
    expect(html().style.colorScheme).toBe("light");
  });

  it("prefers a stored theme over defaultTheme", () => {
    stubMatchMedia(false);
    localStorage.setItem("portfolio-theme", "dark");
    mount({ defaultTheme: "light" });
    expect(current.theme).toBe("dark");
    expect(html().classList.contains("dark")).toBe(true);
  });

  it("falls back to defaultTheme when nothing is stored", () => {
    stubMatchMedia(true);
    mount({ defaultTheme: "light" });
    expect(current.theme).toBe("light");
    expect(html().classList.contains("light")).toBe(true);
    expect(html().classList.contains("dark")).toBe(false);
  });

  it("setTheme persists under the storage key and swaps the root class", () => {
    stubMatchMedia(false);
    mount({ storageKey: "custom-key" });
    act(() => current.setTheme("dark"));
    expect(localStorage.getItem("custom-key")).toBe("dark");
    expect(localStorage.getItem("portfolio-theme")).toBeNull();
    expect(current.theme).toBe("dark");
    expect(html().className).toBe("dark");
    expect(html().style.colorScheme).toBe("dark");
  });

  it("follows live OS changes only while the theme is system", () => {
    const os = stubMatchMedia(false);
    mount();
    expect(html().classList.contains("light")).toBe(true);
    os.setDark(true);
    expect(html().classList.contains("dark")).toBe(true);

    act(() => current.setTheme("light"));
    expect(os.media.removeEventListener).toHaveBeenCalled();
    expect(os.listeners.size).toBe(0);
    os.setDark(false);
    os.setDark(true);
    expect(html().classList.contains("light")).toBe(true);
    expect(html().classList.contains("dark")).toBe(false);
  });

  it("does not subscribe to OS changes for an explicit theme", () => {
    const os = stubMatchMedia(true);
    localStorage.setItem("portfolio-theme", "light");
    mount();
    expect(os.media.addEventListener).not.toHaveBeenCalled();
  });
});

describe("useTheme outside a provider", () => {
  it("returns the inert default state", () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => root.render(<Probe />));
    expect(current.theme).toBe("system");
    expect(current.setTheme("dark")).toBeNull();
    act(() => root.unmount());
  });
});
