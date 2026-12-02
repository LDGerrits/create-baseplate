export const DAILY_BONUS_COINS = 50;
export const DAY = 24 * 60 * 60;

/** Seconds until a player who last claimed the bonus at `lastClaim` (0 for never) can claim it again: 0 when they can now. */
export function secondsUntilBonus(lastClaim: number, now: number): number {
	return lastClaim === 0 ? 0 : math.max(0, lastClaim + DAY - now);
}
