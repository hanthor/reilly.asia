import { describe, expect, it } from "vitest"
import { featuredRepos } from "@shared/featured-repos"
import { FEATURED_PROJECTS, TAG_LINKS, getLanguageColor } from "./projects-config"

const SHARED_SUFFIX = "text-earth-brown dark:text-earth-cream border-0 hover:bg-inherit"

describe("getLanguageColor()", () => {
  it("returns the language tint plus the shared text classes", () => {
    expect(getLanguageColor("Go")).toBe(`bg-earth-teal/20 ${SHARED_SUFFIX}`)
    expect(getLanguageColor("Shell")).toBe(`bg-earth-orange/30 ${SHARED_SUFFIX}`)
    expect(getLanguageColor("Python")).toBe(`bg-earth-teal/20 ${SHARED_SUFFIX}`)
    expect(getLanguageColor("Makefile")).toBe(
      `bg-earth-brown/15 dark:bg-earth-cream/15 ${SHARED_SUFFIX}`,
    )
  })

  it("falls back to a neutral tint for an unknown language", () => {
    expect(getLanguageColor("Zig")).toBe(`bg-earth-brown/10 ${SHARED_SUFFIX}`)
    expect(getLanguageColor("")).toBe(`bg-earth-brown/10 ${SHARED_SUFFIX}`)
  })

  it("matches language names case-sensitively", () => {
    expect(getLanguageColor("go")).toBe(getLanguageColor("Zig"))
  })
})

describe("FEATURED_PROJECTS", () => {
  it("has unique names and repo ids", () => {
    const names = FEATURED_PROJECTS.map((p) => p.name)
    const ids = FEATURED_PROJECTS.map((p) => p.repoId).filter(Boolean)
    expect(new Set(names).size).toBe(names.length)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it("points each card at the GitHub repo named by its repoId", () => {
    for (const project of FEATURED_PROJECTS) {
      if (project.repoId) {
        expect(project.url).toBe(`https://github.com/${project.repoId}`)
      }
    }
  })

  it("uses https for every project, website and tag link", () => {
    const urls = [
      ...FEATURED_PROJECTS.flatMap((p) => [p.url, p.website].filter(Boolean)),
      ...Object.values(TAG_LINKS),
    ] as string[]
    for (const url of urls) {
      expect(url.startsWith("https://")).toBe(true)
    }
  })

  it("gives every card a description, a language and at least one tag", () => {
    for (const project of FEATURED_PROJECTS) {
      expect(project.description.trim()).not.toBe("")
      expect(project.language.trim()).not.toBe("")
      expect(project.tags.length).toBeGreaterThan(0)
    }
  })

  it("keeps the build-time stats list in step with the cards", () => {
    // A card whose repoId is missing from featuredRepos silently renders
    // without star/fork counts; a stale featuredRepos entry wastes an API call.
    const cardIds = FEATURED_PROJECTS.map((p) => p.repoId).filter(Boolean).sort()
    expect(cardIds).toEqual([...featuredRepos].sort())
  })
})
