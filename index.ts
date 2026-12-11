import {
  SlackApp,
  type SlackAPIClient,
  type SlackEdgeAppEnv,
} from "slack-cloudflare-workers";
import {
  BANNED_USER_IDS,
  CHANNEL_ID,
  GROUP_ID,
  LOG_CHANNEL_ID,
  WATCHED_CHANNEL_IDS,
  WATCHED_USERGROUP_IDS,
} from "./constants";

const bannedUserIds = new Set<string>(BANNED_USER_IDS);
const watchedChannelIds = new Set<string>(WATCHED_CHANNEL_IDS);
const watchedUsergroupIds = new Set<string>(WATCHED_USERGROUP_IDS);

async function logChannelMembershipChange(
  client: SlackAPIClient,
  {
    action,
    channel,
    user,
  }: {
    action: "joined" | "left";
    channel: string;
    user: string;
  },
) {
  if (!watchedChannelIds.has(channel)) return;

  await client.chat.postMessage({
    channel: LOG_CHANNEL_ID,
    text: `<@${user}> ${action} <#${channel}>`,
    blocks: [
      {
        type: "rich_text",
        elements: [
          {
            type: "rich_text_section",
            elements: [
              { type: "user", user_id: user },
              { type: "text", text: ` ${action} ` },
              { type: "channel", channel_id: channel },
            ],
          },
        ],
      },
    ],
  });
}

function userListText(users: string[]) {
  return users.map((user) => `<@${user}>`).join(", ");
}

async function setPingGroupMembers(
  client: SlackAPIClient,
  update: (members: string[]) => string[],
) {
  const existing = await client.usergroups.users.list({ usergroup: GROUP_ID });
  await client.usergroups.users.update({
    usergroup: GROUP_ID,
    users: update(existing.users ?? []).join(","),
  });
}

