/**
 * Slack bot with per-channel conversation memory via DialogueDB.
 *
 * Each Slack channel (or DM) gets its own DialogueDB dialogue. When a user
 * @mentions the bot or sends a DM, it loads the conversation history, sends
 * it to GPT, and persists the new exchange — so the bot remembers context
 * across restarts, deploys, and new processes.
 */
import { App } from "@slack/bolt";
import OpenAI from "openai";
import { DialogueDB, setGlobalConfig } from "dialogue-db";
import "dotenv/config";

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

setGlobalConfig({
  apiKey: process.env.DIALOGUEDB_API_KEY!,
  endpoint: process.env.DIALOGUEDB_ENDPOINT!,
});

const openai = new OpenAI();
const db = new DialogueDB();

const MODEL = "gpt-4o-mini";
const MAX_HISTORY = 40;

const SYSTEM_PROMPT = `You are a helpful assistant in a Slack workspace. Keep responses concise \
and use Slack-flavored markdown (*bold*, \`code\`, \`\`\`code blocks\`\`\`). Be friendly and \
remember prior context — users expect you to recall what was discussed earlier.`;

// ---------------------------------------------------------------------------
// DialogueDB helpers
// ---------------------------------------------------------------------------

/**
 * Get or create a dialogue for a Slack channel.
 * Dialogues are tagged with the channel ID so each channel gets isolated memory.
 */
async function getOrCreateDialogue(channelId: string) {
  const list = await db.listDialogues();
  const existing = list.items.find((d) =>
    d.tags?.includes(`channel:${channelId}`)
  );

  if (existing) {
    const dialogue = await db.getDialogue(existing.id);
    if (dialogue) {
      await dialogue.loadMessages({ order: "asc" });
      return dialogue;
    }
  }

  return db.createDialogue({
    label: `slack-channel-${channelId}`,
    tags: [`channel:${channelId}`, "slack"],
  });
}

/** Convert DialogueDB messages to OpenAI format, keeping only the most recent. */
function toOpenAIMessages(
  messages: readonly { role: string; content: unknown }[]
): OpenAI.ChatCompletionMessageParam[] {
  const recent = messages.slice(-MAX_HISTORY);
  return recent.map((m) => ({
    role: m.role as "user" | "assistant",
    content: String(m.content),
  }));
}

/**
 * Process a user message: persist it, call GPT with full history, persist the
 * response, and return the reply text.
 */
async function respond(
  query: string,
  channelId: string,
  userId: string
): Promise<string> {
  const dialogue = await getOrCreateDialogue(channelId);

  // Persist the user's message with Slack metadata
  await dialogue.saveMessage({
    role: "user",
    content: query,
    metadata: { slackUser: userId },
    tags: [`user:${userId}`],
  });

  // Send the full conversation to GPT
  const response = await openai.chat.completions.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      ...toOpenAIMessages(dialogue.messages),
    ],
  });

  const text = response.choices[0].message.content ?? "";

  // Persist GPT's response with token usage metadata
  await dialogue.saveMessage({
    role: "assistant",
    content: text,
    metadata: {
      model: response.model,
      input_tokens: response.usage?.prompt_tokens ?? 0,
      output_tokens: response.usage?.completion_tokens ?? 0,
    },
  });

  return text;
}

// ---------------------------------------------------------------------------
// Slack app (Socket Mode — no public URL required)
// ---------------------------------------------------------------------------

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  socketMode: true,
  appToken: process.env.SLACK_APP_TOKEN,
});

// Channel mentions: reply in a thread
app.event("app_mention", async ({ event, say }) => {
  if (!event.user) return;

  try {
    const query = event.text.replace(/<@[A-Z0-9]+>/gi, "").trim();
    if (!query) {
      await say({
        text: "Hey! Ask me something and I'll remember our conversation.",
        thread_ts: event.ts,
      });
      return;
    }
    const reply = await respond(query, event.channel, event.user);
    await say({ text: reply, thread_ts: event.ts });
  } catch (error) {
    console.error("Error handling mention:", error);
    await say({
      text: "Sorry, something went wrong. Please try again.",
      thread_ts: event.ts,
    });
  }
});

// Direct messages
app.event("message", async ({ event, say }) => {
  // Only handle plain user messages in DMs
  if (event.subtype !== undefined) return;
  if (event.channel_type !== "im") return;
  if (!event.text || !event.user) return;

  try {
    const reply = await respond(event.text, event.channel, event.user);
    await say(reply);
  } catch (error) {
    console.error("Error handling DM:", error);
    await say("Sorry, something went wrong. Please try again.");
  }
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

(async () => {
  await app.start();
  console.log("Slack bot is running in socket mode!");
  console.log(
    "Mention me in a channel or DM me to chat — I'll remember everything."
  );
})();
