import type { Handler } from "../../router/router.js";
import type { UserMemoryStore } from "../../state/repos.js";
import type { ProfileService } from "../profiles/service.js";
import { normalizeName } from "../../router/normalize.js";
import { chatKey, senderKey } from "./user-context.js";

// bot.profile [name] — rebuild and show the deep personality dossier the bot has
// learned about a person. With no name, profiles the sender. Resolves a typed
// name only when it identifies one person in this chat.
export function makeProfile(userMemory: UserMemoryStore, profiler: ProfileService): Handler {
  return async (ctx) => {
    const cfg = ctx.config;
    const rawTarget = ctx.args.trim();
    const forgetMatch = /^forget(?:\s+(.+))?$/i.exec(rawTarget);
    if (forgetMatch) {
      const requestedName = forgetMatch[1]?.trim();
      if (!requestedName || /^me$/i.test(requestedName)) {
        const key = senderKey(ctx.msg);
        profiler.forget(key);
        await ctx.reply("🧹 I forgot your learned profile and stored messages in this chat.");
        return;
      }
      if (!ctx.msg.fromMe) {
        await ctx.reply("Only the bot owner can forget another person's profile. Use `bot.profile forget` to forget yourself.");
        return;
      }
      const nameNorm = normalizeName(requestedName);
      const matches = userMemory.usersForNameInChat(nameNorm, chatKey(ctx.msg));
      if (matches.length !== 1) {
        await ctx.reply(matches.length > 1
          ? `More than one person is called "${requestedName}" in this chat.`
          : `I haven't heard from anyone called "${requestedName}" in this chat yet.`);
        return;
      }
      profiler.forget(matches[0].sender_key);
      await ctx.reply(`🧹 I forgot ${matches[0].name}'s learned profile and stored messages in this chat.`);
      return;
    }

    if (!cfg.userMemoryEnabled) {
      await ctx.reply("User memory is currently disabled, so I'm not learning about anyone.");
      return;
    }
    if (!cfg.askEnabled) {
      await ctx.reply("The AI features are currently disabled.");
      return;
    }

    const target = ctx.args.trim();
    const askingSelf = target.length === 0;

    // Self → use the sender's own stable identity. Named → resolve the typed name
    // back to an identity, but only among people active in THIS chat so you can't
    // pull up the profile of someone who isn't here.
    let key: string;
    let displayName: string;
    if (askingSelf) {
      key = senderKey(ctx.msg);
      displayName = ctx.msg.senderName?.trim() || "you";
    } else {
      const nameNorm = normalizeName(target);
      const matches = userMemory.usersForNameInChat(nameNorm, chatKey(ctx.msg));
      if (matches.length !== 1) {
        await ctx.reply(matches.length > 1
          ? `More than one person is called "${target}" in this chat. Ask them to use bot.profile without a name.`
          : `I haven't heard from anyone called "${target}" in this chat yet.`);
        return;
      }
      const match = matches[0];
      key = match.sender_key;
      displayName = match.name;
    }

    // Fast path: return the stored dossier instantly and refresh in the background
    // for next time. Only block on the (slow) LLM build when none exists yet.
    const existing = profiler.deepFor(key);
    if (existing) {
      await ctx.reply(`🪪 ${displayName}\n${existing.deep}`);
      profiler.maybeRefresh(key, displayName);
      return;
    }

    const built = await profiler.refresh(key, displayName, cfg);
    if (!built) {
      await ctx.reply(
        askingSelf
          ? "I haven't heard enough from you yet. Chat a bit and try again!"
          : `I don't know enough about "${displayName}" yet.`,
      );
      return;
    }

    await ctx.reply(`🪪 ${displayName}\n${built.deep}`);
  };
}
