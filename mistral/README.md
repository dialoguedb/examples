# DialogueDB + Mistral

Persistent chat for Mistral models, backed by DialogueDB. Mistral's chat API is
stateless: every call takes the full message history. DialogueDB is where that
history lives between calls, so a conversation survives a cold restart, a
deploy, or a new process, with no database to run.

The demo runs a chat turn, reloads the conversation cold from DialogueDB, and
continues it, so you can watch the history round-trip.

Requires `dialogue-db` >= 2.0.1.

## Setup

```bash
npm install
cp .env.example .env
# add your DialogueDB and Mistral keys to .env
```

Get your keys:

- **MISTRAL_API_KEY** — [console.mistral.ai](https://console.mistral.ai)
- **DIALOGUE_DB_API_KEY** — [dialoguedb.com](https://dialoguedb.com)

## Run

```bash
npm start
```

You will see turn 1, a cold reload from DialogueDB, then turn 2 continued from
the reloaded history, with the earlier turns still present.

## The idea

A DialogueDB message is `{ role, content }`. Mistral's chat API takes the same
shape, so the whole integration is: save each turn as a row, reload the rows in
order, hand them straight to the API. See [`src/persist.ts`](./src/persist.ts).

```ts
export function toChatMessages(dialogue: Dialogue) {
  return dialogue.messages.map((m) => {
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
```

Every read and write is scoped to a `namespace`, so one user can never load
another user's history.

## Notes

- The default model is `mistral-small-latest`. Change it in `src/index.ts` if
  you prefer a different model (e.g. `mistral-large-latest`, `open-mistral-nemo`).
- Same concept as [`../openai-sdk/`](../openai-sdk/) and [`../xai/`](../xai/)
  (turn, cold reload, continue), but against the Mistral API.
