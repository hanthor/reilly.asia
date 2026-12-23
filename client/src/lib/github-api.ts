import type { RepoStats } from "@shared/featured-repos";

declare const __GITHUB_STATS__: RepoStats;

// Baked in at build time by vite.config.ts from generated/github-stats.json.
// Empty if that file is missing or its fetch failed — callers should then show
// no counts rather than zeros.
const stats: RepoStats = typeof __GITHUB_STATS__ === "undefined" ? {} : __GITHUB_STATS__;

export function getRepoStats(repoId: string): { stars: number; forks: number } | undefined {
  return stats[repoId.toLowerCase()];
}
