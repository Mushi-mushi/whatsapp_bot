export interface TriviaBan {
  chatId: string;
  categoryId: number;
  until: number;
}

export interface TriviaSettingsResponse {
  categories: { id: number; name: string }[];
  bans: TriviaBan[];
  sampledAt: number;
}

export interface TriviaBanRequest {
  chatId: string;
  categoryId: number;
  days: number;
}

export interface BotConfig {
  transcriptionEnabled: boolean;
  transcriptionProvider: string;
  auralisBaseUrl: string;
  transcriptionTimeoutSeconds: number;
  audioDownloadEnabled: boolean;
  audioMaxBytes: number;
  audioMaxSeconds: number;
  retentionEnabled: boolean;
  analyticsRetentionDays: number;
  deliveryRetentionDays: number;
  memoryRetentionDays: number;
  askEnabled: boolean;
  askMaxCalls: number;
  siestaMaxCalls: number;
  ollamaBaseUrl: string;
  ollamaModel: string;
  ollamaTimeoutSeconds: number;
  ollamaKeepAlive: string;
  askSystemPrompt: string;
  userMemoryEnabled: boolean;
  userMemoryLimit: number;
  userMemoryContext: number;
  profileRefreshEvery: number;
  profileMaxAgeDays: number;
  profileSampleSize: number;
  profileShortMaxChars: number;
  redditClientId: string;
  redditClientSecret: string;
  redditUserAgent: string;
  redditRefreshToken: string;
  paintEnabled: boolean;
  paintBaseUrl: string;
  paintCheckpoint: string;
  paintFluxCheckpoint: string;
  paintSampler: string;
  paintScheduler: string;
  paintSteps: number;
  paintWidth: number;
  paintHeight: number;
  paintCfgScale: number;
  paintNegativePrompt: string;
  paintDenoise: number;
  paintGuidance: number;
  botReplyPrefix: string;
  acknowledgeMedia: boolean;
  deleteInstagramPosts: boolean;
  instagramDeleteSenders: string[];
  respondToOwnCommands: boolean;
  approvedSenders: string[];
  achievementChats: string[];
  achievementTimezone: string;
  commands: Record<string, string>;
  keywordResponses: Record<string, string>;
}

export type ConnectionState = "connecting" | "qr" | "pairing" | "open" | "close";
// An open socket can still be stale when probes or inbound events stop progressing.
export type ConnectionHealth = "online" | "stale" | "unknown";

export interface ChatIdentity {
  id: string;
  name: string;
}

export interface Status {
  state: ConnectionState;
  health: ConnectionHealth;
  qrDataUrl: string | null;
  pairingCode: string | null;
  me: string | null;
  lastActivityAt: number | null;
}

export interface SiestaStatus {
  sleeping: boolean;
  until: number | null;
}

export type ReminderRecurrence = "once" | "daily" | "weekly";

export interface ScheduledReminder {
  id: number;
  chatId: string;
  chatName: string | null;
  targetName: string | null;
  text: string;
  dueAt: number;
  recurrence: ReminderRecurrence;
}

export interface ReminderCreateRequest {
  chatId: string;
  targetName: string | null;
  text: string;
  dueAt: number;
  recurrence: ReminderRecurrence;
}

export interface ReminderUpdateRequest {
  targetName: string | null;
  text: string;
  dueAt: number;
  recurrence: ReminderRecurrence;
}

export interface ReminderMutationResponse {
  ok: true;
  reminder: ScheduledReminder;
}

export interface RemindersResponse {
  reminders: ScheduledReminder[];
  total: number;
  page: number;
  pageSize: number;
  sampledAt: number;
}

export interface ReminderCancelResponse {
  ok: true;
  cancelledId: number;
}

export interface PendingTell {
  id: number;
  targetName: string;
  fromName: string;
  text: string;
  createdAt: number;
  chatId: string | null;
  chatName: string | null;
  targetId: string | null;
  legacy: boolean;
}

export interface TellsResponse {
  tells: PendingTell[];
  total: number;
  page: number;
  pageSize: number;
  sampledAt: number;
}

export type TellCancelResponse = ReminderCancelResponse;

export type DeliveryFailureKind = "timeout" | "lease-expired" | "send-error" | "unknown";
export type DeliveryAttemptOutcome = "sending" | "sent" | "failed" | "cancelled" | "deferred" | "lease-expired";

export interface FailedDelivery {
  id: number;
  attempts: number;
  retryCount: number;
  failedAt: number | null;
  failureKind: DeliveryFailureKind;
}

export interface FailedDeliveriesResponse {
  deliveries: FailedDelivery[];
  total: number;
  page: number;
  pageSize: number;
  sampledAt: number;
}

export interface DeliveryAttempt {
  id: number;
  retryCount: number;
  startedAt: number;
  finishedAt: number | null;
  outcome: DeliveryAttemptOutcome;
  failureKind: DeliveryFailureKind | null;
}

