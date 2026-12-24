# Public `/infra` API

The Worker serves three read-only JSON endpoints, which feed the page at <https://reilly.asia/infra/>:

| Endpoint | Returns | `max-age` | `max-age` when empty |
| --- | --- | --- | --- |
| `/infra/api/status` | Health of the public endpoints, latest Hive release | 60 s | – |
| `/infra/api/activity` | Merged pull request counts and latest CI run of `hanthor/dotfiles` | 3600 s | 300 s |
| `/infra/api/fleet` | Facts published by each fleet machine | 600 s | 60 s |

**These responses are public.** There is no authentication, and any website can read them. Never add a secret, a private hostname or address, or a non-public URL to a payload.

The code is in [`worker/index.ts`](../worker/index.ts) (HTTP and caching), [`worker/api.ts`](../worker/api.ts) (upstream calls), [`shared/infra.ts`](../shared/infra.ts) and [`shared/fleet.ts`](../shared/fleet.ts) (payload types and sanitizing). Change this page together with them.

## Common behavior

### Requests

- The base URL is `https://reilly.asia`. Requests over `http://` or to `www.reilly.asia` get a `301` to it. `stats.tunaos.org` does not serve this API.
- Only `GET` and `HEAD` are allowed. Any other method, on any path under `/infra/`, gets `405` with `Allow: GET, HEAD` and the plain-text body `Method Not Allowed`.
- There are no parameters. The query string is ignored and is not part of the cache key, so it cannot be used to bypass the cache.
- Paths match exactly. `/infra/api` and every other path below it, including `/infra/api/status/` with a trailing slash, get `404` with the JSON body `{"error":"not found"}`.

### CORS

Endpoint responses carry `Access-Control-Allow-Origin: *`, so a browser on any origin can read them with a simple `GET`. `OPTIONS` gets `405`, so a request that needs a preflight (for example, one with a custom header) fails. The `301`, `404` and `405` responses have no CORS header.

### Caching

- A response has `Cache-Control: public, max-age=<seconds>` with the value from the table above. The Worker also stores it in the Cloudflare cache (`caches.default`) for that time. That cache is local to each data center, so two clients can see different snapshots.
- `checkedAt` and `fetchedAt` give the time the payload was built. Use them, not the time of the request, to judge its age.
- "Empty" means that no upstream gave a usable answer. The shorter lifetime lets the endpoint recover quickly. A partly filled payload keeps the normal lifetime.
- When the cache is unavailable, the Worker builds the payload for that request.

### Failures

An upstream failure does not change the HTTP status: the endpoint returns `200` and the affected values are `null` (or `up: false` for a probe). Each upstream request is aborted if response headers take longer than 5 seconds.

If building the payload fails unexpectedly, the response is still `200`, with the body `{"error":"unavailable"}` and `max-age=30`. The Worker does not store it in the Cloudflare cache. Clients must therefore check for `error`, not only the status code.

Timestamps are ISO 8601 strings in UTC.

## `GET /infra/api/status`

```json
{
  "checkedAt": "2026-01-01T12:00:00.000Z",
  "endpoints": [
    { "name": "School Hive", "label": "school.tunaos.org", "group": "hive", "up": true, "latencyMs": 84 }
  ],
  "hive": {
    "latestRelease": "v5.35.5",
    "releaseUrl": "https://github.com/hivecommons/hive/releases/tag/v5.35.5"
  }
}
```

| Field | Type | Meaning |
| --- | --- | --- |
| `checkedAt` | string | When the payload was built |
| `endpoints[].name` | string | Display name |
| `endpoints[].label` | string | Hostname; the probed path is not included |
| `endpoints[].group` | `"hive"` or `"matrix"` | Service group |
| `endpoints[].up` | boolean or null | `true` for a 2xx answer, `false` for any other answer, an error or a timeout. The type allows `null` for "not measured", but the Worker does not currently send it |
| `endpoints[].latencyMs` | number or null | Milliseconds until the response headers, also for a non-2xx answer; `null` on an error or timeout |
| `hive.latestRelease` | string or null | Tag of the latest `hivecommons/hive` release |
| `hive.releaseUrl` | string or null | Page of that release |

The Worker sends one unauthenticated `GET` to each entry of `PUBLIC_ENDPOINTS` in `shared/infra.ts` and returns the results in that order. It does not follow redirects, so a 3xx answer counts as down.

The release comes from the GitHub API. If that gives no tag, the Worker reads it from the redirect of the `releases/latest` page. If both fail, both `hive` fields are `null`.

This endpoint has no shorter lifetime for failures: a result with every probe down is also cached for 60 seconds.

## `GET /infra/api/activity`

```json
{
  "windowDays": 30,
  "fetchedAt": "2026-01-31T12:00:00.000Z",
  "mergedTotal": 42,
  "mergedRenovate": 20,
  "mergedHive": 15,
  "ci": {
    "conclusion": "success",
    "url": "https://github.com/hanthor/dotfiles/actions/runs/1",
    "at": "2026-01-31T11:00:00Z"
  }
}
```

