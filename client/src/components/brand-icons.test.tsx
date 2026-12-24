// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GithubIcon, LinkedinIcon } from "./brand-icons";

function svg(markup: string): Element {
  const el = new DOMParser().parseFromString(markup, "text/html").querySelector("svg");
  if (!el) throw new Error("no svg rendered");
  return el;
}

describe.each([
  ["GithubIcon", GithubIcon],
  ["LinkedinIcon", LinkedinIcon],
])("%s", (_name, Icon) => {
  it("passes className and aria-hidden to the svg", () => {
    const el = svg(renderToStaticMarkup(<Icon className="h-4 w-4" aria-hidden="true" />));
    expect(el.getAttribute("class")).toBe("h-4 w-4");
    expect(el.getAttribute("aria-hidden")).toBe("true");
  });

  it("is hidden from assistive technology by default, as lucide icons are", () => {
    expect(svg(renderToStaticMarkup(<Icon />)).getAttribute("aria-hidden")).toBe("true");
  });

  it("takes its width and height from size, 24 by default", () => {
    const dims = (el: Element) => [el.getAttribute("width"), el.getAttribute("height")];
    expect(dims(svg(renderToStaticMarkup(<Icon />)))).toEqual(["24", "24"]);
    expect(dims(svg(renderToStaticMarkup(<Icon size={20} />)))).toEqual(["20", "20"]);
  });

  it("draws in the text colour, like the lucide icons next to it", () => {
    const el = svg(renderToStaticMarkup(<Icon />));
    expect(el.getAttribute("stroke")).toBe("currentColor");
    expect(el.getAttribute("fill")).toBe("none");
    expect(el.children.length).toBeGreaterThan(0);
  });
});

describe("lucide-react imports", () => {
  it("never include the brand icons that lucide-react 1 removed", () => {
    const src = path.resolve(import.meta.dirname, "..");
    const offenders = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .filter((file) =>
        [...readFileSync(path.join(src, file), "utf8").matchAll(/import\s[^;]*?\sfrom\s+["']lucide-react["']/g)].some(
          ([statement]) => /\b(Lucide)?(Github|Linkedin)(Icon)?\b/.test(statement),
        ),
      );
    expect(offenders).toEqual([]);
  });
});
