/**
 * Streaming - DialogueDB + Cohere (Command A)
 *
 * Shows how to stream a response from Cohere's chatStream endpoint,
 * print tokens as they arrive, and persist the accumulated reply to
 * DialogueDB once complete. After a cold restart, the full streamed
 * response is available for context.
 */

import { CohereClientV2 } from "cohere-ai";
import { DialogueDB } from "dialogue-db";
import "dotenv/config";
import { requireEnv } from "./env.js";
import { loadDialogue, toCohereMessages } from "./persist.js";

const MODEL = "command-a-03-2025";
const NAMESPACE = "streaming";

const cohere = new CohereClientV2({ token: requireEnv("COHERE_API_KEY") });
const db = new DialogueDB({ apiKey: requireEnv("DIALOGUE_DB_API_KEY") });

async function streamTurn(
  client: DialogueDB,
  dialogueId: string,
  input: string,
): Promise<string> {
  const dialogue = await loadDialogue(client, dialogueId, NAMESPACE);
  await dialogue.saveMessage({ role: "user", content: input });

  const stream = await cohere.chatStream({
    model: MODEL,
    messages: toCohereMessages(dialogue),
  });

  const chunks: string[] = [];
  process.stdout.write("  Command: ");
  for await (const event of stream) {
    if (event.type === "content-delta") {
      const text = event.delta?.message?.content?.text;
      if (text) {
        process.stdout.write(text);
        chunks.push(text);
      }
    }
  }
  process.stdout.write("\n");

  const reply = chunks.join("");
  await dialogue.saveMessage({ role: "assistant", content: reply });
  return reply;
}

async function main(): Promise<void> {
  console.log("=== DialogueDB + Cohere: Streaming ===\n");

  const dialogueId = `cohere-stream-${Date.now()}`;
  const created = await loadDialogue(db, dialogueId, NAMESPACE);
  await created.saveMessage({
    role: "system",
    content: "Keep answers to 2-3 sentences.",
  });
  console.log(`Created dialogue: ${created.id}\n`);

  console.log("  User: Explain what a merkle tree is.\n");
  await streamTurn(db, dialogueId, "Explain what a merkle tree is.");
  console.log();

  console.log("--- simulating a cold restart ---\n");
  const cold = new DialogueDB({ apiKey: requireEnv("DIALOGUE_DB_API_KEY") });
  const resumed = await loadDialogue(cold, dialogueId, NAMESPACE);
  console.log(`Loaded ${resumed.messages.length} messages from DialogueDB\n`);

  console.log("  User: Give me a practical example of one.\n");
  const reply = await streamTurn(
    cold,
    dialogueId,
    "Give me a practical example of one.",
  );
  console.log();

  const contextPreserved = reply.toLowerCase().includes("merkle") ||
    reply.toLowerCase().includes("tree") ||
    reply.toLowerCase().includes("hash");
  console.log(
    contextPreserved
      ? "Context survived the restart."
      : "Context was lost.",
  );

  await cold.deleteDialogue(dialogueId, { namespace: NAMESPACE });
  console.log("Cleaned up the demo dialogue.");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
