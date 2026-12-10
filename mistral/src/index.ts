import "dotenv/config";
import { Mistral } from "@mistralai/mistralai";
import { DialogueDB } from "dialogue-db";
import type { Dialogue } from "dialogue-db";
import { toChatMessages, loadDialogue } from "./persist.js";

/**
 * DialogueDB + Mistral: persistent chat, end to end.
 *
 * Mistral's chat API is stateless — every call takes the full message history.
 * This runs a chat turn, reloads the conversation cold from DialogueDB (as a
 * fresh process would), and continues it, proving the history survives a restart.
 */

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing ${name}. Copy .env.example to .env and add your key.`,
    );
  }
  return value;
}

const db = new DialogueDB({ apiKey: requireEnv("DIALOGUE_DB_API_KEY") });
const mistral = new Mistral({ apiKey: requireEnv("MISTRAL_API_KEY") });

const NAMESPACE = "user_demo";
const MODEL = "mistral-small-latest";

async function runTurn(dialogue: Dialogue, userText: string): Promise<string> {
  await dialogue.saveMessage({ role: "user", content: userText });

  const response = await mistral.chat.complete({
    model: MODEL,
    maxTokens: 256,
    messages: toChatMessages(dialogue),
  });

  const reply = response.choices?.[0]?.message?.content;
  const text = typeof reply === "string" ? reply : "";

  await dialogue.saveMessage({ role: "assistant", content: text });
  return text;
}

async function main(): Promise<void> {
  const dialogueId = `mistral-demo-${Date.now()}`;
  console.log(`Dialogue: ${dialogueId} (namespace: ${NAMESPACE})\n`);

  const dialogue = await loadDialogue(db, dialogueId, NAMESPACE);

  console.log("Turn 1:");
  const reply1 = await runTurn(
    dialogue,
    "I'm deploying a service to eu-west-1 tonight. Acknowledge briefly.",
  );
  console.log("  user: I'm deploying a service to eu-west-1 tonight.");
  console.log(`  mistral: ${reply1.trim()}\n`);

  // Cold reload — nothing from above is reused.
  console.log("--- simulating cold restart ---\n");
  const cold = new DialogueDB({ apiKey: requireEnv("DIALOGUE_DB_API_KEY") });
  const reloaded = await loadDialogue(cold, dialogueId, NAMESPACE);
  console.log(
    `Loaded ${reloaded.messages.length} messages from DialogueDB\n`,
  );

  console.log("Turn 2 (continued from reloaded history):");
  const reply2 = await runTurn(reloaded, "Which region did I mention?");
  console.log("  user: Which region did I mention?");
  console.log(`  mistral: ${reply2.trim()}\n`);

  const remembered = reply2.toLowerCase().includes("eu-west-1");
  console.log(
    remembered ? "Context survived the restart." : "Context was lost.",
  );

  await cold.deleteDialogue(dialogueId, { namespace: NAMESPACE });
  console.log("Cleaned up the demo dialogue.");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
