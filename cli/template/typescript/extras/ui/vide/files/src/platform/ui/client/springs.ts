/**
 * The game's springs, for Vide's `spring(source, period, damping)`: `responsive` follows input
 * closely, `bouncy` overshoots a little, for a press or something that appears, and `gentle` eases
 * something in. `period` is in seconds; a `damping` below 1 overshoots.
 */
export const springs = {
	responsive: { period: 0.2, damping: 1 },
	bouncy: { period: 0.25, damping: 0.55 },
	gentle: { period: 0.45, damping: 1 },
} as const;
