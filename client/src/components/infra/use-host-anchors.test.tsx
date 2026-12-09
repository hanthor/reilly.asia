// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHostAnchors } from "./use-host-anchors";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe() {
  useHostAnchors();
  return null;
}

let container: HTMLDivElement;
let root: Root;
let card: HTMLElement;
let link: HTMLAnchorElement;
let scrollIntoView: ReturnType<typeof vi.fn>;

function mount() {
  act(() => root.render(<Probe />));
}

function click(target: Element, init: MouseEventInit = {}) {
  const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
}

beforeEach(() => {
  vi.useFakeTimers();
  container = document.createElement("div");
  container.innerHTML = `
    <a id="to-host" href="#host-alpha"><span id="inner">alpha</span></a>
    <a id="to-missing" href="#host-missing">missing</a>
    <a id="to-other" href="#elsewhere">other</a>
    <section id="host-alpha" tabindex="-1">alpha card</section>`;
  document.body.appendChild(container);
  card = container.querySelector("#host-alpha") as HTMLElement;
  link = container.querySelector("#to-host") as HTMLAnchorElement;
  scrollIntoView = vi.fn();
  card.scrollIntoView = scrollIntoView as unknown as typeof card.scrollIntoView;
  vi.spyOn(card, "focus");
  history.replaceState(null, "", "/");
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  history.replaceState(null, "", "/");
});

describe("useHostAnchors click handling", () => {
  it("scrolls to, focuses and flashes the card, and records the hash in history", () => {
    mount();
    const event = click(link);
    expect(event.defaultPrevented).toBe(true);
    expect(window.location.hash).toBe("#host-alpha");
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
    expect(card.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(card.classList.contains("ix-flash")).toBe(true);
  });

  it("resolves a click on an element nested inside the anchor", () => {
    mount();
    click(container.querySelector("#inner") as Element);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("removes the flash class after 1800 ms and not before", () => {
    mount();
    click(link);
    vi.advanceTimersByTime(1799);
    expect(card.classList.contains("ix-flash")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(card.classList.contains("ix-flash")).toBe(false);
  });

  it("scrolls instantly when the user prefers reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    mount();
    click(link);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "center" });
  });

  it("does not push a second history entry when the hash is already current", () => {
    history.replaceState(null, "", "#host-alpha");
    const push = vi.spyOn(history, "pushState");
    mount();
    click(link);
    expect(push).not.toHaveBeenCalled();
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("restarts the flash when the same card is chosen twice", () => {
    mount();
    click(link);
    vi.advanceTimersByTime(1000);
    const remove = vi.spyOn(card.classList, "remove");
    click(link);
    // The class is removed before it is re-added so the CSS animation restarts.
    expect(remove).toHaveBeenCalledWith("ix-flash");
    expect(card.classList.contains("ix-flash")).toBe(true);
  });

  it.each([
    ["a non-primary button", { button: 1 }],
    ["the meta key", { metaKey: true }],
    ["the ctrl key", { ctrlKey: true }],
    ["the shift key", { shiftKey: true }],
    ["the alt key", { altKey: true }],
  ])("leaves a click with %s to the browser", (_name, init) => {
    mount();
    const event = click(link, init);
    expect(event.defaultPrevented).toBe(false);
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("");
  });

  it("ignores links that are not #host- anchors", () => {
    mount();
    const event = click(container.querySelector("#to-other") as Element);
    expect(event.defaultPrevented).toBe(false);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("ignores a #host- link whose card is not on the page", () => {
    mount();
    const event = click(container.querySelector("#to-missing") as Element);
    expect(event.defaultPrevented).toBe(false);
    expect(window.location.hash).toBe("");
  });

  it("ignores clicks that are not on a link", () => {
    mount();
    const event = click(card);
    expect(event.defaultPrevented).toBe(false);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("ignores a click another handler already cancelled", () => {
    mount();
    const cancel = (e: Event) => e.preventDefault();
    document.body.addEventListener("click", cancel);
    try {
      click(link);
    } finally {
      document.body.removeEventListener("click", cancel);
    }
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

describe("useHostAnchors hash navigation", () => {
  it("reveals the card on popstate when the hash is a host anchor", () => {
    mount();
    history.replaceState(null, "", "#host-alpha");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(card.classList.contains("ix-flash")).toBe(true);
  });

  it("ignores popstate for other hashes", () => {
    mount();
    history.replaceState(null, "", "#elsewhere");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("does nothing on popstate when the card does not exist", () => {
    mount();
    history.replaceState(null, "", "#host-missing");
    expect(() =>
      act(() => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      }),
    ).not.toThrow();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("honours a #host- hash present on first load after a 50 ms delay", () => {
    history.replaceState(null, "", "#host-alpha");
    mount();
    expect(scrollIntoView).not.toHaveBeenCalled();
    vi.advanceTimersByTime(50);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(card.focus).toHaveBeenCalled();
  });

  it("does not reveal on first load when the hash is not a host anchor", () => {
    history.replaceState(null, "", "#elsewhere");
    mount();
    vi.advanceTimersByTime(100);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("cancels the pending first-load reveal when unmounted", () => {
    history.replaceState(null, "", "#host-alpha");
    mount();
    act(() => root.render(null));
    vi.advanceTimersByTime(100);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

describe("useHostAnchors cleanup", () => {
  it("stops handling clicks and popstate after unmount", () => {
    mount();
    act(() => root.render(null));
    const event = click(link);
    expect(event.defaultPrevented).toBe(false);
    history.replaceState(null, "", "#host-alpha");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});
