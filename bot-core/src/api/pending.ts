import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type {
  RemindersStore,
  SuggestionStore,
  TellStore,
} from "../state/repos.js";
import type {
  ReminderCancelResponse,
  ReminderCreateRequest,
  ReminderMutationResponse,
  ReminderUpdateRequest,
  SuggestionDeleteResponse,
  TellCancelResponse,
} from "../../../shared/api.js";

export interface PendingApiDeps {
  reminders: RemindersStore;
  tells: TellStore;
  suggestions?: SuggestionStore;
}

export function registerPendingRoutes(app: FastifyInstance, deps: PendingApiDeps): void {
  const listPage = z.object({
    page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(1_000_000)).default(1),
  });
  const recordId = z.object({
    id: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().safe()),
  });
  const reminderFields = z.object({
    targetName: z.string().trim().max(80).nullable().transform((value) => value && value.length > 0 ? value : null),
    text: z.string().trim().min(1, "Reminder message is required.").max(500, "Reminder message is too long (max 500 chars)."),
    dueAt: z.number().int().safe(),
    recurrence: z.enum(["once", "daily", "weekly"]).default("once"),
  });
  const reminderCreateSchema = reminderFields.extend({
    chatId: z.string().trim().min(1, "Target chat is required."),
  }).strict() satisfies z.ZodType<ReminderCreateRequest, unknown>;
  const reminderUpdateSchema = reminderFields.strict() satisfies z.ZodType<ReminderUpdateRequest, unknown>;

  app.get("/api/reminders", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const parsed = listPage.safeParse(req.query);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: "Invalid reminders page. Use a whole number from 1 to 1000000." });
    }
    return deps.reminders.list(parsed.data.page);
  });

  app.post("/api/reminders", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const parsed = reminderCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: parsed.error.issues.map((issue) => issue.message).join(" ") || "Invalid reminder." });
    }
    const now = Date.now();
    if (parsed.data.dueAt <= now || parsed.data.dueAt > now + 365 * 86_400_000) {
      return reply.code(400).send({ ok: false, error: "Due time must be in the future (up to 365 days ahead)." });
    }
    const id = deps.reminders.add(parsed.data.chatId, parsed.data.targetName, parsed.data.text, parsed.data.dueAt, parsed.data.recurrence);
    return { ok: true, reminder: deps.reminders.get(id)! } satisfies ReminderMutationResponse;
  });

  app.put("/api/reminders/:id", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const parsedId = recordId.safeParse(req.params);
    if (!parsedId.success) return reply.code(400).send({ ok: false, error: "Invalid reminder ID." });
    const parsed = reminderUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ ok: false, error: parsed.error.issues.map((issue) => issue.message).join(" ") || "Invalid reminder." });
    }
    const now = Date.now();
    if (parsed.data.dueAt <= now || parsed.data.dueAt > now + 365 * 86_400_000) {
      return reply.code(400).send({ ok: false, error: "Due time must be in the future (up to 365 days ahead)." });
    }
    const updated = deps.reminders.update(parsedId.data.id, parsed.data.targetName, parsed.data.text, parsed.data.dueAt, parsed.data.recurrence);
    if (!updated) {
      return reply.code(409).send({ ok: false, error: "Reminder is no longer scheduled. It may already be queued, sent or cancelled." });
    }
    return { ok: true, reminder: updated } satisfies ReminderMutationResponse;
  });

  app.delete("/api/reminders/:id", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const parsed = recordId.safeParse(req.params);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: "Invalid reminder ID." });
    if (!deps.reminders.remove(parsed.data.id)) {
      return reply.code(409).send({ ok: false, error: "Reminder is no longer scheduled. It may already be queued, sent or cancelled; no delivery was cancelled." });
    }
    return { ok: true, cancelledId: parsed.data.id } satisfies ReminderCancelResponse;
  });

  app.get("/api/tells", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const parsed = listPage.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: "Invalid tells page. Use a whole number from 1 to 1000000." });
    return deps.tells.list(parsed.data.page);
  });

  app.delete("/api/tells/:id", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const parsed = recordId.safeParse(req.params);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: "Invalid tell ID." });
    if (!deps.tells.remove(parsed.data.id)) {
      return reply.code(409).send({ ok: false, error: "Tell is no longer pending. It may already be queued, sent or cancelled; no delivery was cancelled." });
    }
    return { ok: true, cancelledId: parsed.data.id } satisfies TellCancelResponse;
  });

  app.get("/api/suggestions", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const parsed = listPage.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: "Invalid suggestions page. Use a whole number from 1 to 1000000." });
    return deps.suggestions
      ? deps.suggestions.list(parsed.data.page)
      : { suggestions: [], total: 0, page: parsed.data.page, pageSize: 50, sampledAt: Date.now() };
  });

  app.delete("/api/suggestions/:id", async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const parsed = recordId.safeParse(req.params);
    if (!parsed.success) return reply.code(400).send({ ok: false, error: "Invalid suggestion ID." });
    if (!deps.suggestions?.remove(parsed.data.id)) {
      return reply.code(409).send({ ok: false, error: "Suggestion is no longer present." });
    }
    return { ok: true, deletedId: parsed.data.id } satisfies SuggestionDeleteResponse;
  });
}
