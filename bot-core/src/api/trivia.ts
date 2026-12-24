import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type {
  ContactsStore,
  KnownChatsStore,
  DuelWinStore,
  KarmaStore,
  SeenActivityStore,
  TriviaScoreStore,
  ConfigStore,
} from "../state/repos.js";
import type { TriviaBanStore } from "../state/trivia-bans.js";
import type { RuntimeState } from "../state/runtime.js";
import { triviaCategories } from "../handlers/commands/trivia.js";
import { ContactResolver } from "../transport/contacts.js";
import type {
  LeaderboardsResponse,
  TriviaSettingsResponse,
} from "../../../shared/api.js";

export interface TriviaApiDeps {
  configStore: ConfigStore;
  knownChats: KnownChatsStore;
  contacts: ContactsStore;
  triviaScores: TriviaScoreStore;
  triviaBans: TriviaBanStore;
  duelScores?: DuelWinStore;
  karma?: KarmaStore;
  seenActivity?: SeenActivityStore;
  runtime: RuntimeState;
}

export function registerTriviaRoutes(app: FastifyInstance, deps: TriviaApiDeps): void {
  deps.runtime.triviaBanUntil = (chatId, categoryId) => deps.triviaBans.until(chatId, categoryId);
  const triviaBanTarget = z.object({
    chatId: z.string().trim().min(1),
    categoryId: z.number().int(),
  });

  app.get("/api/trivia/settings", async (_req, reply) => {
    reply.header("Cache-Control", "no-store");
    return {
      categories: triviaCategories().map(({ id, name }) => ({ id, name })),
      bans: deps.triviaBans.list(),
      sampledAt: Date.now(),
    } satisfies TriviaSettingsResponse;
  });

  app.post("/api/trivia/bans", async (req, reply) => {
    const parsed = triviaBanTarget.extend({
      days: z.number().int().min(1).max(365),
    }).strict().safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: "Choose a chat, category and whole number of days (1-365)." });
    }
    const { chatId, categoryId, days } = parsed.data;
    const category = triviaCategories().find((entry) => entry.id === categoryId);
    if (!category || !deps.knownChats.list().some((chat) => chat.id === chatId)) {
      return reply.code(400).send({ ok: false, error: "Unknown chat or trivia category." });
    }
    const ban = deps.triviaBans.set(chatId, categoryId, category.name, days);
    if (deps.runtime.triviaGames.get(chatId)?.categoryId === categoryId ||
        deps.runtime.triviaSessions.get(chatId)?.category?.id === categoryId ||
        deps.runtime.triviaDuels.get(chatId)?.category?.id === categoryId) {
      deps.runtime.cancelTrivia(chatId);
    }
    return { ok: true, ban, announcementQueued: true };
  });

  app.delete("/api/trivia/bans", async (req, reply) => {
    const parsed = triviaBanTarget.strict().safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: "Choose a chat and category." });
    deps.triviaBans.remove(parsed.data.chatId, parsed.data.categoryId);
    return { ok: true };
  });

  app.post("/api/trivia/reset", async () => {
    deps.triviaScores.clearAll();
    return { ok: true };
  });

  app.post<{ Body?: { period?: string } }>("/api/trivia/close-month", async (req, reply) => {
    const now = new Date();
    const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const period = req.body?.period ?? `${previous.getFullYear()}-${String(previous.getMonth() + 1).padStart(2, "0")}`;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
      return reply.code(400).send({ ok: false, error: "period must be YYYY-MM" });
    }
    deps.triviaScores.closeMonth(period, now.getTime());
    return { ok: true, period };
  });

  app.get("/api/leaderboards", async (_req, reply) => {
    reply.header("Cache-Control", "no-store");
    const sampledAt = Date.now();
    const directory = new ContactResolver();
    directory.hydrate(() => deps.contacts.all());
    const known = deps.knownChats.list();
    const chatIds = new Set<string>();
    const chatNames = new Map<string, string>();
    for (const chat of known) {
      const canonical = directory.canonical(chat.id);
      chatIds.add(canonical);
      if (chat.name.trim()) chatNames.set(canonical, chat.name);
    }
    for (const approved of deps.configStore.load().approvedSenders) {
      if (approved.includes("@")) chatIds.add(directory.canonical(approved));
    }
    const chats = [...chatIds]
      .sort((a, b) => (chatNames.get(a) ?? a).localeCompare(chatNames.get(b) ?? b) || a.localeCompare(b))
      .map((chatId) => ({
        chatId,
        chatName: chatNames.get(chatId) ?? null,
        trivia: {
          monthly: deps.triviaScores.top(chatId, 20, sampledAt).map(({ senderId, name, correct }) => ({ senderId, name, score: correct })),
          allTime: deps.triviaScores.allTime(chatId, 20).map(({ senderId, name, total }) => ({ senderId, name, score: total })),
          trophies: deps.triviaScores.trophies(chatId, 20),
          history: deps.triviaScores.history(chatId, 12),
        },
        duel: {
          monthly: (deps.duelScores?.top(chatId, 20, sampledAt) ?? []).map(({ senderId, name, wins }) => ({ senderId, name, score: wins })),
          allTime: (deps.duelScores?.allTime(chatId, 20) ?? []).map(({ senderId, name, total }) => ({ senderId, name, score: total })),
          trophies: deps.duelScores?.trophies(chatId, 20) ?? [],
          history: deps.duelScores?.history(chatId, 12) ?? [],
        },
        karma: (deps.karma?.top(chatId, 20) ?? []).map(({ senderId, name, points }) => ({ senderId, name, score: points })),
        participants: (deps.seenActivity?.people(chatId) ?? [])
          .map((participant) => ({
            senderId: participant.sender_id,
            name: participant.name,
            lastSeenAt: participant.last_ts,
          }))
          .sort((a, b) => b.lastSeenAt - a.lastSeenAt || a.name.localeCompare(b.name)),
      }));
    return { chats, sampledAt } satisfies LeaderboardsResponse;
  });
}
