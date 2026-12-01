/**
 * The game's springs, for Ripple's `motion.spring(goal, springs.responsive)` (with `useMotion` from
 * `@rbxts/pretty-react-hooks`): `responsive` follows input closely, `bouncy` overshoots a little, for a
 * press or something that appears, and `gentle` eases something in.
 */
export const springs = {
	responsive: { tension: 400, friction: 30 },
	bouncy: { tension: 500, friction: 18 },
	gentle: { tension: 180, friction: 24 },
} as const;
