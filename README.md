
## Local Development

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

## Cloudflare Workers Deployment

This project is deployed as a Cloudflare Worker with static asset binding. The Worker handles request routing, redirects (http → https, www handling), and the `/infra` API endpoint, while serving the static site through the asset binding.

### Prerequisites

- Wrangler CLI: installed as a dev dependency by `npm install` (run it with `npx wrangler`)
- Cloudflare account with the domain configured

### Local Testing

```bash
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

Always build first: `wrangler deploy` uploads whatever is in `dist/public` and does not run the build itself.

[Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/), Cloudflare's Git integration, builds and deploys commits to `main`. Its build settings live in the Cloudflare dashboard, not in this repository. The GitHub Actions workflows do not deploy the site: `tests.yml` checks pull requests and `main`, and `ghstats.yml` only publishes data. Use `npm run deploy` when Workers Builds is failing or a change cannot wait for it.

### Rollback

```bash
npx wrangler deployments list          # find the last good version ID
npx wrangler rollback <version-id>     # send all traffic to it
npx wrangler deployments status        # confirm what is live
```

The Worker's Deployments tab in the Cloudflare dashboard can do the same. A rollback restores the Worker code and the static assets together, but not data fetched at runtime (see [Content and data sources](#content-and-data-sources)). Then revert the bad commit on `main`, or the next deployment ships it again. `npx wrangler tail` streams live Worker logs while you investigate.

## Project Structure

```
├── client/                 # Frontend React application
│   ├── src/
│   │   ├── components/     # React components
│   │   ├── pages/          # Page components
│   │   ├── lib/           # Utilities and API functions
│   │   └── types/         # TypeScript type definitions
│   └── public/            # Static assets
├── shared/                # Shared schemas and types
├── worker/                # Cloudflare Worker entrypoint and /infra API
└── dist/                  # Production build output
```

## Contact

The contact section links straight out — email, Matrix and LinkedIn. There is no form and no backend; messages go through the visitor's own mail or chat client.

## Content and data sources

Page text is written by hand in the repository and changes only when a new version is deployed:

- Home page sections: `client/src/components/*-section.tsx`
- Featured projects: `client/src/lib/projects-config.ts`; the repos whose star and fork counts are fetched: `shared/featured-repos.ts`
- Contact and social links: `client/src/lib/social-links.ts`
- `/infra` page: `client/src/components/infra/`, mostly `data.ts`, which is synced by hand from [hanthor/dotfiles](https://github.com/hanthor/dotfiles)

The rest comes from GitHub or live probes:

| Data | Source | Refreshed | If the source fails |
| --- | --- | --- | --- |
| Project star and fork counts | GitHub API, called by `vite.config.ts` | Each build | The card shows no counts |
| `/ghstats` snapshot | `ghstats-data` release asset | Hourly (org view: every 6 hours); Worker cache 15 min | The previous asset stays if the workflow fails; the page shows an error if the asset cannot be fetched |
| `/ghstats` recent events | GitHub events API | Worker cache 15 min | Events recorded in the snapshot |
| `/infra/api/status` | Probes of public endpoints; latest Hive release from the GitHub API | Worker cache 60 s | The endpoint is reported down; the release falls back to the `releases/latest` redirect |
| `/infra/api/activity` | GitHub API, `hanthor/dotfiles` | Worker cache 1 h | Missing values are `null`; retried after 5 min if all are |
| `/infra/api/fleet` | `fleet-facts` branch of `hanthor/dotfiles` | Worker cache 10 min | That host is `null`; retried after 1 min if all are |
| `/infra/handbook/` | GitHub Pages build of `hanthor/dotfiles` | Edge cache 5 min | The upstream error is passed through |

GitHub allows 60 unauthenticated API requests per hour per IP address, and Cloudflare's outbound addresses are shared, so the Worker can hit that limit without much traffic of its own. `GITHUB_TOKEN` is optional and raises it: set it as a build variable for the star and fork counts, and with `npx wrangler secret put GITHUB_TOKEN` for the Worker.

## GitHub API Integration

The `/ghstats` dashboard uses an hourly GitHub Actions snapshot published as the `ghstats-data` release asset.

The snapshot tracks public PRs authored by `hanthor` during the trailing 365 days, including PRs that are still open or were closed without merging. The dashboard reports created and merged PR counts and UTC daily trends separately. Daily charts for created PRs, merged PRs and lines changed overlay a trailing 7-day average; hovering, tapping or using the arrow keys on a chart shows the day's values.

A second snapshot, `ghstats-org.json`, covers every public PR in the `tuna-os` org by any author, including the Hive agents' GitHub Apps. `/ghstats?scope=org` shows it, adding top contributors and the share merged from bots. The same Worker serves `stats.tunaos.org` (a custom domain in `wrangler.jsonc`), where every page path renders the org view. `scripts/ghstats.ts --scope org` splits each weekly search window in half until it stays under GitHub's 1000-result search cap.

## License

MIT License 
