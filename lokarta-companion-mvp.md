# Lokarta | Companion intelligence MVP

[Repository](https://github.com/jpeckenpaugh/locahost-app) · [Live game](https://locahost.app/)

**Goal** — Play a 30-minute session as Sara, a level 1 Sorcerer, with Dru, a level 1 Druid. Dru should have a recognizable voice, answer questions about the actual world and remember their expedition. Sara can ignore every conversation and keep playing.

## Player experience

In **Add Player → Dru**, offer optional AI, model, personality, starting mood, language and talkativeness. Use JSON presets. Start with friendly, stoic, sarcastic, timid, scholarly and random. Include a “respond only when addressed” mode.

When Dru joins, keep Follow and Intuition enabled. Show an optional greeting in party chat with three suggested replies and a client-provided custom text option. Never capture movement keys or block play. If Sara walks away, dismiss suggestions and optionally play one prewritten departure line. Silence requires no inference.

## Implementation order

1. **Wire the conversation.** Start with Docker and a mock provider. Run modular JavaScript in the browser host, outside the WASM guest. Reuse party events and chat. Route direct mentions, selected replies and custom text through one handler. Keep combat, movement and healing entirely under existing game rules.
2. **Ground the answers.** On each turn, read Dru’s visible state, party status, location, nearby entities, inventory, quest progress and recent events. Build a small searchable JSON index from game data covering creatures, locations, merchants, items, spells, quests and mechanics. Start with exact names, aliases and keyword matching. Use public lore and discovered knowledge. Exclude privileged spawn coordinates. When evidence is missing, Dru should say so.
3. **Add continuity.** Key IndexedDB records by world, player and companion IDs. Save preferences, shared discoveries, the last eight exchanges and up to ten short relationship notes. Keep engine facts separate from model suggestions. Provide a reset control.
4. **Connect live inference.** Use one provider interface for mock and OpenCode.ai with selectable DeepSeek or Kimi model IDs. Verify browser access first. Use a local proxy if required. Never bundle, persist or log keys. Explain what leaves the device before enabling AI. Test the same module in the WASM build.

## One turn

Event → read-only observation → relevant knowledge and memory → one asynchronous model request → validate JSON → render plain text. Never execute generated commands.

```json
{
  "speech": "Sara! Ready for our first expedition?",
  "responses": ["Glad you're here.", "Can you heal me?", "Let's hunt rats."],
  "on_departure": "Right then, we're off!",
  "memory_updates": []
}
```

Allow one pending request per companion. Prioritize direct input. Drop stale replies after dismissal, logout or a change of party. On timeout or invalid output, clear pending UI and continue gameplay. Optional discovery and milestone chatter shares a two-minute cooldown. Suppress it during combat. Never poll the model on game ticks.

## Live acceptance test

- Start fresh, add Dru and ignore the greeting. Walk south immediately. Confirm uninterrupted following and no extra inference for departure.
- Ask `@Dru Where can we find rats?` Verify directions against the map. Enter the sewers, fight and ask about Skelerats. Check the answer against current mechanics.
- Exercise suggested and custom replies. Change language and personality. Confirm combat behavior stays unchanged.
- Log out, re-invite Dru and verify recall of the expedition. Reset memory and confirm isolation.
- Compare DeepSeek and Kimi on the same prompts. Disconnect inference mid-fight and verify normal play.

**Deliver** a removable module, JSON presets, knowledge extractor, lightweight tests and short setup notes. Report latency, token use, estimated cost where available, retrieved record IDs and any unsupported answers.

**Defer** autonomous actions, world editing, NPCs, enemy intelligence, agent conversations, MCP hosting, vector databases and expertise compilation.
