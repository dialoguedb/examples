import type { ChatCompletionMessageParam } from "groq-sdk/resources/chat/completions";
import type { Dialogue, DialogueDB } from "dialogue-db";

/** Convert a loaded dialogue to the message array Groq's chat API takes. */
export function toChatMessages(dialogue: Dialogue): ChatCompletionMessageParam[] {
  return dialogue.messages.map((m): ChatCompletionMessageParam => {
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

/** Load a conversation from DialogueDB with its messages in order. */
export async function loadDialogue(
  db: DialogueDB,
  id: string,
  namespace: string,
): Promise<Dialogue | null> {
  const dialogue = await db.getDialogue(id, { namespace });
  if (!dialogue) return null;
  await dialogue.loadMessages({ order: "asc" });
  return dialogue;
}
