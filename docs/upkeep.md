# Upkeep

Live figures never touch git. News, metrics and other machine data land as one commit per batch run. Anything a person has to judge is a pull request.

The batch, the link checks and the agent workflows have no schedule yet. The steps to switch them on are at the top of [batch.yml](../.github/workflows/batch.yml) and [links.yml](../.github/workflows/links.yml).

## The Batch

`pnpm batch` runs every step and leaves one commit, or nothing. A step that fails is reported and the others still land. It refuses to commit outside the paths in [paths.ts](../scripts/batch/paths.ts), and that list is the only limit on what its GitHub App pushes ([Apps](repo-config.md#apps)).

## Live Figures

`live-refresh` runs every hour and writes to Netlify Blobs. Chain figures come from three public RPC providers drawn at random, and at least two have to agree, so the site never depends on one operator. When a source fails, the last good value stays up with its time and a stale flag. Each page also carries the build's snapshot for readers without JavaScript.

## Feeds and Community Calls

Items from sources marked trusted publish straight away, and the rest wait with `status: pending`. A file in `content/feeds/hidden/` hides an item. Release items never carry the release notes.

Community calls come from [ethereumclassic/community-calls](https://github.com/ethereumclassic/community-calls), so corrections go there. A speaker with no matching person page is reported, and no page is made.

## External Links

Every external link has a record in `content/data/archive/`. Content keeps the address its author wrote, and the build swaps in the Wayback capture when the record says `dead` or `rotted`. A link that comes back to life switches back on its own.

- A link is `dead` after failing on three separate days. A bot wall makes it `blocked`, and it keeps its original link.
- `rotted` means the address answers with something else. Only a person or an agent sets it, since an honest redesign looks the same to a script.
- Captures are chosen by the date the link was cited. The newest capture of a dead domain is often a parking page.
- A `pinned` capture was chosen by a review, and the automatic jobs leave it alone.

## Model Jobs

The build never calls a model. Each job is a prepare script, a brief and a check, and any agent or person can work it from a checkout, see [agents/](../agents/README.md).

## Traffic

Figures come from Netlify Analytics, which needs no script or cookie. The `export` function reads them behind a shared secret, so the Netlify token never leaves Netlify. Netlify does not document those endpoints, so they can break without notice.
