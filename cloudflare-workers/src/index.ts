/**
 * DialogueDB + Cloudflare Workers — Edge Chat API
 *
 * A chat API that runs on Cloudflare's global edge network.
 * Hono handles routing, DialogueDB persists conversations, and OpenAI
 * provides the AI responses. Every invocation is stateless — DialogueDB
 * is the only state layer, so conversations survive across regions,
 * deploys, and cold starts with no extra infrastructure.
 *
 * Endpoints:
 *   POST   /chats                 — Create a new chat
 *   GET    /chats/:id/messages    — Get chat history
 *   POST   /chats/:id/messages    — Send a message and get AI response
 *   DELETE /chats/:id             — Delete a chat
 */

import { Hono } from "hono";
import { DialogueDB } from "dialogue-db";
import type { Dialogue } from "dialogue-db";
import OpenAI from "openai";

// Worker environment bindings — set via `wrangler secret` or .dev.vars
type Bindings = {
  DIALOGUEDB_API_KEY: string;
  DIALOGUEDB_ENDPOINT: string;
  OPENAI_API_KEY: string;
};

type Variables = {
  db: DialogueDB;
};

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

// ---------------------------------------------------------------------------
// Middleware — initialize DialogueDB from Worker env bindings
// ---------------------------------------------------------------------------

// In Cloudflare Workers, secrets come from env bindings — not process.env.
// This middleware creates a DialogueDB client from the Worker's environment
// on each request so conversations persist without KV, D1, or any other
// Cloudflare storage primitive.
app.use("*", async (c, next) => {
  c.set(
    "db",
    new DialogueDB({
      apiKey: c.env.DIALOGUEDB_API_KEY,
      endpoint: c.env.DIALOGUEDB_ENDPOINT,
    })
  );
  await next();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build the OpenAI messages array from a DialogueDB dialogue. */
function toChatMessages(
  dialogue: Dialogue,
  systemPrompt?: string
): OpenAI.ChatCompletionMessageParam[] {
  const messages: OpenAI.ChatCompletionMessageParam[] = [];
  if (systemPrompt) {
    messages.push({ role: "system", content: systemPrompt });
  }
  for (const m of dialogue.messages) {
    messages.push({
      role: m.role as "user" | "assistant",
      content: m.content as string,
    });
  }
  return messages;
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

/** Create a new chat. Optionally store a system prompt in dialogue state. */
app.post("/chats", async (c) => {
  const body = await c.req.json<{ label?: string; systemPrompt?: string }>();

  // DialogueDB: create a dialogue to represent this chat.
  // The system prompt is stored in dialogue state — it persists across
  // Worker invocations without KV, D1, or any local storage.
  const dialogue = await c.var.db.createDialogue({
    label: body.label,
    state: body.systemPrompt ? { systemPrompt: body.systemPrompt } : undefined,
  });

  return c.json({ id: dialogue.id, label: body.label ?? null }, 201);
});

/** Get chat message history. */
app.get("/chats/:id/messages", async (c) => {
  const dialogue = await c.var.db.getDialogue(c.req.param("id"));
  if (!dialogue) return c.json({ error: "Chat not found" }, 404);

  // DialogueDB: load all persisted messages in chronological order.
  await dialogue.loadMessages({ order: "asc" });

  return c.json(
    dialogue.messages.map((m) => ({ role: m.role, content: m.content }))
  );
});

/** Send a user message and get an AI response. Both are persisted. */
app.post("/chats/:id/messages", async (c) => {
  const dialogue = await c.var.db.getDialogue(c.req.param("id"));
  if (!dialogue) return c.json({ error: "Chat not found" }, 404);

  const { message } = await c.req.json<{ message: string }>();
  if (!message) return c.json({ error: "message is required" }, 400);

  // DialogueDB: load existing conversation so the LLM has full context.
  await dialogue.loadMessages({ order: "asc" });

  // DialogueDB: persist the user message before calling the LLM.
  await dialogue.saveMessage({ role: "user", content: message });

  // Send the full conversation to OpenAI.
  const systemPrompt = (dialogue.state as { systemPrompt?: string })
    ?.systemPrompt;
  const openai = new OpenAI({ apiKey: c.env.OPENAI_API_KEY });
  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    max_tokens: 1024,
    messages: toChatMessages(dialogue, systemPrompt),
  });
  const reply = completion.choices[0]?.message?.content ?? "";

  // DialogueDB: persist the assistant response. The full exchange is now
  // stored and available to any Worker invocation — globally.
  await dialogue.saveMessage({ role: "assistant", content: reply });

  return c.json({ role: "assistant", content: reply });
});

/** Delete a chat and all its messages. */
app.delete("/chats/:id", async (c) => {
  await c.var.db.deleteDialogue(c.req.param("id"));
  return c.json({ deleted: true });
});

export default app;
