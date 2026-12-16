import { describe, expect, it } from "vitest";
import {
  GITHUB_URL,
  LINKEDIN_URL,
  MATRIX_URL,
  WEBSITE_URL,
  socialLinks,
  socialLinksWithWebsite,
} from "./social-links";

describe("social links", () => {
  it("uses https for every external profile URL", () => {
    for (const url of [GITHUB_URL, LINKEDIN_URL, MATRIX_URL, WEBSITE_URL]) {
      expect(new URL(url).protocol).toBe("https:");
    }
  });

  it("lists GitHub, LinkedIn and Matrix with their constants", () => {
    expect(socialLinks.map((l) => [l.label, l.href])).toEqual([
      ["GitHub", GITHUB_URL],
      ["LinkedIn", LINKEDIN_URL],
      ["Matrix", MATRIX_URL],
    ]);
  });

  it("gives every entry an icon component and a title", () => {
    for (const l of socialLinksWithWebsite) {
      expect(l.icon).toBeTruthy();
      expect(l.title).toBe(l.label);
    }
  });

  it("extends the base list with the website entry last, leaving the base list untouched", () => {
    expect(socialLinksWithWebsite.slice(0, socialLinks.length)).toEqual(socialLinks);
    expect(socialLinksWithWebsite).toHaveLength(socialLinks.length + 1);
    expect(socialLinksWithWebsite.at(-1)?.href).toBe(WEBSITE_URL);
    expect(socialLinks.some((l) => l.href === WEBSITE_URL)).toBe(false);
  });
});