export interface DeliveryHistoryResponse {
  id: number;
  attempts: DeliveryAttempt[];
  total: number;
}

export interface DeliveryRetryRequest {
  expectedRetryCount: number;
  acknowledgeDuplicateRisk: true;
}

export interface DeliveryRetryResponse {
  ok: true;
  retriedId: number;
}

export type AuditAction = "reminder.create" | "reminder.update" | "reminder.cancel" | "tell.cancel" | "suggestion.delete" | "delivery.retry" | "config.save"
  | "pet.update" | "pet.save" | "pet.enable" | "pet.disable" | "pet.pause" | "pet.resume"
  | "pet.request" | "pet.evolve" | "profile.refresh" | "profile.forget" | "job.cancel" | "usage.reset"
  | "siesta.cancel" | "discipline.sleep" | "discipline.arm" | "discipline.wake"
  | "trivia.reset" | "trivia.close-month" | "trivia.ban" | "trivia.unban" | "connection.pair" | "connection.resync" | "connection.relink"
  | "billing.charge" | "billing.payment" | "mute.cancel";

export type SuggestionKind = "explicit" | "unknown_command";

export interface SuggestionEntry {
  id: number;
  createdAt: number;
  chatId: string;
  chatName: string | null;
  senderId: string;
  senderName: string;
  kind: SuggestionKind;
  command: string | null;
  text: string;
}

export interface SuggestionsResponse {
  suggestions: SuggestionEntry[];
  total: number;
  page: number;
  pageSize: number;
  sampledAt: number;
}

export interface SuggestionDeleteResponse {
  ok: true;
  deletedId: number;
}

export interface LeaderboardEntry {
  senderId: string;
  name: string;
  score: number;
}

export interface TrophyEntry {
  senderId: string;
  name: string;
  trophies: number;
}

export interface TrophyHistoryEntry {
  period: string;
  senderId: string;
  name: string;
  score: number;
}

export interface ChatParticipantEntry {
  senderId: string;
  name: string;
  lastSeenAt: number;
}

export interface ChatLeaderboards {
  chatId: string;
  chatName: string | null;
  trivia: {
    monthly: LeaderboardEntry[];
    allTime: LeaderboardEntry[];
    trophies: TrophyEntry[];
    history: TrophyHistoryEntry[];
  };
  duel: {
    monthly: LeaderboardEntry[];
    allTime: LeaderboardEntry[];
    trophies: TrophyEntry[];
    history: TrophyHistoryEntry[];
  };
  karma: LeaderboardEntry[];
  participants: ChatParticipantEntry[];
}

export interface LeaderboardsResponse {
  chats: ChatLeaderboards[];
  sampledAt: number;
}

export interface AuditEntry {
  id: number;
  action: AuditAction;
  targetId: string | null;
  actor: string;
  startedAt: number;
  completedAt: number | null;
  outcome: "succeeded" | "rejected" | "failed" | "unknown";
  statusCode: number | null;
}

export interface AuditResponse {
  entries: AuditEntry[];
  total: number;
  page: number;
  pageSize: number;
  sampledAt: number;
  retentionDays: number;
  maxEntries: number;
}

export interface DisciplinePlayer {
  chatId: string;
  chatName: string | null;
  senderId: string;
  displayName: string | null;
  sleepUntil: number | null;
  armed: boolean;
}

export interface Contact {
  jid: string;
  name: string;
  phone: string | null;
}

// The revision comes from HTTP ETag, not from the configuration JSON body.
export interface ConfigSnapshot {
  config: BotConfig;
  revision: string;
}

export interface ProfileSummary {
  // Opaque identity of one person within one chat; URL-encode for API paths.
  sender_key: string;
  chat_id: string;
  chat_name: string | null;
  name: string;
  short: string;
  updated_at: number;
  messageCount: number;
}

export interface ProfileDetail extends ProfileSummary {
  deep: string;
  last_profiled_id: number;
}

export interface PetSettings {
  wakeStart: number;
  wakeEnd: number;
  firstRequestMinutes: number;
  requestMinHours: number;
  requestMaxHours: number;
  maxRequestsPerDay: number;
  activityWindowHours: number;
  responseMinutes: number;
  silenceMinutes: number;
}

export interface GroupPet {
  name: string;
  species: string;
  enabled: boolean;
  paused: boolean;
  settings: PetSettings;
  stage: number;
  hunger: number;
  hydration: number;
  cleanliness: number;
  happiness: number;
  energy: number;
  hibernating: boolean;
  healthyDays: number;
  evolution: {
    nextForm: string | null;
    remainingHealthyMs: number;
    sampledAt: number;
    running: boolean;
    frozenReason: string | null;
    canForce: boolean;
  };
  status: string;
  nextRequestActiveMinutes: number;
  request: { kind: string; delivered: boolean } | null;
}

export interface PetGroup {
  id: string;
  name: string;
  pet: GroupPet | null;
  revision: string;
}

