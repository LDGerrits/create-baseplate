// A source file's code without its comments, for the checks that read code as text: each comment
// (and each Luau long string) becomes spaces, so a line and column still point at the source, and a
// comment marker inside a string literal is left alone.
const LUAU =
	/--\[(=*)\[[\s\S]*?\]\1\]|--[^\n]*|\[(=*)\[[\s\S]*?\]\2\]|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g;
const TYPESCRIPT = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`/g;

const blank = (match: string) => (/^["'`]/.test(match) ? match : match.replace(/[^\n]/g, " "));

export const luauCode = (source: string) => source.replace(LUAU, blank);
export const typescriptCode = (source: string) => source.replace(TYPESCRIPT, blank);
