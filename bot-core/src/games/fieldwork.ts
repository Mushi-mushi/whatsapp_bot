import type { GeoPoint } from "../transport/types.js";

export const FIELDWORK_ROUNDS = [
  {
    kind: "image",
    title: "A doorway to somewhere else",
    prompt: "Send a photo of an arch, doorway, reflection, or anything that looks like a portal. A photo from your gallery is fine; avoid faces and private details.",
  },
  {
    kind: "audio",
    title: "The world has a soundtrack",
    prompt: "Send a short voice note describing a sound from where you already are. Don't record other people without their consent.",
  },
  {
    kind: "location",
    title: "The signal triangulation",
    prompt: "Two different players: share a one-time WhatsApp location from a safe public place. Don't share live location, home, or work. Nobody needs to travel.",
  },
] as const;

export interface FieldworkPlayer {
  id: string;
  name: string;
}

export interface FieldworkLocation extends FieldworkPlayer, GeoPoint {}

export interface FieldworkScore {
  id: string;
  name: string;
  points: number;
}

export interface FieldworkGame {
  round: number;
  lastActivityAt: number;
  submissions: Map<string, FieldworkPlayer>;
  votes: Map<string, string>;
  locations: Map<string, FieldworkLocation>;
  locationCheckins: number;
  locationResult: string | null;
  locationTimer?: ReturnType<typeof setTimeout>;
  scores: Map<string, FieldworkScore>;
}

export const FIELDWORK_IDLE_MS = 60 * 60_000;
export const FIELDWORK_LOCATION_TIMEOUT_MS = 10 * 60_000;
const NEARBY_METRES = 500;

export function createFieldworkGame(now = Date.now()): FieldworkGame {
  return {
    round: 0,
    lastActivityAt: now,
    submissions: new Map(),
    votes: new Map(),
    locations: new Map(),
    locationCheckins: 0,
    locationResult: null,
    scores: new Map(),
  };
}

export function activeFieldworkRound(game: FieldworkGame): (typeof FIELDWORK_ROUNDS)[number] | null {
  return FIELDWORK_ROUNDS[game.round] ?? null;
}

export function recordFieldworkSubmission(
  game: FieldworkGame,
  kind: "image" | "audio",
  player: FieldworkPlayer,
  now = Date.now(),
): boolean {
  const round = activeFieldworkRound(game);
  if (!round || round.kind !== kind || game.submissions.has(player.id)) return false;
  game.submissions.set(player.id, player);
  game.lastActivityAt = now;
  return true;
}

export function recordFieldworkLocation(
  game: FieldworkGame,
  player: FieldworkLocation,
  now = Date.now(),
): boolean {
  if (
    activeFieldworkRound(game)?.kind !== "location" ||
    game.locations.has(player.id) ||
    game.locationCheckins >= 2 ||
    !Number.isFinite(player.latitude) ||
    !Number.isFinite(player.longitude) ||
    Math.abs(player.latitude) > 90 ||
    Math.abs(player.longitude) > 180
  ) return false;
  game.locations.set(player.id, player);
  game.locationCheckins += 1;
  game.lastActivityAt = now;
  if (game.locations.size === 1) {
    game.locationTimer = setTimeout(() => {
      game.locations.clear();
      game.locationCheckins = 0;
      game.locationTimer = undefined;
    }, FIELDWORK_LOCATION_TIMEOUT_MS);
    game.locationTimer.unref?.();
  }
  if (game.locations.size === 2) {
    const [first, second] = [...game.locations.values()];
    if (distanceMetres(first, second) <= NEARBY_METRES) {
      addFieldworkPoints(game, first, 2);
      addFieldworkPoints(game, second, 2);
      game.locationResult = "Signal locked: those check-ins are within 500 m. Both players earn 2 points.";
    } else {
      game.locationResult = "The signals are more than 500 m apart, so no proximity bonus this round.";
    }
    clearTimeout(game.locationTimer);
    game.locationTimer = undefined;
    game.locations.clear();
  }
  return true;
}

export function castFieldworkVote(
  game: FieldworkGame,
  voterId: string,
  targetId: string,
  now = Date.now(),
): "ok" | "not-votable" | "self-vote" | "wrong-round" {
  if (activeFieldworkRound(game)?.kind === "location") return "wrong-round";
  if (!game.submissions.has(targetId)) return "not-votable";
  if (voterId === targetId) return "self-vote";
  game.votes.set(voterId, targetId);
  game.lastActivityAt = now;
  return "ok";
}

export function advanceFieldwork(game: FieldworkGame, now = Date.now()):
  | { ok: false; reason: "no-submissions" | "need-two-locations" }
  | { ok: true; message: string; finished: boolean } {
  const round = activeFieldworkRound(game);
  if (!round) return { ok: true, message: fieldworkScoreboard(game), finished: true };

  if (round.kind === "location") {
    if (!game.locationResult) return { ok: false, reason: "need-two-locations" };
    const message = game.locationResult;
    discardFieldworkLocation(game);
    game.locationCheckins = 0;
    game.locationResult = null;
    game.round += 1;
    game.lastActivityAt = now;
    return {
      ok: true,
      message,
      finished: game.round >= FIELDWORK_ROUNDS.length,
    };
  }

  if (game.submissions.size === 0) return { ok: false, reason: "no-submissions" };
  const votesByPlayer = new Map<string, number>();
  for (const target of game.votes.values()) {
    votesByPlayer.set(target, (votesByPlayer.get(target) ?? 0) + 1);
  }
  const highest = Math.max(0, ...votesByPlayer.values());
  const winners = [...votesByPlayer]
    .filter(([, votes]) => votes === highest && highest > 0)
    .map(([id]) => id);
  for (const id of winners) {
    const player = game.submissions.get(id);
    if (player) addFieldworkPoints(game, player, 1);
  }
  const result = winners.length
    ? winners.map((id) => game.submissions.get(id)?.name ?? id).join(", ") + (winners.length === 1 ? " wins 1 point." : " tie and each win 1 point.")
    : "No votes were cast; nobody scores this round.";
  game.round += 1;
  game.submissions.clear();
  game.votes.clear();
  game.lastActivityAt = now;
  return {
    ok: true,
    message: result,
    finished: game.round >= FIELDWORK_ROUNDS.length,
  };
}

export function fieldworkScoreboard(game: FieldworkGame): string {
  const standings = [...game.scores.values()]
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name));
  if (!standings.length) return "No points scored yet.";
  return standings.map((player, index) => `${index + 1}. ${player.name}: ${player.points}`).join("\n");
}

export function discardFieldworkLocation(game: FieldworkGame): void {
  clearTimeout(game.locationTimer);
  game.locationTimer = undefined;
  game.locations.clear();
}

export function clearFieldworkGame(game: FieldworkGame): void {
  discardFieldworkLocation(game);
}

function addFieldworkPoints(game: FieldworkGame, player: FieldworkPlayer, points: number): void {
  const score = game.scores.get(player.id) ?? { ...player, points: 0 };
  score.name = player.name;
  score.points += points;
  game.scores.set(player.id, score);
}

function distanceMetres(a: GeoPoint, b: GeoPoint): number {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latitudeDelta = radians(b.latitude - a.latitude);
  const longitudeDelta = radians(b.longitude - a.longitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) *
    Math.sin(longitudeDelta / 2) ** 2;
  const bounded = Math.min(1, Math.max(0, haversine));
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(bounded), Math.sqrt(1 - bounded));
}