| Field | Type | Meaning |
| --- | --- | --- |
| `windowDays` | number | Length of the counting window, currently 30 |
| `fetchedAt` | string | When the payload was built |
| `mergedTotal` | number or null | Pull requests merged in the window |
| `mergedRenovate` | number or null | Those authored by the Renovate app; part of `mergedTotal` |
| `mergedHive` | number or null | Those authored by the `hanthor-hive-agent` app; part of `mergedTotal` |
| `ci.conclusion` | string or null | GitHub Actions conclusion of the latest completed `ci.yml` run on `master` |
| `ci.url` | string or null | Page of that run |
| `ci.at` | string or null | When that run was last updated |

All values describe `hanthor/dotfiles`. The window starts at the beginning of the UTC date 30 days before `fetchedAt`, not exactly 30 × 24 hours earlier. The `ci` run is the latest one, whether or not it is in the window.

The three counts and the CI run are four separate GitHub requests, so one can be `null` while the others have values. `null` means unknown; `0` means that GitHub reported none. The payload is empty (300-second lifetime) when all three counts and `ci.conclusion` are `null`.

## `GET /infra/api/fleet`

```json
{
  "fetchedAt": "2026-01-01T12:00:00.000Z",
  "hosts": {
    "himachal": {
      "schema": 1,
      "host": "himachal",
      "updated": "2026-01-01T11:30:00Z",
      "groups": ["desktops"],
      "os": { "name": "Example Linux", "version": "44", "codename": null, "kernel": "7.0.0" },
      "hardware": {
        "vendor": "Example",
        "model": "Model 1",
        "form_factor": "laptop",
        "arch": "x86_64",
        "cpu": "Example CPU",
        "cpu_threads": 16,
        "gpus": ["Example GPU"],
        "memory_gb": 31.2
      },
      "virtualization": null,
      "uptime_days": 3.5,
      "last_apply": { "at": "2026-01-01T10:00:00Z", "ok": true }
    },
    "kanpur": null
  }
}
```

The example is shortened. `hosts` always has one key for each name in `FACT_HOSTS`: `himachal`, `kanpur`, `dilli`, `kerala`, `mumbai`, `goa`, `punjab` and `termux`.

A host is `null` when its file is missing, cannot be fetched, is longer than 65,536 characters, is not valid JSON, or is not a JSON object. One host's failure does not affect the others. The payload is empty (60-second lifetime) when every host is `null`.

### Host fields

Every field below is always present in a non-null host. Unless the table says otherwise, a missing or invalid value is `null`.

| Field | Type | Meaning and limits |
| --- | --- | --- |
| `schema` | `1` | Version of this shape |
| `host` | string | The requested host name, never the name claimed in the file |
| `updated` | string or null | When the machine last wrote its facts |
| `groups` | string[] | Up to 8 names of 1–32 letters, digits, `_` or `-`; `[]` if none |
| `os.name` | string or null | Up to 60 characters |
| `os.version`, `os.codename` | string or null | Up to 40 characters each |
| `os.kernel` | string or null | Up to 80 characters |
| `hardware.vendor` | string or null | Up to 60 characters |
| `hardware.model` | string or null | Up to 80 characters |
| `hardware.form_factor` | string or null | Up to 40 characters |
| `hardware.arch` | string or null | Up to 20 characters |
| `hardware.cpu` | string or null | Up to 120 characters |
| `hardware.cpu_threads` | number or null | Integer, 1–4096 |
| `hardware.gpus` | string[] | Up to 4 names of up to 120 characters; `[]` if none |
| `hardware.memory_gb` | number or null | 0.01–100,000 before rounding to one decimal |
| `virtualization` | string or null | Hypervisor if the machine is a guest, for example `kvm`; up to 30 characters |
| `uptime_days` | number or null | 0–36,500, rounded to one decimal |
| `last_apply.at` | string or null | When the configuration was last applied |
| `last_apply.ok` | boolean or null | Whether that apply succeeded |

A host with old facts is still returned. Check `updated` to see how old they are; `fetchedAt` is only the time the Worker read the files.

### Sanitizing

The machines write these files themselves, to the public `fleet-facts` branch of `hanthor/dotfiles`. The Worker treats them as untrusted:

- Fields not listed above are dropped.
- In strings, control characters and anything shaped like an IPv4, IPv6 or MAC address are removed, whitespace is collapsed, and separators at the ends are trimmed. A string over its limit is cut and ends in `…`. An empty result becomes `null`.
- Lists drop duplicates and unusable entries.
- Numbers can also be sent as numeric strings. A value out of range becomes `null`.
- Booleans can also be sent as `"true"`, `"True"`, `1`, `"1"` and their false equivalents.
- Dates must be between the years 2000 and 2100, and are returned with seconds precision.

Sanitizing is a safety net, not a secrecy filter. It does not recognize tokens, serial numbers or private hostnames inside an allowed field, and the source files are public anyway. A machine must not publish such data.
