/** One rem in pixels on a 1920×1080 screen, and the size every story renders at. */
export const BASE_REM = 16;
/** The screen size a rem is `BASE_REM` on. */
export const REFERENCE_SCREEN = new Vector2(1920, 1080);
const MIN_REM = 8;

/**
 * One rem in pixels for a screen of this size. It follows the shorter side relative to 1080p, so an
 * ultra-wide screen scales by its height and a portrait one by its width; below 1080p it shrinks half
 * as fast, so text stays readable and buttons big enough to tap on a phone.
 */
export function remFor(viewport: Vector2): number {
	const scale = math.min(viewport.X / REFERENCE_SCREEN.X, viewport.Y / REFERENCE_SCREEN.Y);
	const eased = scale < 1 ? 1 - (1 - scale) / 2 : scale;
	return math.max(MIN_REM, math.round(BASE_REM * eased));
}
