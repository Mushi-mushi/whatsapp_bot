import type { Handler, Middleware } from "../../router/router.js";
import { extractCommandToken, normalizeName } from "../../router/normalize.js";
import type { RuntimeState } from "../../state/runtime.js";
import {
  FIELDWORK_IDLE_MS,
  activeFieldworkRound,
  advanceFieldwork,
  castFieldworkVote,
  clearFieldworkGame,
  createFieldworkGame,
  fieldworkScoreboard,
  recordFieldworkLocation,
  recordFieldworkSubmission,
  type FieldworkGame,
  type FieldworkPlayer,
} from "../../games/fieldwork.js";

const HELP = [
  "bot.fieldwork start — start the group's three-round Pocket Expedition",
  "bot.fieldwork status — see the current challenge and standings",
  "bot.fieldwork vote <player> — vote for a photo/voice entry (not your own)",
  "bot.fieldwork next — close the round and move on",
  "bot.fieldwork stop — end the game",
  "Images and voice notes are used as submissions, not analyzed or saved.",
  "Location round uses two one-time locations only; coordinates are discarded after comparison or 10 minutes.",
].join("\n");

export function makeFieldwork(runtime: RuntimeState): Handler {
  return async (ctx) => {
    if (!ctx.msg.isGroup) return ctx.reply("Pocket Expedition is a group game.");
    const chatId = ctx.msg.chatId;
    const now = Date.now();
    let game = runtime.fieldworkGames.get(chatId);
    if (game && now - game.lastActivityAt >= FIELDWORK_IDLE_MS) {
      clearFieldworkGame(game);
      runtime.fieldworkGames.delete(chatId);
      game = undefined;
    }
    const [rawSubcommand = "help", ...argumentParts] = ctx.args.trim().split(/\s+/);
    const subcommand = rawSubcommand || "help";
    const argument = argumentParts.join(" ").trim();
    const sub = subcommand.toLowerCase();
    if (sub === "help") return ctx.reply(HELP);
    if (sub === "start") {
      if (game) return ctx.reply("Pocket Expedition is already active. Use bot.fieldwork status or stop it first.");
      game = createFieldworkGame(now);
      runtime.fieldworkGames.set(chatId, game);
      return ctx.reply(formatRound(game));
    }
    if (sub === "stop") {
      if (!game) return ctx.reply("There isn't an active Pocket Expedition in this group.");
      clearFieldworkGame(game);
      runtime.fieldworkGames.delete(chatId);
      return ctx.reply(`Pocket Expedition ended.\n\nFinal standings:\n${fieldworkScoreboard(game)}`);
    }
    if (!game) return ctx.reply("No active Pocket Expedition. Start one with bot.fieldwork start.");
    game.lastActivityAt = now;

    if (sub === "status") return ctx.reply(formatRound(game));
    if (sub === "vote") {
      if (!argument) return ctx.reply("Use bot.fieldwork vote <player name>.");
      const targets = findSubmittedPlayers(game, argument);
      if (targets.length === 0) return ctx.reply("I couldn't match that name to a submission in this round.");
      if (targets.length > 1) return ctx.reply("That name matches multiple submissions. Please use a more distinctive WhatsApp display name.");
      const target = targets[0];
      const result = castFieldworkVote(game, playerId(ctx), target.id, now);
      if (result === "wrong-round") return ctx.reply("This round uses locations, not votes.");
      if (result === "self-vote") return ctx.reply("You can't vote for your own submission.");
      if (result === "not-votable") return ctx.reply("That player has no submission in this round.");
      return ctx.reply(`Vote recorded for ${target.name}. You can change your vote before the round ends.`);
    }
    if (sub === "next") {
      const advanced = advanceFieldwork(game, now);
      if (!advanced.ok) {
        return ctx.reply(advanced.reason === "need-two-locations"
          ? "Two different players must share a one-time location before this round can end."
          : "At least one photo or voice submission is needed before this round can end.");
      }
      if (advanced.finished) {
        clearFieldworkGame(game);
        runtime.fieldworkGames.delete(chatId);
        return ctx.reply(`Expedition complete! ${advanced.message}\n\nFinal standings:\n${fieldworkScoreboard(game)}`);
      }
      return ctx.reply(`${advanced.message}\n\n${formatRound(game)}`);
    }
    return ctx.reply("Unknown command. Use bot.fieldwork help.");
  };
}

