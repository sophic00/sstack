/**
 * Pi Pretty Blocks Extension
 *
 * Display-only Markdown transformer that upgrades untagged fenced code blocks
 * (` ``` ` with no language tag) in assistant replies and summaries:
 * - ASCII diagrams / trees / flows: upgrades connectors (`->`, `|`, `v`, `+--`,
 *   `+--` boxes) to crisp Unicode box-drawing characters, strips the literal
 *   ` ``` ` fences, and renders them with theme colors in a clean `rail`, `box`,
 *   or `plain` frame.
 * - Aligned key / description lists (e.g. `ftyp  "file type": ...`): strips the
 *   fences and renders a headerless aligned `grid` (default), `box`, or native
 *   Markdown `table`.
 * - Tagged blocks (` ```ts `, ` ```mermaid `, ...) and untagged blocks that
 *   look like actual code, JSON, or shell output are left untouched.
 *
 * Runtime control:
 *   /pretty-blocks [on|off|style rail|box|plain|kv grid|box|table|save|status]
 *
 * Config: ~/.pi/agent/pretty-blocks.json
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getAgentDir, type ExtensionAPI, type ExtensionUIContext } from "@earendil-works/pi-coding-agent";
import { Marked, visibleWidth, type AutocompleteItem, type Token, type Tokens } from "@earendil-works/pi-tui";

type DiagramStyle = "rail" | "box" | "plain";
type KvStyle = "grid" | "box" | "table";
type ThemeLike = Pick<ExtensionUIContext["theme"], "fg" | "bold">;

interface PrettyBlocksConfig {
	enabled: boolean;
	diagramStyle: DiagramStyle;
	kvStyle: KvStyle;
}

interface KvRow {
	key: string;
	desc: string;
}

const DEFAULT_CONFIG: PrettyBlocksConfig = {
	enabled: true,
	diagramStyle: "rail",
	kvStyle: "grid",
};

const DIAGRAM_STYLES: readonly DiagramStyle[] = ["rail", "box", "plain"];
const KV_STYLES: readonly KvStyle[] = ["grid", "box", "table"];

const BOX_CHARS = new Set(Array.from("─│┌┐└┘├┤┬┴┼╭╮╰╯═║╔╗╚╝╠╣╦╩╬╤╧╟╢"));
const ARROW_CHARS = new Set(Array.from("→←↔⇒⇐⇔▼▲►◄"));
const HORIZONTAL_CHARS = new Set(["-", "─", "=", "═", "_"]);
const VERTICAL_CHARS = new Set(["|", "│", "║", "+", "┌", "┐", "└", "┘", "├", "┤", "┬", "┴", "┼", "╭", "╮", "╰", "╯"]);

const CODE_KEYWORDS = new Set([
	"const",
	"let",
	"var",
	"function",
	"async",
	"await",
	"return",
	"import",
	"export",
	"from",
	"def",
	"class",
	"struct",
	"enum",
	"fn",
	"pub",
	"impl",
	"if",
	"else",
	"elif",
	"for",
	"while",
	"switch",
	"case",
	"try",
	"catch",
	"finally",
]);

const markdownParser = new Marked();

function configPath(): string {
	return join(getAgentDir(), "pretty-blocks.json");
}

function loadConfig(): PrettyBlocksConfig {
	const cfg: PrettyBlocksConfig = { ...DEFAULT_CONFIG };
	const file = configPath();
	if (!existsSync(file)) return cfg;
	try {
		const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<PrettyBlocksConfig>;
		if (typeof raw.enabled === "boolean") cfg.enabled = raw.enabled;
		if (raw.diagramStyle && DIAGRAM_STYLES.includes(raw.diagramStyle)) cfg.diagramStyle = raw.diagramStyle;
		if (raw.kvStyle && KV_STYLES.includes(raw.kvStyle)) cfg.kvStyle = raw.kvStyle;
	} catch {
		// Fall back to defaults on malformed config.
	}
	return cfg;
}

function saveConfig(cfg: PrettyBlocksConfig): void {
	const file = configPath();
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`, "utf8");
}

function isClosedUntaggedFence(token: Tokens.Code): boolean {
	if (token.codeBlockStyle === "indented") return false;
	if ((token.lang ?? "").trim() !== "") return false;
	const openMatch = token.raw.match(/^ {0,3}(`{3,}|~{3,})[ \t]*\r?\n/);
	if (!openMatch) return false;
	const fence = openMatch[1];
	const fenceChar = fence[0];
	const lines = token.raw.split(/\r?\n/);
	while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
	if (lines.length < 2) return false;
	const closeRe = new RegExp(`^ {0,3}${fenceChar}{${fence.length},}[ \\t]*$`);
	return closeRe.test(lines[lines.length - 1]);
}

function codeSpan(line: string): string {
	// Wrap each row in an inline code span so Markdown preserves spacing, box chars,
	// and ANSI colors without emitting ``` fences. Mirrors Pi's built-in mermaid.js.
	const content = line || "\u00a0";
	const longestBacktickRun = Math.max(0, ...Array.from(content.matchAll(/`+/g), (m) => m[0].length));
	const fence = "`".repeat(longestBacktickRun + 1);
	const padding = content.startsWith("`") || content.endsWith("`") ? " " : "";
	return `${fence}${padding}${content}${padding}${fence}`;
}

function emitLines(lines: string[], trailingNewlines: string): string {
	const suffix = trailingNewlines.length >= 2 ? "\n\n" : "\n";
	return `${lines.map(codeSpan).join("  \n")}${suffix}`;
}

function stripCommonIndent(lines: string[]): string[] {
	const nonEmpty = lines.filter((l) => l.trim().length > 0);
	if (nonEmpty.length === 0) return lines;
	const minIndent = Math.min(...nonEmpty.map((l) => l.match(/^ */)?.[0].length ?? 0));
	if (minIndent === 0) return lines;
	return lines.map((l) => (l.length >= minIndent ? l.slice(minIndent) : ""));
}