export interface PetsResponse {
  groups: PetGroup[];
  species: Record<string, { name: string; forms: readonly string[]; emoji: readonly string[] }>;
  defaults: PetSettings;
}

export interface PetUpdate {
  action: "save" | "enable" | "disable" | "pause" | "resume";
  name: string;
  species: string;
  settings: PetSettings;
}

export type PetRequestChoice = "random" | "feed" | "water" | "clean" | "play" | "silence";

export interface PetRequest {
  kind: PetRequestChoice;
}

export interface PetEvolutionRequest {
  expectedStage: number;
}

export interface DisciplineTarget {
  chatId: string;
  senderId: string;
}

export interface ActiveMute extends DisciplineTarget {
  chatName: string | null;
  displayName: string | null;
  until: number;
}

export interface MutesResponse {
  mutes: ActiveMute[];
  sampledAt: number;
}

export interface MuteCancelRequest extends DisciplineTarget {
  expectedUntil: number;
}

export interface MuteCancelResponse {
  ok: true;
  announcementQueued: true;
}

export type UsageCommand = "ask" | "siesta";

export interface UsageResetRequest {
  senderId: string;
  command: UsageCommand;
  chatId?: string;
}

export interface UsageResetResponse {
  ok: true;
  command: UsageCommand;
}

export interface DisciplineSleepRequest extends DisciplineTarget {
  minutes: number;
}

export interface PetActionResponse {
  pet: GroupPet;
  revision: string;
}

export interface ConfigSaveResponse {
  ok: true;
  config: BotConfig;
}

export interface ProfilesResponse {
  profiles: ProfileSummary[];
}

export interface ProfileRefreshResponse {
  ok: true;
  profile: ProfileDetail;
}

export interface ChatsResponse {
  chats: ChatIdentity[];
}

export interface ContactsResponse {
  contacts: Contact[];
}

export interface BillingCustomer {
  senderId: string;
  name: string;
  phone: string | null;
  debtCents: number;
  interactionCount: number;
  muteAllowanceMinutes: number;
}

export interface BillingResponse {
  customers: BillingCustomer[];
  sampledAt: number;
}

export interface BillingChargeRequest {
  senderId: string;
  amountCents: number;
}

export interface BillingChargeResponse {
  ok: true;
  customer: BillingCustomer;
}

export interface DisciplineResponse {
  players: DisciplinePlayer[];
}

export interface DisciplineMutationResponse extends DisciplineResponse {
  ok: true;
}

export type BackgroundJobKind = "command" | "profile";

export interface BackgroundJob {
  id: string;
  kind: BackgroundJobKind;
  description: string;
  stage: string;
  queuedAt: number;
  cancellable: boolean;
  cancelling: boolean;
}

export interface JobCancelResponse {
  ok: true;
  status: "cancelled" | "cancelling";
}

export interface BackgroundJobFailure {
  id: number;
  kind: BackgroundJobKind;
  startedAt: number;
  failedAt: number;
}

export interface BackgroundJobsSnapshot {
  capacity: number;
  accepting: boolean;
  running: (BackgroundJob & { startedAt: number }) | null;
  queuedJobs: BackgroundJob[];
  queued: number;
  oldestQueuedAt: number | null;
  completed: number;
  cancelled: number;
  failed: number;
  rejected: { capacity: number; duplicate: number; stopping: number };
  recentFailures: BackgroundJobFailure[];
}

export interface DeliveryFailure {
  id: number;
  status: "pending" | "sending" | "failed";
  attempts: number;
  failedAt: number | null;
  retryAt: number | null;
}

export interface OutboxSnapshot {
  counts: Record<"pending" | "sending" | "failed" | "sent" | "cancelled", number>;
  ready: number;
  retrying: number;
  expiredLeases: number;
  nextAttemptAt: number | null;
  recentFailures: DeliveryFailure[];
}

export interface BackupSnapshot {
  enabled: boolean;
  running: boolean;
  intervalHours: number;
  retentionDays: number;
  nextRunAt: number | null;
  lastAttemptAt: number | null;
  lastSuccessAt: number | null;
  lastFailureAt: number | null;
  lastError: "backup" | "prune" | null;
  lastSizeBytes: number | null;
}

export interface ServiceDiagnostic {
  service: "ollama" | "comfyui" | "transcription";
  status: "available" | "disabled" | "unsupported" | "timeout" | "unreachable" | "http-error" | "invalid-response" | "invalid-config";
  checkedAt: number;
  latencyMs: number | null;
  httpStatus: number | null;
}

export interface ServiceDiagnosticsResponse {
  sampledAt: number;
  cacheSeconds: number;
  services: ServiceDiagnostic[];
}

export interface OperationsResponse {
  sampledAt: number;
  startedAt: number;
  deliveryReady: boolean;
  jobs: BackgroundJobsSnapshot;
  outbox: OutboxSnapshot;
  backups: BackupSnapshot;
}
