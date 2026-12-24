// The local JSON file that carries GitHub star/fork counts from the fetch step
// (scripts/fetch-github-stats.ts) to the bundle (vite.config.ts). Reading it
// never touches the network.
import fs from "node:fs";
import path from "node:path";
import type { RepoStats } from "./featured-repos.ts";

export interface GithubStatsArtifact {
  v: 1;
  generatedAt: string;
  stats: RepoStats;
  /** Repos the fetch step got no counts for, and why. */
  failures: { repo: string; reason: string }[];
}

export const ARTIFACT_PATH = path.resolve(import.meta.dirname, "../generated/github-stats.json");

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0;

export function parseArtifact(value: unknown): GithubStatsArtifact {
  if (
    !isObject(value) ||
    value.v !== 1 ||
    typeof value.generatedAt !== "string" ||
    !Array.isArray(value.failures) ||
    !isObject(value.stats) ||
    !Object.values(value.stats).every((s) => isObject(s) && isCount(s.stars) && isCount(s.forks))
  ) {
    throw new Error("not a v1 github-stats artifact");
  }
  return value as unknown as GithubStatsArtifact;
}

// Fails open: without a usable artifact the site builds and shows no counts.
export function loadGithubStats(
  file: string = ARTIFACT_PATH,
  log: (message: string) => void = console.log,
): RepoStats {
  try {
    const { stats, failures, generatedAt } = parseArtifact(JSON.parse(fs.readFileSync(file, "utf8")));
    log(`[github-stats] ${Object.keys(stats).length} repos, ${failures.length} failed, generated ${generatedAt}`);
    return stats;
  } catch (error) {
    log(`[github-stats] no counts in this build; run \`npm run stats:fetch\` (${(error as Error).message})`);
    return {};
  }
}
