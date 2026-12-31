import assert from "node:assert/strict";
import module from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "cloudflare:workers") {
      const stub = "export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }";
      return { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

const { EphemeralRoomRelay } = await import(pathToFileURL(path.join(HERE, "src/index.js")).href);

const SLOT = "a".repeat(64);
const HOST_TOKEN = "host-token-0135792468";

function makeRelay() {
  let meta = { subId: "sub1", room: SLOT, role: "host", clientId: "c1", token: HOST_TOKEN, lastP1: null };
  const sent = [];
  const ws = {
    deserializeAttachment: () => ({ ...meta }),
    serializeAttachment: (m) => { meta = m; },
    send: (s) => sent.push(JSON.parse(s)),
    close: () => {},
  };
  const ctx = { getWebSockets: () => [ws] };
  const relay = new EphemeralRoomRelay(ctx, {});
  return { relay, ws, sent };
}

async function send(relay, ws, payload) {
  await relay.webSocketMessage(ws, JSON.stringify(payload));
}

test("WS lock fails closed for missing, empty, and wrong token", async () => {
  const { relay, ws, sent } = makeRelay();
  await send(relay, ws, { type: "lock" });
  await send(relay, ws, { type: "lock", token: "" });
  await send(relay, ws, { type: "lock", token: "wrong-token" });
  const errors = sent.filter((m) => m.type === "error");
  assert.equal(errors.length, 3);
  assert.ok(errors.every((m) => m.error === "unauthorized"));
  assert.equal(relay.rooms.get(SLOT).locked, false);
});

test("WS lock succeeds with the room host token", async () => {
  const { relay, ws, sent } = makeRelay();
  await send(relay, ws, { type: "lock", token: HOST_TOKEN });
  assert.equal(relay.rooms.get(SLOT).locked, true);
  assert.ok(sent.some((m) => m.type === "room-locked"));
});

test("WS nuke fails closed for missing, empty, and wrong token", async () => {
  const { relay, ws, sent } = makeRelay();
  await send(relay, ws, { type: "nuke" });
  await send(relay, ws, { type: "nuke", token: "" });
  await send(relay, ws, { type: "nuke", token: "wrong-token" });
  const errors = sent.filter((m) => m.type === "error");
  assert.equal(errors.length, 3);
  assert.ok(errors.every((m) => m.error === "unauthorized"));
  assert.ok(relay.rooms.has(SLOT));
});

test("WS nuke succeeds with the room host token", async () => {
  const { relay, ws, sent } = makeRelay();
  await send(relay, ws, { type: "nuke", token: HOST_TOKEN });
  assert.equal(relay.rooms.has(SLOT), false);
  assert.ok(sent.some((m) => m.type === "room-nuked"));
});
