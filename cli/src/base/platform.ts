/** The platforms Baseplate supports: those its offline engine, renderer and world merge (r-engine, r-object, rbx-merge) ship builds for. */
export const SUPPORTED_PLATFORMS = [
	{ platform: "linux", arch: "x64", name: "Linux on x64 (and WSL)" },
	{ platform: "darwin", arch: "arm64", name: "macOS on Apple silicon" },
	{ platform: "win32", arch: "x64", name: "Windows on x64" },
] as const;

export function platformProblem(platform: string = process.platform, arch: string = process.arch): string | undefined {
	if (SUPPORTED_PLATFORMS.some((one) => one.platform === platform && one.arch === arch)) return undefined;
	return `Baseplate games run on ${SUPPORTED_PLATFORMS.map((one) => one.name).join(", ")}: the offline engine, renderer and world merge they use (r-engine, r-object, rbx-merge) have no build for ${platform}-${arch}.`;
}