function buildApp(env: SlackEdgeAppEnv) {
  return new SlackApp({ env })
    .event("member_joined_channel", async ({ context, payload: event }) => {
      const client = context.client;

      await logChannelMembershipChange(client, {
        action: "joined",
        channel: event.channel,
        user: event.user,
      });

      if (bannedUserIds.has(event.user)) {
        await client.conversations.kick({
          channel: event.channel,
          user: event.user,
        });
        return;
      }

      if (event.channel != CHANNEL_ID) return;

      await setPingGroupMembers(client, (members) => [...members, event.user]);

      await client.chat.postEphemeral({
        channel: event.channel,
        user: event.user,
        text: `hello! welcome to #ingo-commits-academic-fraud! :ultrafastcatppuccinparrot:
    this is where i yap about random stuff, and only rarely commit academic fraud.
    please read the rules!
    btw i added you to @ingo-pingo so you can pinged pung when i post interesting stuff.`,
        blocks: [
          {
            type: "rich_text",
            elements: [
              {
                type: "rich_text_section",
                elements: [
                  { type: "text", text: "hello! welcome to " },
                  { type: "channel", channel_id: "C0A0QNJNDGQ" },
                  { type: "text", text: "! " },
                  { type: "emoji", name: "ultrafastcatppuccinparrot" },
                  {
                    type: "text",
                    text: "\nthis is where i yap about random stuff, and only rarely commit academic fraud.\nplease read ",
                  },
                  {
                    type: "link",
                    url: "https://hackclub.enterprise.slack.com/docs/T0266FRGM/F0A7L9BQ45R",
                    text: "the rules",
                  },
                  { type: "text", text: "!\nbtw i added you to " },
                  { type: "usergroup", usergroup_id: "S0A4705UBB3" },
                  { type: "text", text: " so you can " },
                  { type: "text", text: "pinged", style: { strike: true } },
                  {
                    type: "text",
                    text: " pung when i post interesting stuff.",
                  },
                ],
              },
            ],
          },
          {
            type: "actions",
            elements: [
              {
                type: "button",
                text: { type: "plain_text", text: "opt out of pings" },
                value: "remove_from_ping_group",
                action_id: "remove_from_ping_group",
              },
            ],
          },
        ],
      });

      await client.chat.postEphemeral({
        channel: event.channel,
        user: event.user,
        text: "want me to announce you to the rest of the channel?",
        blocks: [
          {
            type: "rich_text",
            elements: [
              {
                type: "rich_text_section",
                elements: [
                  {
                    type: "text",
                    text: "want me to announce you to the rest of the channel?",
                  },
                ],
              },
            ],
          },
          {
            type: "actions",
            elements: [
              {
                type: "button",
                text: { type: "plain_text", text: "yeah" },
                style: "primary",
                value: event.user,
                action_id: "announce_join",
              },
              {
                type: "button",
                text: { type: "plain_text", text: "nah" },
                value: event.user,
                action_id: "skip_announce",
              },
            ],
          },
        ],
      });
    })

    .event("member_left_channel", async ({ context, payload: event }) => {
      await logChannelMembershipChange(context.client, {
        action: "left",
        channel: event.channel,
        user: event.user,
      });
    })

    .event("subteam_members_changed", async ({ context, payload: event }) => {
      if (!watchedUsergroupIds.has(event.subteam_id)) return;

      const addedUsers = event.added_users ?? [];
      const removedUsers = event.removed_users ?? [];
      const changes = [
        addedUsers.length ? `Added: ${userListText(addedUsers)}` : undefined,
        removedUsers.length
          ? `Removed: ${userListText(removedUsers)}`
          : undefined,
      ].filter(Boolean);

      if (!changes.length) return;

      await context.client.chat.postMessage({
        channel: LOG_CHANNEL_ID,
        text: `Usergroup <!subteam^${event.subteam_id}> changed. ${changes.join(" ")}`,
      });
    })

    .message("-67:", async ({ context, payload: message }) => {
      if (!("user" in message) || !message.user) return;
      if (!message.channel) return;

      try {
        await context.client.conversations.kick({
          channel: message.channel,
          user: message.user,
        });
        await context.client.reactions.add({
          channel: message.channel,
          timestamp: message.ts,
          name: "ban",
        });
      } catch (error) {
        console.error("Failed to kick user for -67: trigger", error);
      }
    })

    .event("reaction_added", async ({ context, payload: event }) => {
      if (!event.reaction.endsWith("-67")) return;
      if (event.item.type !== "message") return;
      if (!event.item.channel) return;

      try {
        await context.client.conversations.kick({
          channel: event.item.channel,
          user: event.user,
        });
      } catch (error) {
        console.error("Failed to kick user for -67 reaction trigger", error);
      }
    })

    .action(
      "announce_join",
      async () => {},
      async ({ context, payload: body }) => {
        const userId = body.user.id;
        const channelId = context.channelId ?? CHANNEL_ID;

        await context.client.chat.postMessage({
          channel: channelId,
          text: `everyone welcome <@${userId}> to #ingo-commits-academic-fraud! :ultrafastcatppuccinparrot:`,
          blocks: [
            {
              type: "rich_text",
              elements: [
                {
                  type: "rich_text_section",
                  elements: [
                    { type: "text", text: "everyone welcome " },
                    { type: "user", user_id: userId },
                    { type: "text", text: " to " },
                    { type: "channel", channel_id: "C0A0QNJNDGQ" },
                    { type: "text", text: "! " },
                    { type: "emoji", name: "ultrafastcatppuccinparrot" },
                  ],
                },
              ],
            },
            {
              type: "actions",
              elements: [
                {
                  type: "button",
                  text: {
                    type: "plain_text",
                    text: ":ultrafastcatppuccinparrot:",
                    emoji: true,
                  },
                  value: "ultrafastcatppuccinparrot",
                  action_id: "ultrafastcatppuccinparrot",
                },
              ],
            },
          ],
        });

        await context.respond?.({ delete_original: true });
      },
    )

    .action(
      "skip_announce",
      async () => {},
      async ({ context }) => {
        await context.respond?.({ delete_original: true });
      },
    )

    .action(
      "remove_from_ping_group",
      async () => {},
      async ({ context, payload: body }) => {
        await setPingGroupMembers(context.client, (members) =>
          members.filter((id) => id !== body.user.id),
        );

        await context.respond?.({
          text: "Ok, you've been removed from the ping group.",
        });
      },
    )

    .action(
      "ultrafastcatppuccinparrot",
      async () => {},
      async ({ context, payload: body }) => {
        const userId = body.user.id;

        await context.respond?.({
          replace_original: false,
          delete_original: false,
          response_type: "in_channel",
          thread_ts: "message" in body ? body.message?.ts : undefined,
          text:
            ":ultrafastcatppuccinparrot:".repeat(20) + `\nSent by <@${userId}>`,
          blocks: [
            {
              type: "rich_text",
              elements: [
                {
                  type: "rich_text_section",
                  elements: Array(20).fill({
                    type: "emoji",
                    name: "ultrafastcatppuccinparrot",
                  }),
                },
                {
                  type: "rich_text_section",
                  elements: [
                    { type: "text", text: "Sent by " },
                    { type: "user", user_id: userId },
                  ],
                },
              ],
            },
          ],
        });
      },
    );
}

export default {
  async fetch(
    request: Request,
    env: SlackEdgeAppEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    if (request.method === "GET") return new Response("ok");
    return await buildApp(env).run(request, ctx);
  },
};
