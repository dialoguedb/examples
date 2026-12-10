import type { ChatCompletionRequestMessage } from "@mistralai/mistralai/models/components";
import type { Dialogue, DialogueDB } from "dialogue-db";

/**
 * Bridge between DialogueDB and the Mistral chat completions API.
 *
 * DialogueDB messages are { role, content }. Mistral takes the same shape with
 * discriminated role literals, so the mapping is direct: save each turn as a
 * row, reload in order, and hand them straight to the API.
 */

export function toChatMessages(
  dialogue: Dialogue,
): ChatCompletionRequestMessage[] {
  return dialogue.messages.map((m): ChatCompletionRequestMessage => {
    const content = String(m.content);
    switch (m.role) {
      case "user":
        return { role: "user", content };
      case "system":
        return { role: "system", content };
      default:
        return { role: "assistant", content };
    }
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
