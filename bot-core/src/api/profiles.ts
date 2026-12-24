import type { FastifyInstance } from "fastify";
import type { Logger } from "pino";
import type { ContactsStore, KnownChatsStore, UserMemoryStore, UserProfileStore } from "../state/repos.js";
import type { ProfileService } from "../handlers/profiles/service.js";
import { ProfileQueueError } from "../handlers/profiles/service.js";
import { ContactResolver } from "../transport/contacts.js";
import type {
  ProfileDetail,
  ProfileRefreshResponse,
  ProfilesResponse,
} from "../../../shared/api.js";

export interface ProfileApiDeps {
  knownChats: KnownChatsStore;
  contacts: ContactsStore;
  userMemory: UserMemoryStore;
  userProfiles: UserProfileStore;
  profiler: ProfileService;
  logger: Logger;
}

export function registerProfileRoutes(app: FastifyInstance, deps: ProfileApiDeps): void {
  const contactDirectory = (): ContactResolver => {
    const directory = new ContactResolver();
    directory.hydrate(() => deps.contacts.all());
    return directory;
  };

  const profileChatName = (chatId: string): string | null => {
    const aliases = new Set(contactDirectory().aliasesFor(chatId));
    return deps.knownChats.list().find((chat) => aliases.has(chat.id))?.name ?? null;
  };

  app.get("/api/profiles", async () => {
    const profiles = deps.userProfiles.list().map((profile) => ({
      ...profile,
      chat_name: profileChatName(profile.chat_id),
      messageCount: deps.userMemory.countSince(profile.sender_key, 0),
    }));
    return { profiles } satisfies ProfilesResponse;
  });

  app.get<{ Params: { key: string } }>("/api/profiles/:key", async (req, reply) => {
    const profile = deps.userProfiles.get(req.params.key);
    if (!profile) {
      reply.code(404);
      return { ok: false, error: "No profile for that user yet." };
    }
    return {
      ...profile,
      chat_name: profileChatName(profile.chat_id),
      messageCount: deps.userMemory.countSince(profile.sender_key, 0),
    } satisfies ProfileDetail;
  });

  app.post<{ Params: { key: string } }>("/api/profiles/:key/refresh", async (req, reply) => {
    const key = req.params.key;
    const name = deps.userProfiles.get(key)?.name ?? deps.userMemory.recentFor(key, 1)[0]?.name ?? key;
    try {
      const profile = await deps.profiler.requestRefresh(key, name);
      if (!profile) {
        reply.code(422);
        return { ok: false, error: "Not enough messages to build a profile yet." };
      }
      return {
        ok: true,
        profile: {
          ...profile,
          chat_name: profileChatName(profile.chat_id),
          messageCount: deps.userMemory.countSince(key, 0),
        },
      } satisfies ProfileRefreshResponse;
    } catch (err) {
      deps.logger.warn({ err, key }, "requested profile refresh failed");
      reply.code(err instanceof ProfileQueueError ? 503 : 502);
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  app.delete<{ Params: { key: string } }>("/api/profiles/:key", async (req) => {
    deps.profiler.forget(req.params.key);
    return { ok: true };
  });
}
