import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ConfigStore, KnownChatsStore } from "../state/repos.js";
import type { PetService } from "../pets/service.js";
import { SPECIES, isSpecies, statusText, type Pet } from "../pets/model.js";
import { DEFAULT_PET_SETTINGS, PetSettingsSchema, petSettings } from "../pets/settings.js";
import type {
  GroupPet,
  PetActionResponse,
  PetEvolutionRequest,
  PetRequest,
  PetUpdate,
  PetsResponse,
} from "../../../shared/api.js";

export interface PetApiDeps {
  configStore: ConfigStore;
  knownChats: KnownChatsStore;
  pets: PetService;
}

function revision(config: unknown): string {
  return `"${createHash("sha256").update(JSON.stringify(config)).digest("hex")}"`;
}

export function registerPetRoutes(app: FastifyInstance, deps: PetApiDeps): void {
  const petSnapshot = (pet: Pet | undefined) => pet ? {
    name: pet.name,
    species: pet.species,
    enabled: pet.enabled,
    paused: pet.paused,
    settings: petSettings(pet),
  } : null;

  const petView = (pet: Pet | undefined): GroupPet | null => pet ? {
    name: pet.name,
    species: pet.species,
    enabled: pet.enabled,
    paused: pet.paused,
    settings: petSettings(pet),
    stage: pet.stage,
    hunger: pet.hunger,
    happiness: pet.happiness,
    hydration: pet.hydration,
    cleanliness: pet.cleanliness,
    energy: pet.energy,
    hibernating: pet.hibernating,
    healthyDays: pet.healthyMs / 86_400_000,
    status: statusText(pet),
    evolution: deps.pets.evolutionStatus(pet),
    nextRequestActiveMinutes: Math.max(0, (pet.nextRequest - pet.clock) / 60_000),
    request: pet.request ? { kind: pet.request.kind, delivered: pet.request.startedAt !== null } : null,
  } : null;

  const petActionView = (chatId: string): PetActionResponse => {
    const pet = deps.pets.store.get(chatId);
    const view = petView(pet);
    if (!view) throw new Error("Pet action completed without a saved pet");
    return { pet: view, revision: revision(petSnapshot(pet)) };
  };

  const petUpdateSchema = z.object({
    action: z.enum(["save", "enable", "disable", "pause", "resume"]),
    name: z.string().trim().min(1).max(40)
      .refine((name) => ![...name].some((c) => c.charCodeAt(0) < 32), "Use a single-line name.")
      .refine((name) => !/(?:^|\s)species=/i.test(name), "Choose species using the species selector, not the name."),
    species: z.string().refine((value) => value === "random" || isSpecies(value), "Unknown pet species."),
    settings: PetSettingsSchema,
  }).strict() satisfies z.ZodType<PetUpdate, unknown>;

  app.get("/api/pets", async (_req, reply) => {
    reply.header("Cache-Control", "no-store");
    const config = deps.configStore.load();
    const known = deps.knownChats.list();
    const groups = config.approvedSenders.filter((id) => id.endsWith("@g.us")).map((id) => {
      const pet = deps.pets.store.get(id);
      return {
        id,
        name: known.find((chat) => chat.id === id)?.name ?? id,
        pet: petView(pet),
        revision: revision(petSnapshot(pet)),
      };
    });
    return { groups, species: SPECIES, defaults: DEFAULT_PET_SETTINGS } satisfies PetsResponse;
  });

  app.post<{ Params: { chatId: string } }>("/api/pets/:chatId/request", async (req, reply) => {
    const chatId = req.params.chatId;
    if (!chatId.endsWith("@g.us") || !deps.configStore.load().approvedSenders.includes(chatId)) {
      return reply.code(403).send({ ok: false, error: "This group must be approved before requesting a challenge." });
    }
    const requestSchema = z.object({
      kind: z.enum(["random", "feed", "water", "clean", "play", "silence"]).default("random"),
    }).strict() satisfies z.ZodType<PetRequest, unknown>;
    const parsed = requestSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(400).send({ ok: false, error: "Choose random, feed, water, clean, play or silence." });
    const result = deps.pets.requestNow(chatId, Date.now(), parsed.data.kind === "random" ? undefined : parsed.data.kind);
    if (!result.ok) return reply.code(409).send({ ok: false, error: result.error });
    return reply.code(202).send(petActionView(chatId));
  });

  app.post<{ Params: { chatId: string } }>("/api/pets/:chatId/evolve", async (req, reply) => {
    const chatId = req.params.chatId;
    if (!chatId.endsWith("@g.us") || !deps.configStore.load().approvedSenders.includes(chatId)) {
      return reply.code(403).send({ ok: false, error: "This group must be approved before evolving its pet." });
    }
    const evolutionSchema = z.object({
      expectedStage: z.number().int().min(0).max(4),
    }).strict() satisfies z.ZodType<PetEvolutionRequest, unknown>;
    const parsed = evolutionSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: "Provide the current pet stage (0-4). Reload pets and try again." });
    const result = deps.pets.evolveNow(chatId, parsed.data.expectedStage);
    if (!result.ok) return reply.code(409).send({ ok: false, error: result.error });
    return petActionView(chatId);
  });

  app.put<{ Params: { chatId: string } }>("/api/pets/:chatId", async (req, reply) => {
    const chatId = req.params.chatId;
    if (!chatId.endsWith("@g.us") || !deps.configStore.load().approvedSenders.includes(chatId)) {
      return reply.code(403).send({ ok: false, error: "Save this group's approval in Access before managing its pet." });
    }
    const current = deps.pets.store.get(chatId);
    if (!req.headers["if-match"]) return reply.code(428).send({ ok: false, error: "Reload pets before saving." });
    if (req.headers["if-match"] !== revision(petSnapshot(current))) {
      return reply.code(412).send({ ok: false, error: "Pet settings changed elsewhere. Reload pets before saving; your edits were not applied." });
    }
    const parsed = petUpdateSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: parsed.error.issues.map((issue) => issue.message).join(" ") });
    const { action, name, species, settings } = parsed.data;
    if (!current && action !== "enable") return reply.code(404).send({ ok: false, error: "Spawn a pet first." });
    if (current && species !== current.species) {
      return reply.code(409).send({ ok: false, error: "An existing pet's species cannot be changed or rerolled." });
    }
    deps.pets.store.transaction(() => {
      if (action === "enable") {
        deps.pets.command(chatId, "enable", `${name}${species === "random" ? "" : ` species=${species}`}`);
      }
      deps.pets.configure(chatId, settings, name);
      if (action !== "save" && action !== "enable") deps.pets.command(chatId, action, "");
    });
    return petActionView(chatId);
  });
}
