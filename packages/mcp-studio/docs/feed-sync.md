# Feed sync (new upstream episodes)

`scripts/sync-feeds.mjs` keeps hosted podcast archives up to date. It reads the
show config, fetches each upstream RSS feed and imports only episodes that are
not in the tenant yet.

Idempotent by design: an episode counts as present when **title + publish date**
match, so re-runs and partial failures are safe. Slugs are derived from the
title and de-duplicated across the tenant, so shows that reuse an episode title get distinct slugs. Audio assets are reused by
`originalFilename` when a previous run uploaded before failing.

## Repair PUBLIC audio on PAID shows

Audio for a PAID show is uploaded PRIVATE, but imports from before that rule
uploaded it PUBLIC. Those episodes are already in the studio, so the
title+date dedupe skips them and the upload reuse path never runs for them.

Each run therefore scans the show's existing episodes and demotes any audio
that is still `PUBLIC` through `POST /api/v1/episodes/{id}/audio/demote`, which
copies the asset to the private prefix in place (same asset id, so the episode
and its RSS enclosure keep working) and drops the public object. `--dry-run`
lists them as `! would demote <date> <title>` and reports `N to demote` in the
summary; a real run reports `N demoted`. `FREE` episodes are never demoted -
their audio has to stay public and the API rejects it.

The scan only sees assets in the show's `audioFolderId`. An asset moved out of
that folder by hand is reported by the API's media list, not by this script.
Episodes with a pending working draft are skipped: their listed policy/audio is
the draft overlay, and publishing or discarding the draft already settles audio
visibility on the live row.

A draft episode with the same title counts as already imported, so a re-run
does not create a duplicate next to the draft.

## Environment

```sh
export DIRECTWERK_API_BASE_URL=https://api.directwerk.org
export DIRECTWERK_API_KEY=dwk_...          # content:write
export DIRECTWERK_TENANT_HOST=lucanerlich.directwerk.org
```

The API key stays in the environment, never in `feeds.json`. The config holds
tenant content ids only.

## Run

```sh
cd packages/mcp-studio

# What would change?
node scripts/sync-feeds.mjs --config scripts/feeds.json --dry-run

# One show
node scripts/sync-feeds.mjs --config scripts/feeds.json --show "Hyrule Podcasters"

# Everything
node scripts/sync-feeds.mjs --config scripts/feeds.json
```

Options: `--show NAME` (exact name from the config), `--limit N` (newest N),
`--dry-run`. Exit code 1 when any show or episode failed.

## What it writes

For each new episode: upload-url → S3 PUT → confirm → create episode (audio,
cover, duration, format, categories, next sequence number) → publish with the
feed's `pubDate` (future dates are scheduled instead). No subscriber
notifications are sent.

Audio keeps the enclosure format: MP3 uploads as `.mp3`, m4a enclosures upload
as `.m4a` (Lokathor's archive mixes both). Artwork uses the MIME type of its URL
extension, so PNG episode covers stay PNG.

Defaults per show: `accessPolicy: PAID`, level 1, `numbering: "sequence"`
(continues `max(episodeNumber) + 1`), series cover unless the item has its own
artwork.

## Add a new show

1. Create the series and a format in Studio (or with the MCP
   `create_series` / `create_format`), e.g. `slug`, title, language, cover.
2. Create the media folders `Audio` and `Cover` and upload the series cover;
   note the folder ids and the cover asset id.
3. Add an entry to `scripts/feeds.json` with `feedUrl`, `seriesId`, `formatId`,
   `audioFolderId`, `coverFolderId`, `seriesCoverAssetId`, optional
   `categoryIds`.
4. `--dry-run` for that show. It should list only missing episodes.
5. Run it, then verify:

```sh
curl -s -H "Authorization: Bearer $DIRECTWERK_API_KEY" \
  -H "X-Tenant-Host: $DIRECTWERK_TENANT_HOST" \
  "$DIRECTWERK_API_BASE_URL/api/v1/episodes?seriesId=<id>&limit=500" \
  | jq '.data | length'
```

## Schedule it

Cron example (daily at 04:15, env from a root-only file):

```cron
15 4 * * * set -a; . /etc/directwerk/feed-sync.env; set +a; cd /srv/directwerk/packages/mcp-studio && node scripts/sync-feeds.mjs --config scripts/feeds.json >> /var/log/directwerk-feed-sync.log 2>&1
```

Do not run two syncs for the same show concurrently; the title+date match makes
it mostly harmless, but duplicate uploads are still possible.

## Notes for agents (LLM runbook)

- Always start with `--dry-run` and report the expected new episodes before
  writing anything.
- Never invent episode numbers: `sequence` continues from the series maximum.
- Never change `accessPolicy` or folders as part of a sync.
- If `confirm` fails with 500, the script retries with a fresh upload URL. Two
  exhausted retries usually mean the upstream file is larger than the proxy
  timeout; report instead of retrying forever.
- Publish can answer 5xx *after* the episode is committed (the response is mapped
  outside the transaction, or a gateway times out). The sync verifies the stored status
  and continues; a real publish failure removes the freshly created draft so the next
  run retries it.
- After a real run, verify counts per series and spot-check one new episode
  (status, date, duration, audio). Report the summary, not raw JSON.
- The German supercut shows (SFS, DTTD, The Pod) are folder-based. They are not
  in `feeds.json`; import them with `import_podcast_manifest`.
- Rebuild `dist` after changing the MCP server itself; this script runs from
  source and needs no build.
