# DialogueDB + Groq

Persistent chat for Groq's fast-inference models, backed by DialogueDB. Groq's
API is stateless: every call takes the full message history. DialogueDB is where
that history lives between calls, so a conversation survives a cold restart, a
deploy, or a new process, with no database to run.

The demo runs a chat turn, reloads the conversation cold from DialogueDB, and
continues it, so you can watch the history round-trip.

Requires `dialogue-db` >= 2.0.1.

## Setup

```bash
npm install
cp .env.example .env
# add your DialogueDB and Groq keys to .env
```

Get your keys:

- **GROQ_API_KEY** — [console.groq.com](https://console.groq.com)
- **DIALOGUE_DB_API_KEY** — [dialoguedb.com](https://dialoguedb.com)

## Run

```bash
npm start
```

You will see turn 1, a cold reload from DialogueDB, then turn 2 continued from
the reloaded history, with the earlier context still present.

## The idea

A DialogueDB message is `{ role, content }`. Groq's chat API takes the same
shape, so the whole integration is: save each turn as a row, reload the rows in
order, hand them straight back to the API. See
[`src/persist.ts`](./src/persist.ts).

```ts
export function toChatMessages(dialogue: Dialogue) {
  return dialogue.messages.map((m) =>
    m.role === "user"
      ? { role: "user", content: String(m.content) }
      : { role: "assistant", content: String(m.content) },
  );
}

export async function loadDialogue(db, id, namespace) {
  const dialogue = await db.getDialogue(id, { namespace });
  if (!dialogue) return null;
  await dialogue.loadMessages({ order: "asc" });
  return dialogue;
}
```

Every read and write is scoped to a `namespace`, so one user can never load
another user's history.

## Why Groq + DialogueDB?

Groq is designed for ultra-low-latency inference — but the API is stateless.
DialogueDB adds persistent conversation memory without requiring you to run a
database. This combination is a good fit for real-time applications (voice
assistants, live chat, interactive agents) where you need both speed and
continuity.

## Notes

- The default model is `llama-3.3-70b-versatile`. Set `GROQ_MODEL` in `.env` to
  use a different model; see [Groq's model list](https://console.groq.com/docs/models)
  for available options.
- Same concept as [`../xai/`](../xai/) and [`../openai-sdk/`](../openai-sdk/)
  (turn, cold reload, continue), but using Groq's first-party SDK for fast
  inference on open-source models.
