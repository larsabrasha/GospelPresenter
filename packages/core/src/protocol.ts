// The wire format, copied from Replicache's push/pull protocol.

/** Wire-format version this build speaks. */
export const PROTOCOL_VERSION = 1;

export interface PushMutation {
  id: number; // per-client, monotonic, starting at 1
  name: string;
  v: number; // mutator version
  args: unknown;
}

/** The most mutations a device sends in one push: a longer queue goes in pushes of this many, one after another. */
export const PUSH_BATCH = 500;
/**
 * The most mutations the server applies of one push, so one push cannot hold the organisation's queue: the rest wait
 * for the next push, as `lastMutationId` says. An older app sends its whole queue at once, and so syncs it in parts.
 */
export const PUSH_MAX = 1000;

export interface PushRequest {
  protocol: number;
  schemaVersion: number;
  clientId: string;
  mutations: PushMutation[];
}

export interface MutationResult {
  id: number;
  error: string;
}

/**
 * A part of a song as the one who writes in it saw it. It goes with their text (`updateSongPart`), so that a text whose
 * part is gone when it arrives can be kept in the song's history and told of by name, by then gone here too (SONG-R24).
 */
export interface SeenPart {
  songId: string;
  songName: string;
  labelText: string | null;
  /** Its place among the song's parts, from 0. */
  index: number;
}

/** A refused change as its own device knows it: with the part its text was for, where the change says (`SeenPart`). */
export interface RefusedChange extends MutationResult {
  of?: SeenPart & { partId: string };
}

export interface PushResponse {
  lastMutationId: number;
  results: MutationResult[];
}

export interface PullRequest {
  protocol: number;
  schemaVersion: number;
  clientId: string;
  cookie: string | null;
  /** The last mutation id this client has already seen confirmed, so errors are reported once. */
  lastMutationId: number;
}

export type PatchOp =
  | { op: 'put'; tbl: string; row: Record<string, unknown> }
  | { op: 'del'; tbl: string; pk: string };

export interface PullResponse {
  cookie: string;
  lastMutationId: number;
  /** The client must drop every synced row before applying `patch`. */
  clear: boolean;
  patch: PatchOp[];
  /** More pages follow; pull again with the returned cookie before rebasing. */
  more: boolean;
  results: MutationResult[];
}

/** Body of a 426 answer to a client the server can no longer serve (SYNC-R35). Clients key on `error`, not the status. */
export interface UpdateRequired {
  error: 'update-required';
  minimumProtocol: number;
  detail: string;
}

export interface Poke {
  type: 'poke';
  seq: number;
}
