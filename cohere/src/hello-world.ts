/**
 * Hello World - DialogueDB + Cohere (Command A)
 *
 * 1. Create a conversation in DialogueDB
 * 2. Chat with Cohere Command, saving every message
 * 3. Simulate a cold restart - load the conversation fresh
 * 4. Continue chatting - Command has full context from before the restart
 */

import { CohereClientV2 } from "cohere-ai";
import { DialogueDB } from "dialogue-db";
import "dotenv/config";
import { requireEnv } from "./env.js";
import { loadDialogue, toCohereMessages } from "./persist.js";

const MODEL = "command-a-03-2025";
const NAMESPACE = "hello-world";

const cohere = new CohereClientV2({ token: requireEnv("COHERE_API_KEY") });
const db = new DialogueDB({ apiKey: requireEnv("DIALOGUE_DB_API_KEY") });

async function runTurn(
  client: DialogueDB,
  dialogueId: string,
  input: string,
): Promise<string> {
  const dialogue = await loadDialogue(client, dialogueId, NAMESPACE);
  await dialogue.saveMessage({ role: "user", content: input });

  const response = await cohere.chat({
    model: MODEL,
    messages: toCohereMessages(dialogue),
  });

  let reply = "";
  for (const block of response.message?.content ?? []) {
    if (block.type === "text") {
      reply += block.text;
    }
  }
  await dialogue.saveMessage({
    role: "assistant",
    content: reply,
    metadata: {
      inputTokens: response.usage?.tokens?.inputTokens ?? 0,
      outputTokens: response.usage?.tokens?.outputTokens ?? 0,
    },
  });
  return reply;
}

async function main(): Promise<void> {
  console.log("=== DialogueDB + Cohere: Hello World ===\n");

  const dialogueId = `cohere-hello-${Date.now()}`;

  const created = await loadDialogue(db, dialogueId, NAMESPACE);
  await created.saveMessage({
    role: "system",
    content: "Answer in one short sentence.",
  });
  console.log(`Created dialogue: ${created.id}\n`);

  const first = await runTurn(
    db,
    dialogueId,
    "I'm deploying to us-east-1 tonight. Acknowledge briefly.",
  );
  console.log(
    `User: I'm deploying to us-east-1 tonight.\nCommand: ${first.trim()}\n`,
  );

  console.log("--- simulating a cold restart ---\n");
  const cold = new DialogueDB({ apiKey: requireEnv("DIALOGUE_DB_API_KEY") });
  const resumed = await loadDialogue(cold, dialogueId, NAMESPACE);
  console.log(`Loaded ${resumed.messages.length} messages from DialogueDB\n`);

  const second = await runTurn(cold, dialogueId, "Which region did I say?");
  console.log(`User: Which region did I say?\nCommand: ${second.trim()}\n`);

  const remembered = second.toLowerCase().includes("us-east-1");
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
