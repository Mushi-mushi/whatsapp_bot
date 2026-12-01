import { describe, expect, it, vi } from "vitest";
import { Context } from "../src/router/context.js";
import { DEFAULT_CONFIG } from "../src/config/schema.js";
import {
  FIELDWORK_LOCATION_TIMEOUT_MS,
  advanceFieldwork,
  castFieldworkVote,
  createFieldworkGame,
  recordFieldworkLocation,
  recordFieldworkSubmission,
} from "../src/games/fieldwork.js";
import { fieldworkMediaPolicy, handleFieldworkMedia, makeFieldwork } from "../src/handlers/commands/fieldwork.js";
import { RuntimeState } from "../src/state/runtime.js";
import type { IncomingMessage, Transport } from "../src/transport/types.js";
import type { WAMessage } from "@whiskeysockets/baileys";

const NOW = 1_800_000_000_000;

describe("Pocket Expedition game flow", () => {
  it("runs photo, voice, and two-player location rounds with scoring", () => {
    const game = createFieldworkGame(NOW);
    const alice = { id: "alice", name: "Alice" };
    const bob = { id: "bob", name: "Bob" };

    expect(recordFieldworkSubmission(game, "image", alice, NOW + 1)).toBe(true);
    expect(recordFieldworkSubmission(game, "image", alice, NOW + 2)).toBe(false);
    expect(recordFieldworkSubmission(game, "audio", bob, NOW + 2)).toBe(false);
    expect(castFieldworkVote(game, "bob", "alice", NOW + 3)).toBe("ok");
    expect(castFieldworkVote(game, "alice", "alice", NOW + 4)).toBe("self-vote");
    expect(advanceFieldwork(game, NOW + 5)).toMatchObject({ ok: true, finished: false });
    expect(game.scores.get("alice")?.points).toBe(1);

    expect(recordFieldworkSubmission(game, "audio", bob, NOW + 6)).toBe(true);
    expect(castFieldworkVote(game, "alice", "bob", NOW + 7)).toBe("ok");
    expect(advanceFieldwork(game, NOW + 8)).toMatchObject({ ok: true, finished: false });
    expect(game.scores.get("bob")?.points).toBe(1);

    expect(recordFieldworkLocation(game, {
      ...alice, latitude: 48.8566, longitude: 2.3522,
    }, NOW + 9)).toBe(true);
    expect(game.locations.size).toBe(1);
    expect(recordFieldworkLocation(game, {
      ...bob, latitude: 48.857, longitude: 2.3522,
    }, NOW + 10)).toBe(true);
    expect(game.locations.size).toBe(0);
    expect(game.locationResult).toContain("within 500 m");
    expect(game.scores.get("alice")?.points).toBe(3);
    expect(game.scores.get("bob")?.points).toBe(3);
    expect(advanceFieldwork(game, NOW + 11)).toMatchObject({ ok: true, finished: true });
    expect(advanceFieldwork(game, NOW + 12)).toMatchObject({ ok: true, finished: true });
  });

  it("rejects invalid locations and skips the proximity bonus for distant check-ins", () => {
    const game = createFieldworkGame(NOW);
    game.round = 2;
    expect(recordFieldworkLocation(game, { id: "alice", name: "Alice", latitude: 91, longitude: 0 }, NOW + 1)).toBe(false);
    expect(recordFieldworkLocation(game, { id: "alice", name: "Alice", latitude: 0, longitude: 0 }, NOW + 2)).toBe(true);
    expect(recordFieldworkLocation(game, { id: "bob", name: "Bob", latitude: 1, longitude: 1 }, NOW + 3)).toBe(true);
    expect(game.locations.size).toBe(0);
    expect(game.locationResult).toContain("more than 500 m");
    expect(advanceFieldwork(game, NOW + 4)).toMatchObject({ ok: true, finished: true });
    expect(game.scores.size).toBe(0);
  });

  it("discards a lone check-in after ten minutes", () => {
    vi.useFakeTimers();
    try {
      const game = createFieldworkGame(NOW);
      game.round = 2;
      expect(recordFieldworkLocation(game, {
        id: "alice", name: "Alice", latitude: 48.8566, longitude: 2.3522,
      }, NOW + 1)).toBe(true);
      expect(game.locations.size).toBe(1);
      vi.advanceTimersByTime(FIELDWORK_LOCATION_TIMEOUT_MS);
      expect(game.locations.size).toBe(0);
      expect(game.locationCheckins).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Pocket Expedition command and media handling", () => {
  function makeContext(args: string, overrides: Partial<IncomingMessage> = {}) {
    const sendText = vi.fn<Transport["sendText"]>().mockResolvedValue(undefined);
    const msg: IncomingMessage = {
      chatId: "group@g.us",
      chatName: "Group",
      senderId: "alice",
      senderName: "Alice",
      senderPhone: "",
      messageId: "message",
      fromMe: false,
      isGroup: true,
      text: null,
      kind: "text",
      timestamp: NOW,
      raw: { key: {} } as WAMessage,
      ...overrides,
    };
    const ctx = new Context(msg, {
      transport: { sendText } as Transport,
      getConfig: () => DEFAULT_CONFIG,
    });
    ctx.args = args;
    return { ctx, sendText };
  }

  it("starts only in groups and handles an image as evidence even when media is normally ignored", async () => {
    const runtime = new RuntimeState();
    const handler = makeFieldwork(runtime);
    const { ctx } = makeContext("start");
    await handler(ctx);
    expect(runtime.fieldworkGames.has(ctx.msg.chatId)).toBe(true);

    const photo = makeContext("", { kind: "image", text: null });
    expect(await handleFieldworkMedia(runtime, photo.ctx)).toBe(true);
    expect(runtime.fieldworkGames.get(ctx.msg.chatId)?.submissions.has("alice")).toBe(true);

    const next = vi.fn(async () => {});
    await fieldworkMediaPolicy(runtime)(photo.ctx, next);
    expect(next).toHaveBeenCalledOnce();
  });

  it("requires a group and reports location milestones without retaining coordinates", async () => {
    const runtime = new RuntimeState();
    const handler = makeFieldwork(runtime);
    const dm = makeContext("start", { isGroup: false });
    await handler(dm.ctx);
    expect(runtime.fieldworkGames.size).toBe(0);

    const start = makeContext("start");
    await handler(start.ctx);
    const game = runtime.fieldworkGames.get(start.ctx.msg.chatId)!;
    game.round = 2;
    const first = makeContext("", {
      kind: "location",
      location: { latitude: 48.8566, longitude: 2.3522 },
    });
    expect(await handleFieldworkMedia(runtime, first.ctx)).toBe(true);
    expect(game.locations.size).toBe(1);

    const second = makeContext("", {
      senderId: "bob",
      senderIdentity: "bob",
      senderName: "Bob",
      kind: "location",
      location: { latitude: 48.857, longitude: 2.3522 },
    });
    await handleFieldworkMedia(runtime, second.ctx);
    expect(game.locations.size).toBe(0);
    expect(game.locationResult).toContain("within 500 m");
  });
});
