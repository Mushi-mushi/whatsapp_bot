import type Database from "better-sqlite3";
import { ConfigSchema, DEFAULT_CONFIG, type BotConfig } from "../config/schema.js";
import { identitiesFor } from "./scoped.js";
import { phoneDigits } from "./identity.js";

const CONFIG_KEY = "config";
const CONFIG_VERSION_KEY = "config_version";
const CONFIG_VERSION = 21;

export class ConfigStore {
  constructor(private readonly db: Database.Database) {}

  load(): BotConfig {
    const row = this.db.prepare("SELECT value FROM kv WHERE key = ?").get(CONFIG_KEY) as
      | { value: string }
      | undefined;
    if (!row) {
      this.save(DEFAULT_CONFIG);
      this.setVersion(CONFIG_VERSION);
      return DEFAULT_CONFIG;
    }
    let config: BotConfig;
    try {
      config = ConfigSchema.parse(JSON.parse(row.value));
    } catch (cause) {
      throw new Error("Stored bot configuration is invalid. Restore a valid configuration from backup; the original value has been preserved.", { cause });
    }
    return this.backfillCommands(config);
  }

  save(config: BotConfig): BotConfig {
    const parsed = ConfigSchema.parse(config);
    return this.db.transaction(() => {
      const previous = this.db.prepare("SELECT value FROM kv WHERE key = ?").get(CONFIG_KEY) as { value: string } | undefined;
      const old = previous ? ConfigSchema.parse(JSON.parse(previous.value)) : DEFAULT_CONFIG;
      const identities = identitiesFor(this.db);
      const chatIdentity = (chat: string) => identities.canonical(
        chat.includes("@") ? chat : `${phoneDigits(chat)}@s.whatsapp.net`,
      );
      const enabledBefore = new Set(old.achievementChats.map(chatIdentity));
      const enabledAfter = new Set(parsed.achievementChats.map(chatIdentity));
      this.db.prepare(
        "INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      ).run(CONFIG_KEY, JSON.stringify(parsed));
      const now = Date.now();
      const enqueue = this.db.prepare("INSERT INTO outbox(chat_id,body,available_at,created_at) VALUES (?,?,?,?)");
      for (const chat of enabledAfter) if (!enabledBefore.has(chat)) {
        enqueue.run(chat, [
          "Achievements are now enabled in this chat!",
          "Earn badges for messages, bot commands, trivia answers, duel wins, returning after a quiet spell, and messages in a row.",
          "Progress is separate for each person in this chat. Existing progress resumes if achievements were enabled before.",
          "Use bot.achievements to see your badges and progress for free.",
        ].join("\n"), now, now);
      }
      return parsed;
    })();
  }

  private getVersion(): number {
    const row = this.db.prepare("SELECT value FROM kv WHERE key = ?").get(CONFIG_VERSION_KEY) as
      | { value: string }
      | undefined;
    return row ? Number(row.value) || 0 : 0;
  }

  private setVersion(version: number): void {
    this.db
      .prepare("INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .run(CONFIG_VERSION_KEY, String(version));
  }

  private backfillCommands(config: BotConfig): BotConfig {
    if (this.getVersion() >= CONFIG_VERSION) return config;
    const commands = { ...config.commands };
    let changed = false;
    for (const [trigger, name] of Object.entries(DEFAULT_CONFIG.commands)) {
      if (!(trigger in commands)) {
        commands[trigger] = name;
        changed = true;
      }
    }
    const next = changed ? { ...config, commands } : config;
    if (changed) this.save(next);
    this.setVersion(CONFIG_VERSION);
    return next;
  }
}
