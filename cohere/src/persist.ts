import type { Dialogue, DialogueDB } from "dialogue-db";

/**
 * Bridge between DialogueDB messages and the message array Cohere's V2 chat
 * API takes.
 *
 * Cohere's assistant messages use content blocks ([{ type: "text", text }])
 * while user and system messages use plain strings. We store the assistant
 * reply as a plain string in DialogueDB and reconstruct the content-block
 * format when sending back to Cohere.
 */

export function toCohereMessages(dialogue: Dialogue) {
  return dialogue.messages.map((m) => {
    const text = String(m.content);
    if (m.role === "system") {
      return { role: "system" as const, content: text };
    }
    if (m.role === "assistant") {
      return {
        role: "assistant" as const,
        content: [{ type: "text" as const, text }],
      };
    }
    return { role: "user" as const, content: text };
  });
}

export async function loadDialogue(
  db: DialogueDB,
  id: string,
  namespace: string,
): Promise<Dialogue> {
  const dialogue = await db.getOrCreateDialogue({ id, namespace });
  await dialogue.loadMessages({ order: "asc" });
  return dialogue;
}
