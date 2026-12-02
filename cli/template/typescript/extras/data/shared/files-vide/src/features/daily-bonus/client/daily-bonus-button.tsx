import Vide from "@rbxts/vide";
import { Button } from "../../../platform/ui/client/button";
import { DAILY_BONUS_COINS } from "../shared/daily-bonus";

export interface DailyBonusButtonProps {
	/** Seconds until the bonus can be claimed: 0 when it can now, undefined before the player's data arrives. */
	secondsLeft: () => number | undefined;
	onClaim: () => void;
	layoutOrder?: number;
}

/** "Next bonus in 3h 12m" for a wait, rounded up to the minute. */
export function waitText(seconds: number): string {
	const minutes = math.ceil(seconds / 60);
	const hours = math.floor(minutes / 60);
	return hours > 0 ? `Next bonus in ${hours}h ${minutes % 60}m` : `Next bonus in ${minutes}m`;
}

/** Claims the daily bonus when it's ready, and says how long until it is when it isn't. */
export function DailyBonusButton({ secondsLeft, onClaim, layoutOrder = 0 }: DailyBonusButtonProps) {
	const text = () => {
		const seconds = secondsLeft();
		if (seconds === undefined) return "Daily bonus";
		return seconds === 0 ? `Claim ${DAILY_BONUS_COINS} coins` : waitText(seconds);
	};
	return <Button text={text} enabled={() => secondsLeft() === 0} onClick={onClaim} layoutOrder={layoutOrder} />;
}