export async function handleFieldworkMedia(runtime: RuntimeState, ctx: Parameters<Handler>[0]): Promise<boolean> {
  const game = currentGame(runtime, ctx.msg.chatId);
  if (!game || !ctx.msg.isGroup) return false;
  const round = activeFieldworkRound(game);
  if (!round) return false;

  if (round.kind === "location" && ctx.msg.kind === "location" && ctx.msg.location) {
    const player = playerFor(ctx);
    const accepted = recordFieldworkLocation(game, {
      ...player,
      latitude: ctx.msg.location.latitude,
      longitude: ctx.msg.location.longitude,
    });
    await ctx.reply(accepted
      ? `${player.name}'s one-time check-in is counted. ${game.locationCheckins}/2 players have checked in; coordinates aren't shown or written to disk.` +
        (game.locationResult ? ` ${game.locationResult}` : "")
      : "You've already submitted a location this round.");
    return true;
  }

  if ((round.kind === "image" && ctx.msg.kind === "image") ||
      (round.kind === "audio" && ctx.msg.kind === "audio")) {
    const player = playerFor(ctx);
    const accepted = recordFieldworkSubmission(game, round.kind, player);
    await ctx.reply(accepted
      ? `${player.name}'s ${round.kind === "image" ? "photo" : "voice note"} is in. The group can discuss it and vote with bot.fieldwork vote <player name>.`
      : "You've already submitted in this round.");
    return true;
  }

  await ctx.reply(`This round is waiting for ${round.kind === "image" ? "a photo" : round.kind === "audio" ? "a voice note" : "a one-time location"}.`);
  return true;
}

export function fieldworkMediaPolicy(runtime: RuntimeState): Middleware {
  return async (ctx, next) => {
    if (currentGame(runtime, ctx.msg.chatId) && ctx.msg.isGroup) {
      await next();
      return;
    }
    const kind = ctx.msg.kind;
    if ((kind === "image" || kind === "video" || kind === "sticker") &&
        !ctx.config.acknowledgeMedia) {
      if (!extractCommandToken(ctx.text)) return;
    }
    await next();
  };
}

function currentGame(runtime: RuntimeState, chatId: string) {
  const game = runtime.fieldworkGames.get(chatId);
  if (game && Date.now() - game.lastActivityAt >= FIELDWORK_IDLE_MS) {
    clearFieldworkGame(game);
    runtime.fieldworkGames.delete(chatId);
    return undefined;
  }
  return game;
}

function formatRound(game: FieldworkGame): string {
  const round = activeFieldworkRound(game);
  if (!round) return `Expedition complete!\n\nFinal standings:\n${fieldworkScoreboard(game)}`;
  if (round.kind === "location") {
    return `Pocket Expedition — Round ${game.round + 1}/3: ${round.title}\n${round.prompt}\n` +
      `${game.locationCheckins}/2 check-ins received. Use bot.fieldwork next after two players check in.`;
  }
  return `Pocket Expedition — Round ${game.round + 1}/3: ${round.title}\n${round.prompt}\n` +
    `${game.submissions.size} submission(s). Vote with bot.fieldwork vote <player name>, then use bot.fieldwork next.\n\nStandings:\n${fieldworkScoreboard(game)}`;
}

function playerFor(ctx: Parameters<Handler>[0]): FieldworkPlayer {
  return {
    id: playerId(ctx),
    name: ctx.msg.senderName.trim().slice(0, 80) || "Player",
  };
}

function playerId(ctx: Parameters<Handler>[0]): string {
  return ctx.msg.senderIdentity ?? ctx.msg.senderId;
}

function findSubmittedPlayers(
  game: FieldworkGame,
  name: string,
): FieldworkPlayer[] {
  const normalized = normalizeName(name);
  return [...game.submissions.values()].filter((player) => normalizeName(player.name) === normalized);
}
