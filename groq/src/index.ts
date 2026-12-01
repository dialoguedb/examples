import "dotenv/config";
import Groq from "groq-sdk";
import { DialogueDB } from "dialogue-db";
import type { Dialogue } from "dialogue-db";

import { toChatMessages, loadDialogue } from "./persist.js";

/**
 * DialogueDB + Groq: persistent chat with fast inference.
 *
 * Groq's API is stateless — every call takes the full message history. This
 * runs a chat turn, reloads the conversation cold from DialogueDB (as a fresh
 * process would), and continues it — proving the history survives a restart.
 */

const dialogueDbApiKey = process.env.DIALOGUE_DB_API_KEY;
if (!dialogueDbApiKey) {
  throw new Error(
    "Missing DIALOGUE_DB_API_KEY. Copy .env.example to .env and add your key.",
  );
}
if (!process.env.GROQ_API_KEY) {
  throw new Error(
    "Missing GROQ_API_KEY. Copy .env.example to .env and add your key.",
  );
}

const db = new DialogueDB({ apiKey: dialogueDbApiKey });
const groq = new Groq();

const NAMESPACE = "user_demo";
const MODEL = process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile";

/** One chat turn: persist the user message, call Groq, persist the reply. */
async function runTurn(dialogue: Dialogue, userText: string): Promise<string> {
  await dialogue.saveMessage({ role: "user", content: userText });

  const response = await groq.chat.completions.create({
    model: MODEL,
    max_tokens: 256,
    messages: toChatMessages(dialogue),
  });
  const reply = response.choices[0].message.content ?? "";

  await dialogue.saveMessage({ role: "assistant", content: reply });
  return reply;
}

async function main(): Promise<void> {
  const dialogueId = `groq-demo-${Date.now()}`;
  console.log(`Dialogue: ${dialogueId} (namespace: ${NAMESPACE})\n`);

  const dialogue = await db.getOrCreateDialogue({
    id: dialogueId,
    namespace: NAMESPACE,
  });

  // Turn 1
  console.log("Turn 1:");
  const reply1 = await runTurn(
    dialogue,
    "My name is Zara and I'm prototyping a voice assistant. What's the biggest latency bottleneck in a typical voice pipeline?",
  );
  console.log(
    `  user: My name is Zara and I'm prototyping a voice assistant. What's the biggest latency bottleneck in a typical voice pipeline?`,
  );
  console.log(`  llm:  ${reply1.slice(0, 200)}...\n`);

  // Cold reload — nothing from above is reused
  const reloaded = await loadDialogue(db, dialogueId, NAMESPACE);
  if (!reloaded) throw new Error("Dialogue not found after reload");
  console.log(
    `Reloaded from DialogueDB: ${reloaded.messages.length} messages\n`,
  );

  // Turn 2 — continues from the reloaded history
  console.log("Turn 2 (continued from reloaded history):");
  const reply2 = await runTurn(
    reloaded,
    "Remind me: what's my name, and what am I building? Then suggest one way to cut that latency.",
  );
  console.log(
    `  user: Remind me: what's my name, and what am I building? Then suggest one way to cut that latency.`,
  );
  console.log(`  llm:  ${reply2.slice(0, 200)}...\n`);

  // Cleanup
  await db.deleteDialogue(dialogueId, { namespace: NAMESPACE });
  console.log(
    "Cleaned up. The conversation round-tripped through DialogueDB across a cold reload.",
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
