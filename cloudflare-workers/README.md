# DialogueDB + Cloudflare Workers — Edge Chat API

A chat API that runs on Cloudflare's global edge network. [Hono](https://hono.dev) handles routing, [DialogueDB](https://dialoguedb.com) persists conversations, and [OpenAI](https://platform.openai.com) provides the AI responses.

**Why this matters:** Cloudflare Workers are stateless — every request could land on a different server in a different region. DialogueDB gives you persistent, queryable conversation storage with zero infrastructure setup, so your Worker handles HTTP and DialogueDB handles state. No KV, D1, or Durable Objects required.

> **Also see:** [`../hono/`](../hono/) for a Node.js server version, [`../openai-sdk/`](../openai-sdk/) for direct OpenAI integration.

## Setup

```bash
npm install
cp .env.example .dev.vars
# Fill in your API keys in .dev.vars
```

`.dev.vars` is Cloudflare's local secrets file — it works like `.env` but is specific to `wrangler dev`.

## Local Development

```bash
npm run dev
```

This starts a local Worker on `http://localhost:8787`.

## Deploy to Cloudflare

```bash
# Set secrets (one-time)
wrangler secret put DIALOGUEDB_API_KEY
wrangler secret put DIALOGUEDB_ENDPOINT
wrangler secret put OPENAI_API_KEY

# Deploy
npm run deploy
```

## Usage

```bash
# Create a chat
curl -X POST http://localhost:8787/chats \
  -H "Content-Type: application/json" \
  -d '{"label": "my-chat", "systemPrompt": "You are a helpful assistant."}'

# Send a message (returns AI response)
curl -X POST http://localhost:8787/chats/<chat-id>/messages \
  -H "Content-Type: application/json" \
  -d '{"message": "Hello! What can you help me with?"}'

# Get chat history
curl http://localhost:8787/chats/<chat-id>/messages

# Delete a chat
curl -X DELETE http://localhost:8787/chats/<chat-id>
```

## How DialogueDB Fits In

| Concern | Without DialogueDB | With DialogueDB |
|---|---|---|
| Chat storage | KV, D1, or Durable Objects | `db.createDialogue()` — done |
| Message persistence | Custom schema + bindings | Survives deploys, cold starts, region hops |
| History loading | Manual queries + pagination | `dialogue.loadMessages({ order: "asc" })` |
| System prompt storage | KV lookup or hardcoded | Stored in dialogue state, per-chat |
| Multi-region | Eventually consistent KV | Built-in — every region reads the same data |

## API Endpoints

| Method | Path | Description |
|---|---|---|
| `POST` | `/chats` | Create a new chat. Body: `{ label?, systemPrompt? }` |
| `GET` | `/chats/:id/messages` | Get full message history |
| `POST` | `/chats/:id/messages` | Send a message, get AI response. Body: `{ message }` |
| `DELETE` | `/chats/:id` | Delete a chat and all messages |
