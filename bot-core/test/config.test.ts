import { describe, it, expect } from "vitest";
import { openDatabase } from "../src/state/db.js";
import { ConfigStore } from "../src/state/repos.js";
import { ConfigSchema, DEFAULT_CONFIG, type BotConfig } from "../src/config/schema.js";
import { REDACTED, redactSecrets, restoreSecrets } from "../src/config/secrets.js";

describe("ConfigStore.load", () => {
  it("validates voice-note size and duration limits", () => {
    expect(ConfigSchema.safeParse({ audioMaxBytes: 1024, audioMaxSeconds: 1 }).success).toBe(true);
    expect(ConfigSchema.safeParse({ audioMaxBytes: 1023, audioMaxSeconds: 3601 }).success).toBe(false);
  });

  it("validates local service base URLs without exposing internal details", () => {
    for (const field of ["auralisBaseUrl", "ollamaBaseUrl", "paintBaseUrl"]) {
      for (const value of [
        "ftp://example.com",
        "not-a-url",
        "https://user:password@example.com",
        "http://localhost:11434#fragment",
      ]) {
        expect(ConfigSchema.safeParse({ [field]: value }).success, `${field}=${value}`).toBe(false);
      }
      for (const value of [
        "http://host.docker.internal:11434",
        "http://127.0.0.1:11434",
        "https://service.example.com",
      ]) {
        expect(ConfigSchema.safeParse({ [field]: value }).success, `${field}=${value}`).toBe(true);
      }
    }
  });

  it("defaults, validates and persists configurable command limits", () => {
    const db = openDatabase(":memory:");
    try {
      const store = new ConfigStore(db);
      expect(store.load()).toMatchObject({ askMaxCalls: 10, siestaMaxCalls: 1 });
      store.save({ ...store.load(), askMaxCalls: 25, siestaMaxCalls: 3 });
      expect(new ConfigStore(db).load()).toMatchObject({ askMaxCalls: 25, siestaMaxCalls: 3 });
      for (const field of ["askMaxCalls", "siestaMaxCalls"]) {
        for (const value of [0, -1, 1.5, "10", Number.MAX_SAFE_INTEGER + 1]) {
          expect(ConfigSchema.safeParse({ [field]: value }).success).toBe(false);
        }
      }
    } finally { db.close(); }
  });

  it.each(["{broken", JSON.stringify({ askEnabled: "invalid" })])("rejects invalid saved configuration without replacing it", (value) => {
    const db = openDatabase(":memory:");
    try {
      db.prepare("INSERT INTO kv (key, value) VALUES ('config', ?)").run(value);
      expect(() => new ConfigStore(db).load()).toThrow("Stored bot configuration is invalid");
      expect(db.prepare("SELECT value FROM kv WHERE key = 'config'").get()).toEqual({ value });
    } finally {
      db.close();
    }
  });

  it("seeds DEFAULT_CONFIG on a fresh database", () => {
    const db = openDatabase(":memory:");
    const store = new ConfigStore(db);
    const cfg = store.load();
    expect(cfg.commands["bot.status"]).toBe("status");
    expect(cfg.approvedSenders).toEqual([]);
  });

  it("backfills new default commands without touching other settings", () => {
    const db = openDatabase(":memory:");
    // Simulate an old install predating most commands.
    db.prepare("INSERT INTO kv (key, value) VALUES (?, ?)").run(
      "config",
      JSON.stringify({ approvedSenders: ["MyGroup"], commands: { "bot.jokes": "jokes" } }),
    );
    db.prepare("INSERT INTO kv (key, value) VALUES (?, ?)").run("config_version", "1");

    const cfg = new ConfigStore(db).load();

    // Existing settings preserved.
    expect(cfg.approvedSenders).toEqual(["MyGroup"]);
    expect(cfg.commands["bot.jokes"]).toBe("jokes");
    // Missing default commands backfilled.
    expect(cfg.commands["bot.paint"]).toBe("paint");
    expect(cfg.commands["bot.film"]).toBe("film");
    expect(cfg.commands["bot.fieldwork"]).toBe("fieldwork");
    expect(cfg.commands["bot.services"]).toBe("services");
    expect(cfg.commands["bot.status"]).toBe("status");
  });

  it("does not re-run the backfill once at the current version", () => {
    const db = openDatabase(":memory:");
    const store = new ConfigStore(db);
    store.load(); // seeds + sets current version

    // Remove a default command; a fresh load must NOT re-add it (version is current).
    const saved = store.load();
    delete saved.commands["bot.paint"];
    store.save(saved);

    const reloaded = store.load();
    expect(reloaded.commands["bot.paint"]).toBeUndefined();
  });
});

describe("secret redaction", () => {
  const base: BotConfig = {
    ...DEFAULT_CONFIG,
    redditClientSecret: "shhh",
    redditRefreshToken: "refresh",
  };

  it("masks set secret fields for outbound responses", () => {
    const out = redactSecrets(base);
    expect(out.redditClientSecret).toBe(REDACTED);
    expect(out.redditRefreshToken).toBe(REDACTED);
  });

  it("leaves empty secrets empty", () => {
    const out = redactSecrets(DEFAULT_CONFIG);
    expect(out.redditClientSecret).toBe("");
  });

  it("restores redacted secrets from the stored config on save", () => {
    const incoming = redactSecrets(base); // what a client would round-trip
    const restored = restoreSecrets(incoming, base);
    expect(restored.redditClientSecret).toBe("shhh");
    expect(restored.redditRefreshToken).toBe("refresh");
  });

  it("keeps an explicitly changed secret", () => {
    const incoming: BotConfig = { ...base, redditClientSecret: "new-value" };
    const restored = restoreSecrets(incoming, base);
    expect(restored.redditClientSecret).toBe("new-value");
  });
});