function trimBlankEdges(lines: string[]): string[] {
	let start = 0;
	let end = lines.length;
	while (start < end && lines[start].trim() === "") start++;
	while (end > start && lines[end - 1].trim() === "") end--;
	return lines.slice(start, end);
}

function looksLikeCodeLine(line: string): boolean {
	const trimmed = line.trim();
	if (!trimmed) return false;
	if (/^(\/\/|\/\*|\*\/|#\s|\$ )/.test(trimmed)) return true;
	if (/[;{}\\,]$/.test(trimmed) && !BOX_CHARS.has(trimmed[trimmed.length - 1])) return true;
	const firstWord = trimmed.match(/^([A-Za-z_]\w*)\b/)?.[1];
	if (firstWord && CODE_KEYWORDS.has(firstWord) && (trimmed.includes("(") || trimmed.includes("=") || trimmed.includes(":"))) {
		return true;
	}
	return false;
}

function hasSpacedArrow(line: string): boolean {
	if (line.includes("<!--")) return false;
	return /(?:^|\s)(?:<-->|-->|<--|->|<-|<->)(?=\s|$)/.test(line);
}

function hasLabeledArrow(line: string): boolean {
	if (line.includes("<!--")) return false;
	return /(?:^|\s)(?:<--+[^\s<>][^<>\n]{0,40}?--+(?:>)?|--+[^\s<>][^<>\n]{0,40}?--+>)(?=\s|$)/.test(line);
}

function isConnectorLine(line: string): boolean {
	return /^\s*(?:\||│|\+-|\+--|\|--|\\--|\|__|`--|[├└┌┐┘┤┬┴┼╭╮╰╯])/.test(line) && !/^\s*\|\|/.test(line);
}

function hasDownArrowUnderPipe(lines: string[]): boolean {
	for (let r = 1; r < lines.length; r++) {
		const line = lines[r];
		for (let c = 0; c < line.length; c++) {
			if (line[c] !== "v" && line[c] !== "V") continue;
			const prev = c > 0 ? line[c - 1] : " ";
			const next = c + 1 < line.length ? line[c + 1] : " ";
			if (prev === " " && next === " " && VERTICAL_CHARS.has(lines[r - 1][c] ?? "")) return true;
			if ((c === 0 || prev === " ") && (c + 1 === line.length || next === " ") && VERTICAL_CHARS.has(lines[r - 1][c] ?? "")) {
				return true;
			}
		}
	}
	return false;
}

function hasUpArrowAbovePipe(lines: string[]): boolean {
	for (let r = 0; r < lines.length - 1; r++) {
		const line = lines[r];
		for (let c = 0; c < line.length; c++) {
			if (line[c] !== "^") continue;
			const prev = c > 0 ? line[c - 1] : " ";
			const next = c + 1 < line.length ? line[c + 1] : " ";
			if ((c === 0 || prev === " ") && (c + 1 === line.length || next === " ") && VERTICAL_CHARS.has(lines[r + 1][c] ?? "")) {
				return true;
			}
		}
	}
	return false;
}

function hasAsciiBoxBorder(lines: string[]): boolean {
	return lines.some((l) => /\+[-=]{2,}\+/.test(l));
}

export function isDiagramBlock(lines: string[]): boolean {
	if (lines.length === 0) return false;
	if (lines.some((l) => Array.from(l).some((ch) => BOX_CHARS.has(ch)))) return true;
	if (hasAsciiBoxBorder(lines)) return true;
	if (hasDownArrowUnderPipe(lines) || hasUpArrowAbovePipe(lines)) return true;
	if (lines.some((l) => /^\s*(?:\|--|\+--|\\--|\|__|`--)/.test(l))) return true;

	const codeLines = lines.filter(looksLikeCodeLine).length;
	if (codeLines > 0) return false;
	if (lines.some((l) => Array.from(l).some((ch) => ARROW_CHARS.has(ch)))) return true;
	if (lines.filter(isConnectorLine).length >= 2) return true;
	if (lines.filter(hasSpacedArrow).length >= 1) return true;
	if (lines.filter(hasLabeledArrow).length >= 1) return true;
	return false;
}

