#!/usr/bin/env node
// Fetch star/fork counts for the featured repos and write the local artifact
// that vite.config.ts bundles. Runs as `npm run stats:fetch`, and before
// `npm run build` through the prebuild hook. GITHUB_TOKEN is optional.
//
// Best-effort: a repo that fails is listed in the artifact's `failures` and
// shows no counts; the exit status stays 0 so a build works offline.

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { featuredRepos, type RepoStats } from "../shared/featured-repos.ts";
import { ARTIFACT_PATH, isCount, type GithubStatsArtifact } from "../shared/github-stats-artifact.ts";

interface GenerateOptions {
  repos?: readonly string[];
  token?: string;
  timeoutMs?: number;
  now?: Date;
  fetcher?: (url: string, init?: RequestInit) => Promise<Response>;
}

export async function generateGithubStats({
  repos = featuredRepos,
  token,
  timeoutMs = 8000,
  now = new Date(),
  fetcher = fetch,
}: GenerateOptions = {}): Promise<GithubStatsArtifact> {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const results = await Promise.all(
    repos.map(async (repo) => {
      try {
        const res = await fetcher(`https://api.github.com/repos/${repo}`, {
          headers,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) return { repo, reason: `HTTP ${res.status}` };
        const data = (await res.json()) as { stargazers_count?: unknown; forks_count?: unknown } | null;
        const stars = data?.stargazers_count;
        const forks = data?.forks_count;
        if (!isCount(stars) || !isCount(forks)) return { repo, reason: "malformed response" };
        return { repo, counts: { stars, forks } };
      } catch (error) {
        return { repo, reason: error instanceof Error ? error.message : String(error) };
      }
    }),
  );

  const stats: RepoStats = {};
  const failures: GithubStatsArtifact["failures"] = [];
  for (const result of results) {
    if (result.counts) stats[result.repo.toLowerCase()] = result.counts;
    else failures.push({ repo: result.repo, reason: result.reason });
  }
  return { v: 1, generatedAt: now.toISOString(), stats, failures };
}

export function writeArtifact(artifact: GithubStatsArtifact, file: string = ARTIFACT_PATH): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(artifact, null, 2)}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const artifact = await generateGithubStats({ token: process.env.GITHUB_TOKEN });
  writeArtifact(artifact);
  for (const { repo, reason } of artifact.failures) console.warn(`[github-stats] ${repo}: ${reason}`);
  console.log(`[github-stats] fetched ${Object.keys(artifact.stats).length}/${featuredRepos.length} repos`);
}
