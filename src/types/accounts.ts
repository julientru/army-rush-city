// Player accounts and scores (core/accounts.ts), the Best scores page and the badges.

/** The signed-in player, kept on this device. */
export interface Player {
  token: string;
  id: string;
  name: string;
}

/** One score. played_at is missing for bests kept on this device from before there was a history. */
export interface ScoreRow {
  game: string;
  level: string;
  score: number;
  played_at?: string;
  player_id?: string;
  username?: string;
}

/** A score made on this device, not sent yet (or kept for the badges). owner: who was signed in. */
export interface LocalScore {
  game: string;
  level: string;
  score: number;
  played_at: string;
  owner: string | null;
  /** When it was made (Date.now()), to know it again once sent. */
  at?: number;
}

/** A game with a score, in the order the Best scores page shows them. */
export interface GameInfo {
  readonly id: string;
  readonly emoji?: string;
  readonly name?: string;
  readonly unit?: string;
  /** The score is the seconds it took to win: the smallest is the best. */
  readonly fastest?: boolean;
  /** Older games that are now part of this one, whose scores count in its lists. */
  readonly also?: readonly string[];
  /** Only the rows of those games this list takes. */
  readonly pick?: (row: ScoreRow) => boolean;
}

/** One list of the Best scores page: a game and level, the best first. */
export interface Board {
  game: GameInfo;
  level: string;
  rows: ScoreRow[];
}

export interface Badge {
  readonly id: string;
  readonly emoji: string;
  readonly name: string;
  readonly how: string;
  /** Says if the scores earn it ("champion" has none: it needs everyone's scores). */
  readonly test?: (rows: ScoreRow[]) => boolean;
}

export interface BadgeStatus extends Badge {
  got: boolean;
  times: number;
  /** Earned and not seen before. */
  fresh: boolean;
}
