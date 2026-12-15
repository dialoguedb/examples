# DialogueDB + Cohere

Cohere's `CohereClientV2` is stateless: `chat()` takes the full conversation
as a `messages` array on every call. Nothing is retained between processes.
These examples store every turn in DialogueDB and rebuild that array on demand,
so a conversation survives restarts, deploys, and serverless cold starts.

> **Also see:** [`../openai-sdk/`](../openai-sdk/) and
> [`../anthropic-sdk/`](../anthropic-sdk/) for the same pattern with
> other providers.

## Setup

```bash
npm install
cp .env.example .env
# Fill in your API keys in .env
```

## Hello World

Chats with Cohere Command, simulates a cold restart, and continues with full
context.

```bash
npm run hello-world
```

**What it demonstrates:**

- Storing every turn and rebuilding messages from DialogueDB
- Cohere's content block format (`[{ type: "text", text }]`) for assistant
  messages vs. plain strings for user/system messages
- Cold restart: a new client, same dialogue id, full context
- Token usage tracked in message metadata

## Streaming

Streams a response from Cohere's `chatStream` endpoint, prints tokens as they
arrive, and persists the accumulated reply to DialogueDB.

```bash
npm run streaming
```

**What it demonstrates:**

- Streaming tokens to stdout in real time via `chatStream`
- Accumulating streamed content for persistence
- Cold restart works identically with streamed responses

## Key File: `persist.ts`

[`src/persist.ts`](src/persist.ts) holds the whole bridge:

- `toCohereMessages(dialogue)` — stored messages back to the array Cohere takes
- `loadDialogue(db, id, namespace)` — get-or-create, then load oldest first

Cohere's assistant messages use content blocks (`[{ type: "text", text }]`)
while user and system messages use plain strings. The bridge stores the
assistant text as a string and reconstructs the content-block format when
sending back to Cohere.

## Project Structure

```
src/
  env.ts           # Environment variable helper
  persist.ts       # Message conversion and dialogue loading
  hello-world.ts   # Chat, cold restart, resume
  streaming.ts     # Streaming chat with persistence
```

## Why DialogueDB for Cohere?

Cohere's chat API is stateless — every request needs the full message history.
DialogueDB gives you:

- **Cross-process persistence** — conversations survive restarts, deploys, cold starts
- **Searchability** — find conversations by label, tags, date, content
- **API access** — any service can read and query stored conversations
- **Token tracking** — store usage metadata alongside each message