export function parseKvBlock(lines: string[]): KvRow[] | null {
	if (lines.length < 2) return null;
	const rows: { key: string; descStart: number; desc: string }[] = [];
	let trailingCommaRows = 0;

	for (const line of lines) {
		if (line.trim() === "") continue;
		const match = line.match(/^(\S+(?: \S+)?)(\s{2,})(\S.*)$/);
		if (!match) return null;
		const [, key, gap, desc] = match;
		if (key.length > 28) return null;
		if (/^(#|\/\/|\/\*|\*|\$|>)/.test(key)) return null;
		if (key.includes("=")) return null;
		if (/^[d\-lcbps][rwx\-]{9}/.test(key)) return null;
		const firstWord = key.split(" ")[0];
		if (CODE_KEYWORDS.has(firstWord)) return null;
		if (/[;{\\]$/.test(desc.trim()) || desc.trim().endsWith("}")) return null;
		if (desc.trim().endsWith(",")) trailingCommaRows++;
		rows.push({ key, descStart: key.length + gap.length, desc: desc.trimEnd() });
	}

	if (rows.length < 2) return null;
	if (trailingCommaRows * 2 >= rows.length) return null;

	const starts = rows.map((r) => r.descStart);
	if (Math.max(...starts) - Math.min(...starts) > 2) return null;

	return rows.map(({ key, desc }) => ({ key, desc }));
}

function junctionChar(up: boolean, down: boolean, left: boolean, right: boolean): string {
	const mask = (up ? 1 : 0) | (down ? 2 : 0) | (left ? 4 : 0) | (right ? 8 : 0);
	switch (mask) {
		case 15:
			return "┼";
		case 14:
			return "┬";
		case 13:
			return "┴";
		case 11:
			return "├";
		case 7:
			return "┤";
		case 10:
			return "┌";
		case 6:
			return "┐";
		case 9:
			return "└";
		case 5:
			return "┘";
		case 12:
		case 8:
		case 4:
			return "─";
		case 3:
		case 2:
		case 1:
			return "│";
		default:
			return "+";
	}
}

function isHorizontalNeighbor(ch: string | undefined): boolean {
	return ch !== undefined && (HORIZONTAL_CHARS.has(ch) || ch === "+" || BOX_CHARS.has(ch));
}

function isVerticalNeighbor(ch: string | undefined): boolean {
	return ch !== undefined && VERTICAL_CHARS.has(ch);
}

function isLineLeadingConnector(line: string, col: number): boolean {
	return /^\s*$/.test(line.slice(0, col));
}

function hasVerticalConnectorInNeighborLine(lines: string[], row: number, col: number, direction: "up" | "down"): boolean {
	if (row < 0 || row >= lines.length) return false;
	const ch = lines[row][col];
	if (ch === undefined) return false;
	if (VERTICAL_CHARS.has(ch)) return true;
	if (direction === "down" && (ch === "\\" || ch === "`")) {
		const nextCh = lines[row][col + 1];
		return nextCh === "-" || nextCh === "_";
	}
	return false;
}

function replaceAsciiArrows(line: string): string {
	// Skip HTML comments (`<!-- ... -->`) so comment delimiters aren't rewritten as arrows.
	if (line.includes("<!--")) return line;

	// Upgrade labeled ASCII arrows (`--label-->`, `<--label-->`, `<--label--`) while preserving column width.
	let out = line.replace(
		/(^|\s)(<)?(--+)([^\s<>][^<>\n]{0,40}?)(--+)(>)?(?=\s|$)/g,
		(full, lead: string, leftTip: string | undefined, leftBar: string, label: string, rightBar: string, rightTip: string | undefined) => {
			if (!leftTip && !rightTip) return full;
			const l = leftTip ? "←" : "";
			const r = rightTip ? "→" : "";
			return `${lead}${l}${"─".repeat(leftBar.length)}${label}${"─".repeat(rightBar.length)}${r}`;
		},
	);

	// Upgrade Unicode-dash arrow tips (`─>`, `──>`, `─label─>`, `<─`, `<──`) while preserving column width.
	out = out.replace(/(?<=─)>/g, "→").replace(/<(?=─)/g, "←");

	const hasRightBorder = /[|│║]\s*$/.test(out);
	// Preserve width when the line ends with a vertical border; otherwise emit compact arrows.
	return out.replace(/(^|\s)(<-->|-->|<--|->|<-|<->)(?=\s|$)/g, (_full, lead: string, arrow: string) => {
		if (hasRightBorder) {
			if (arrow === "->") return `${lead}─→`;
			if (arrow === "<-") return `${lead}←─`;
			if (arrow === "-->") return `${lead}──→`;
			if (arrow === "<--") return `${lead}←──`;
			if (arrow === "<->") return `${lead}←─→`;
			if (arrow === "<-->") return `${lead}←──→`;
		}
		if (arrow === "->" || arrow === "-->") return `${lead}→`;
		if (arrow === "<-" || arrow === "<--") return `${lead}←`;
		return `${lead}↔`;
	});
}

export function upgradeDiagramLines(rawLines: string[]): string[] {
	const grid = rawLines.map((line) => Array.from(line));

	const get = (r: number, c: number): string | undefined => (r >= 0 && r < grid.length ? grid[r][c] : undefined);

	// Pass 1: convert structural ASCII boxes, tree branches, pipes, and vertical arrows
	// using the original grid so neighbor checks remain exact.
	const out = rawLines.map((line, r) => {
		const chars = grid[r];
		const next = [...chars];
		const isAsciiBoxLine = /\+[-=]{2,}\+/.test(line);

		for (let c = 0; c < chars.length; c++) {
			const ch = chars[c];
			const left = get(r, c - 1);
			const right = get(r, c + 1);
			const up = get(r - 1, c);
			const down = get(r + 1, c);

			if (ch === "+" && (isHorizontalNeighbor(left) || isHorizontalNeighbor(right) || isVerticalNeighbor(up) || isVerticalNeighbor(down))) {
				const hLeft = left === "-" || left === "─" || left === "=" || left === "═";
				const hRight = right === "-" || right === "─" || right === "=" || right === "═";
				const vUp = isVerticalNeighbor(up);
				const vDown = hasVerticalConnectorInNeighborLine(rawLines, r + 1, c, "down");
				if (hLeft || hRight) {
					next[c] = junctionChar(vUp, vDown, hLeft, hRight);
					continue;
				}
			}

			if (ch === "-" && (isAsciiBoxLine || ((left === "+" || left === "|" || left === "├" || left === "└" || left === "`" || left === "\\" || next[c - 1] === "─" || next[c - 1] === "├" || next[c - 1] === "└" || next[c - 1] === "┌" || next[c - 1] === "┬" || next[c - 1] === "┴" || next[c - 1] === "┼") && (right === "-" || right === "+" || right === " ")))) {
				// Avoid touching CLI flags like ` -f` or negative numbers / hyphenated words.
				if (isAsciiBoxLine) {
					next[c] = "─";
					continue;
				}
				const prevNext = c > 0 ? next[c - 1] : undefined;
				if (prevNext === "├" || prevNext === "└" || prevNext === "─") {
					next[c] = "─";
					continue;
				}
			}

			if (ch === "_" && c > 0 && (next[c - 1] === "└" || next[c - 1] === "─") && (right === "_" || right === " " || right === undefined)) {
				next[c] = "─";
				continue;
			}

			if ((ch === "`" || ch === "\\") && isLineLeadingConnector(line, c) && (right === "-" || right === "_")) {
				next[c] = "└";
				continue;
			}

			if (ch === "|") {
				// Skip `||` operators.
				if (left === "|" || right === "|") continue;
				const leading = isLineLeadingConnector(line, c);
				const vUp = hasVerticalConnectorInNeighborLine(rawLines, r - 1, c, "up");
				const vDown = hasVerticalConnectorInNeighborLine(rawLines, r + 1, c, "down");

				if (right === "-" && chars[c + 2] === "-") {
					next[c] = vDown ? "├" : "└";
					continue;
				}
				if (right === "_" && chars[c + 2] === "_") {
					next[c] = "└";
					continue;
				}
				if (leading || vUp || vDown) {
					next[c] = "│";
					continue;
				}
			}

			if ((ch === "v" || ch === "V") && (c === 0 || left === " ") && (c + 1 === chars.length || right === " ") && isVerticalNeighbor(up)) {
				next[c] = "▼";
				continue;
			}

			if (ch === "^" && (c === 0 || left === " ") && (c + 1 === chars.length || right === " ") && isVerticalNeighbor(down)) {
				next[c] = "▲";
				continue;
			}
		}

		// Second quick pass for ASCII boxes: turn `=` horizontal borders between `+` junctions into `═`
		// and ensure any trailing `-` right before a box corner becomes `─`.
		if (isAsciiBoxLine) {
			for (let c = 0; c < next.length; c++) {
				if (next[c] === "=") next[c] = "─";
			}
		}

		return next.join("");
	});

	// Pass 2: upgrade spaced horizontal arrows (`->`, `-->`, `<-`, `<->`, etc.).
	return out.map(replaceAsciiArrows);
}

function colorizeDiagramLine(line: string, theme: ThemeLike | undefined): string {
	if (!theme) return line;
	let result = "";
	let currentKind: "border" | "edge" | "text" | null = null;
	let buf = "";

	const flush = () => {
		if (!buf || !currentKind) return;
		if (currentKind === "border") result += theme.fg("borderMuted", buf);
		else if (currentKind === "edge") result += theme.fg("accent", buf);
		else result += theme.fg("text", buf);
		buf = "";
	};

	for (const ch of Array.from(line)) {
		const kind = ARROW_CHARS.has(ch) ? "edge" : BOX_CHARS.has(ch) ? "border" : "text";
		if (kind !== currentKind) {
			flush();
			currentKind = kind;
		}
		buf += ch;
	}
	flush();
	return result;
}

function fg(theme: ThemeLike | undefined, color: "borderMuted" | "accent" | "text", text: string): string {
	return theme ? theme.fg(color, text) : text;
}

function boldFg(theme: ThemeLike | undefined, color: "accent" | "text", text: string): string {
	if (!theme) return text;
	return theme.bold(theme.fg(color, text));
}

function wrapWords(text: string, maxWidth: number): string[] {
	if (maxWidth <= 0 || visibleWidth(text) <= maxWidth) return [text];
	const words = text.split(/\s+/).filter(Boolean);
	if (words.length === 0) return [""];

	const lines: string[] = [];
	let current = words[0];
	for (let i = 1; i < words.length; i++) {
		const candidate = `${current} ${words[i]}`;
		if (visibleWidth(candidate) <= maxWidth) {
			current = candidate;
		} else {
			lines.push(current);
			current = words[i];
		}
	}
	lines.push(current);
	return lines;
}

function renderDiagramBlock(
	lines: string[],
	style: DiagramStyle,
	availableWidth: number,
	theme: ThemeLike | undefined,
): string[] {
	const upgraded = upgradeDiagramLines(lines);
	const maxWidth = Math.max(0, ...upgraded.map((l) => visibleWidth(l)));
	const effectiveStyle: DiagramStyle = style === "box" && maxWidth + 4 > availableWidth ? "rail" : style;

	if (effectiveStyle === "plain") {
		return upgraded.map((l) => colorizeDiagramLine(l, theme));
	}

	if (effectiveStyle === "box") {
		const top = fg(theme, "borderMuted", `╭${"─".repeat(maxWidth + 2)}╮`);
		const bottom = fg(theme, "borderMuted", `╰${"─".repeat(maxWidth + 2)}╯`);
		const bar = fg(theme, "borderMuted", "│");
		const body = upgraded.map((line) => {
			const pad = " ".repeat(Math.max(0, maxWidth - visibleWidth(line)));
			return `${bar} ${colorizeDiagramLine(line + pad, theme)} ${bar}`;
		});
		return [top, ...body, bottom];
	}

	// Default: `rail`
	const rail = fg(theme, "borderMuted", "│ ");
	return upgraded.map((line) => `${rail}${colorizeDiagramLine(line, theme)}`);
}

function escapeTableCell(text: string): string {
	return text.replaceAll("|", "\\|");
}

function renderKvBlock(
	rows: KvRow[],
	style: KvStyle,
	availableWidth: number,
	theme: ThemeLike | undefined,
): string {
	if (style === "table") {
		const header = "| Key | Description |\n| --- | --- |";
		const body = rows.map((r) => `| **${escapeTableCell(r.key)}** | ${escapeTableCell(r.desc)} |`).join("\n");
		return `${header}\n${body}\n`;
	}

	const keyWidth = Math.max(...rows.map((r) => visibleWidth(r.key)));
	const maxDescWidth = Math.max(...rows.map((r) => visibleWidth(r.desc)));

	const boxOverhead = keyWidth + 7; // "│ " + key + " │ " + desc + " │"
	const railOverhead = keyWidth + 5; // "│ " + key + " │ " + desc
	const effectiveStyle: Exclude<KvStyle, "table"> =
		style === "box" && availableWidth - boxOverhead >= 12 ? "box" : "grid";

	const bar = fg(theme, "borderMuted", "│");

	if (effectiveStyle === "box") {
		const descWidth = Math.min(maxDescWidth, Math.max(12, availableWidth - boxOverhead));
		const top = fg(theme, "borderMuted", `╭${"─".repeat(keyWidth + 2)}┬${"─".repeat(descWidth + 2)}╮`);
		const bottom = fg(theme, "borderMuted", `╰${"─".repeat(keyWidth + 2)}┴${"─".repeat(descWidth + 2)}╯`);
		const out: string[] = [top];
		for (const row of rows) {
			const wrapped = wrapWords(row.desc, descWidth);
			wrapped.forEach((part, idx) => {
				const keyText = idx === 0 ? row.key : "";
				const keyPad = " ".repeat(Math.max(0, keyWidth - visibleWidth(keyText)));
				const descPad = " ".repeat(Math.max(0, descWidth - visibleWidth(part)));
				const keyCol = idx === 0 ? `${boldFg(theme, "accent", keyText)}${fg(theme, "text", keyPad)}` : fg(theme, "text", keyPad);
				const descCol = fg(theme, "text", part + descPad);
				out.push(`${bar} ${keyCol} ${bar} ${descCol} ${bar}`);
			});
		}
		out.push(bottom);
		return emitLines(out, "\n");
	}

	// Default: headerless aligned `grid`
	const wrapWidth = availableWidth - railOverhead >= 12 ? availableWidth - railOverhead : maxDescWidth;
	const out: string[] = [];
	for (const row of rows) {
		const wrapped = wrapWords(row.desc, wrapWidth);
		wrapped.forEach((part, idx) => {
			const keyText = idx === 0 ? row.key : "";
			const keyPad = " ".repeat(Math.max(0, keyWidth - visibleWidth(keyText)));
			const keyCol = idx === 0 ? `${boldFg(theme, "accent", keyText)}${fg(theme, "text", keyPad)}` : fg(theme, "text", keyPad);
			const descCol = fg(theme, "text", part);
			out.push(`${bar} ${keyCol} ${bar} ${descCol}`);
		});
	}
	return emitLines(out, "\n");
}

function transformUntaggedCodeToken(
	token: Tokens.Code,
	cfg: PrettyBlocksConfig,
	availableWidth: number,
	theme: ThemeLike | undefined,
): string {
	if (!isClosedUntaggedFence(token)) return token.raw;

	const rawLines = token.text.split(/\r?\n/);
	const lines = stripCommonIndent(trimBlankEdges(rawLines));
	if (lines.length === 0) return token.raw;

	const trailingNewlines = token.raw.match(/\n*$/)?.[0] ?? "\n";

	if (isDiagramBlock(lines)) {
		const rendered = renderDiagramBlock(lines, cfg.diagramStyle, availableWidth, theme);
		return emitLines(rendered, trailingNewlines);
	}

	const kvRows = parseKvBlock(lines);
	if (kvRows) {
		const rendered = renderKvBlock(kvRows, cfg.kvStyle, availableWidth, theme);
		if (cfg.kvStyle === "table") {
			return `${rendered}${trailingNewlines.length >= 2 ? "\n" : ""}`;
		}
		return trailingNewlines.length >= 2 ? `${rendered}\n` : rendered;
	}

	return token.raw;
}

export function transformMarkdown(
	markdown: string,
	cfg: PrettyBlocksConfig,
	availableWidth: number,
	theme: ThemeLike | undefined,
): string {
	if (!cfg.enabled) return markdown;
	if (!markdown.includes("```") && !markdown.includes("~~~")) return markdown;

	return markdownParser
		.lexer(markdown)
		.map((token: Token) => {
			if (token.type !== "code") return token.raw;
			return transformUntaggedCodeToken(token as Tokens.Code, cfg, availableWidth, theme);
		})
		.join("");
}

function formatStatus(cfg: PrettyBlocksConfig): string {
	return `pretty-blocks: ${cfg.enabled ? "on" : "off"} | style=${cfg.diagramStyle} | kv=${cfg.kvStyle}`;
}

export default function prettyBlocksExtension(pi: ExtensionAPI): void {
	const cfg = loadConfig();
	let currentUi: ExtensionUIContext | undefined;

	pi.on("session_start", (_event, ctx) => {
		currentUi = ctx.ui;
	});

	pi.on("session_shutdown", () => {
		currentUi = undefined;
	});

	pi.registerMarkdownTransformer(
		(markdown, context) => {
			if (!cfg.enabled) return markdown;
			if (context.messageType !== "assistant" && context.messageType !== "summary") return markdown;
			const theme = currentUi?.theme;
			return transformMarkdown(markdown, cfg, context.availableWidth, theme);
		},
		{ messageTypes: ["assistant", "summary"] },
	);

	pi.registerCommand("pretty-blocks", {
		description: "Configure untagged block rendering (on/off, style rail|box|plain, kv grid|box|table, save)",
		getArgumentCompletions: (prefix: string): AutocompleteItem[] | null => {
			const trimmed = prefix.trimStart();
			const parts = trimmed.split(/\s+/);
			const topCommands = ["on", "off", "style", "kv", "save", "status"];

			if (parts.length <= 1) {
				const q = (parts[0] ?? "").toLowerCase();
				const matches = topCommands.filter((c) => c.startsWith(q));
				return matches.length > 0 ? matches.map((value) => ({ value, label: value })) : null;
			}

			const sub = parts[0].toLowerCase();
			const q = (parts[1] ?? "").toLowerCase();
			const values = sub === "style" ? DIAGRAM_STYLES : sub === "kv" ? KV_STYLES : [];
			const matches = values.filter((v) => v.startsWith(q)).map((v) => `${sub} ${v}`);
			return matches.length > 0 ? matches.map((value) => ({ value, label: value })) : null;
		},
		handler: async (args, ctx) => {
			currentUi = ctx.ui;
			const [sub = "status", rawValue] = args.trim().split(/\s+/);
			const value = rawValue?.toLowerCase();

			switch (sub.toLowerCase()) {
				case "":
				case "status":
					ctx.ui.notify(formatStatus(cfg), "info");
					return;
				case "on":
					cfg.enabled = true;
					ctx.ui.notify("pretty-blocks: on (applies to new/redrawn messages)", "info");
					return;
				case "off":
					cfg.enabled = false;
					ctx.ui.notify("pretty-blocks: off (applies to new/redrawn messages)", "info");
					return;
				case "style":
					if (!value || !DIAGRAM_STYLES.includes(value as DiagramStyle)) {
						ctx.ui.notify("usage: /pretty-blocks style <rail|box|plain>", "warning");
						return;
					}
					cfg.diagramStyle = value as DiagramStyle;
					ctx.ui.notify(`pretty-blocks: diagram style set to ${cfg.diagramStyle}`, "info");
					return;
				case "kv":
					if (!value || !KV_STYLES.includes(value as KvStyle)) {
						ctx.ui.notify("usage: /pretty-blocks kv <grid|box|table>", "warning");
						return;
					}
					cfg.kvStyle = value as KvStyle;
					ctx.ui.notify(`pretty-blocks: kv style set to ${cfg.kvStyle}`, "info");
					return;
				case "save":
					try {
						saveConfig(cfg);
						ctx.ui.notify(`pretty-blocks: saved settings to ${configPath()}`, "info");
					} catch (err) {
						ctx.ui.notify(`pretty-blocks: save failed: ${err instanceof Error ? err.message : err}`, "error");
					}
					return;
				default:
					ctx.ui.notify("usage: /pretty-blocks [on|off|style rail|box|plain|kv grid|box|table|save|status]", "warning");
			}
		},
	});
}
