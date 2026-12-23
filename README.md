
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

## GitHub API Integration

Star and fork counts on the project cards come from `generated/github-stats.json` (not committed). `npm run stats:fetch` writes it, using `GITHUB_TOKEN` if set, and lists any repo it could not fetch under `failures`. `npm run build` runs that step first; Vite itself only reads the file. Without the file, or when GitHub is unreachable, the site still builds and shows no counts. To build from the existing file with no network access, run `npx vite build`.

The portfolio uses GitHub's public API for live repository data. The `/ghstats` dashboard uses an hourly GitHub Actions snapshot published as the `ghstats-data` release asset.

The snapshot tracks public PRs authored by `hanthor` during the trailing 365 days, including PRs that are still open or were closed without merging. The dashboard reports created and merged PR counts and UTC daily trends separately. Daily charts for created PRs, merged PRs and lines changed overlay a trailing 7-day average; hovering, tapping or using the arrow keys on a chart shows the day's values.

A second snapshot, `ghstats-org.json`, covers every public PR in the `tuna-os` org by any author, including the Hive agents' GitHub Apps. `/ghstats?scope=org` shows it, adding top contributors and the share merged from bots. The same Worker serves `stats.tunaos.org` (a custom domain in `wrangler.jsonc`), where every page path renders the org view. `scripts/ghstats.ts --scope org` splits each weekly search window in half until it stays under GitHub's 1000-result search cap.

## License

MIT License 
