# ingos-random-bot

Slack bot for #ingo-commits-academic-fraud, running on Cloudflare Workers.

It welcomes people who join the channel (adds them to the ping group, offers to announce them),
logs joins/leaves and usergroup changes to the log channel, and kicks anyone who says `-67:` or
reacts with a `*-67` emoji. IDs live in `constants.ts`.

## Setup

```sh
bun install
bunx wrangler secret put SLACK_SIGNING_SECRET
bunx wrangler secret put SLACK_BOT_TOKEN
bun run deploy
```

In the Slack app config, Socket Mode is off and both **Event Subscriptions** and
**Interactivity** point at `https://ingos-random-bot.<your-subdomain>.workers.dev/`.
Bot events: `member_joined_channel`, `member_left_channel`, `subteam_members_changed`,
`message.channels`, `reaction_added`.

Local dev: put the two secrets in `.dev.vars`, then `bun run dev`.
