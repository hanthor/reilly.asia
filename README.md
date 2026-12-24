# reilly.asia

The source of [reilly.asia](https://reilly.asia), James Reilly's portfolio and infrastructure hub. It is a static React site served by a single Cloudflare Worker, with no database or application server.

| Page | What it shows |
| --- | --- |
| `/` | Portfolio: experience, expertise, projects, talks, consulting and contact links |
| `/infra` | Infrastructure overview: live endpoint health, repo automation activity and per-machine facts |
| `/ghstats` | GitHub pull request statistics, also served for the `tuna-os` org at [stats.tunaos.org](https://stats.tunaos.org) |

See [ROADMAP.md](./ROADMAP.md) for planned work and [CONTRIBUTING.md](./CONTRIBUTING.md) for how to propose a change.

## Prerequisites

- Node.js 22.22.2 or newer in the 22 line, or 24.15 or newer (required by Wrangler and jsdom; CI runs Node 22), with the npm that ships with it
- For deployment only: a Cloudflare account that manages the domains in `wrangler.jsonc`

No environment variables are needed for local development. `GITHUB_TOKEN` is optional and raises GitHub API rate limits: export it before `npm run build` for the star and fork counts fetched at build time, or set it as a Worker secret (`npx wrangler secret put GITHUB_TOKEN`) for the live API endpoints. Without counts the build still succeeds.

## Local Development

```bash
npm install
npm run dev
```

`npm run dev` serves the client only, so the Worker's API endpoints are not available. To run the site with the Worker, see [Local Testing](#local-testing).

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server for the client |
| `npm run build` | Build the client into `dist/public/`; npm runs `npm run prebuild` first |
| `npm run prebuild` | Hook that runs `npm run stats:fetch` before each build; no need to call it yourself |
| `npm run stats:fetch` | Fetch the project cards' star and fork counts into `generated/github-stats.json` |
| `npm run preview` | Serve the built client on port 3000, without the Worker |
| `npm run wrangler:dev` | Run the Worker locally with the built client |
| `npm run check` | Type-check `client/`, `shared/` and `worker/` with `tsc` |
| `npm run test` | Run the Vitest suite once, with coverage for `shared/` and `worker/` |
| `npm run test:watch` | Re-run tests as files change |
| `npm run test:ui` | Re-run tests as files change, in the Vitest browser UI |
| `npm run deploy` | Deploy the Worker and the built client to Cloudflare |

CI runs `npm run check` and `npm test` on every pull request. Tests sit next to the code they cover as `*.test.ts` or `*.test.tsx`; to run one file, use `npx vitest run worker/routes.test.ts`.

## Cloudflare Workers Deployment

This project is deployed as a Cloudflare Worker with static asset binding. The Worker handles request routing, redirects (http → https, www handling), and the `/infra/api/*` and `/api/ghstats` endpoints, while serving the static site through the asset binding.

Wrangler, the Cloudflare CLI, is installed as a dev dependency by `npm install`; run it with `npx wrangler`.

### Local Testing

```bash
# The Worker serves dist/public, so build first
npm run build

# Start local development server (mimics Worker environment)
npm run wrangler:dev
```

### Deployment

```bash
# Build the project
npm run build

# Deploy to Cloudflare Workers
npm run deploy
```

`npm run deploy` runs `wrangler deploy` against `wrangler.jsonc`; authenticate first with `npx wrangler login` (or set `CLOUDFLARE_API_TOKEN`).

## Project Structure

```
├── client/                  # Frontend React application (Vite root)
│   ├── src/
│   │   ├── components/      # Page sections and UI components
│   │   │   ├── infra/       # Components for the /infra page
│   │   │   └── ui/          # Shared UI primitives
│   │   ├── lib/             # Utilities, project list and social links
│   │   └── pages/           # One component per route
│   └── public/              # Static assets and _headers
├── shared/                  # Types, data and helpers used by client, worker and scripts
├── worker/                  # Cloudflare Worker: routing, redirects and API endpoints
├── scripts/                 # GitHub stats: hourly snapshot (ghstats.ts), build-time counts (fetch-github-stats.ts)
├── docs/                    # API reference for /infra
├── .github/                 # CI and hourly GitHub stats workflows
├── wrangler.jsonc           # Worker, asset and domain configuration
└── dist/public/             # Production build output (generated), served by the Worker
```

### Architecture

The Worker (`worker/index.ts`) runs first for every request on reilly.asia:

- `http://` and `www.` requests redirect to `https://reilly.asia`.
- `/infra/api/status`, `/infra/api/activity` and `/infra/api/fleet` return cached JSON built from live endpoint probes, GitHub and the fleet's published facts.
- `/api/ghstats` returns the latest GitHub stats snapshot plus recent events.
- `/infra/handbook/*` proxies the handbook published on GitHub Pages from `hanthor/dotfiles`.
- Everything else comes from the static build in `dist/public/`, where the React app picks the page with [wouter](https://github.com/molefrog/wouter).

## Contact

The contact section links straight out — email, Matrix and LinkedIn. There is no form and no backend; messages go through the visitor's own mail or chat client.

## GitHub API Integration

Star and fork counts on the project cards come from `generated/github-stats.json` (not committed). `npm run stats:fetch` writes it, using `GITHUB_TOKEN` if set, and lists any repo it could not fetch under `failures`. `npm run build` runs that step first, through the `npm run prebuild` hook; Vite itself only reads the file. Without the file, or when GitHub is unreachable, the site still builds and shows no counts. To build from the existing file with no network access, run `npx vite build`.

The portfolio uses GitHub's public API for live repository data. The `/ghstats` dashboard uses an hourly GitHub Actions snapshot published as the `ghstats-data` release asset.

The snapshot tracks public PRs authored by `hanthor` during the trailing 365 days, including PRs that are still open or were closed without merging. The dashboard reports created and merged PR counts and UTC daily trends separately. Daily charts for created PRs, merged PRs and lines changed overlay a trailing 7-day average; hovering, tapping or using the arrow keys on a chart shows the day's values.

A second snapshot, `ghstats-org.json`, covers every public PR in the `tuna-os` org by any author, including the Hive agents' GitHub Apps. `/ghstats?scope=org` shows it, adding top contributors and the share merged from bots. The same Worker serves `stats.tunaos.org` (a custom domain in `wrangler.jsonc`), where every page path renders the org view. `scripts/ghstats.ts --scope org` splits each weekly search window in half until it stays under GitHub's 1000-result search cap.

## License

MIT License 
