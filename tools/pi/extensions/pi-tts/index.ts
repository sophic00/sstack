/**
 * pi-tts — read the last assistant message aloud with a local TTS model.
 *
 * Shortcut: alt+r (configurable) speaks the most recent assistant
 * message; pressing it again while it is speaking stops playback.
 *
 * Speech comes from gradium/phonon-40m-en running locally through the `ptts`
 * runtime (Python, provided on demand by `uv`). The model lives in ONE shared
 * background server per user, reachable over a Unix socket, so extra pi
 * sessions and subagents cost nothing: they only connect. The server exits by
 * itself after a period with no clients.
 *
 * Config: <agent-dir>/pi-tts.json (see README.md next to this file).
 */

import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { connect, type Socket } from "node:net";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { AutocompleteItem } from "@earendil-works/pi-tui";

type Config = {
	/** Key that speaks / stops. Default "alt+r" (ctrl+shift+<letter> is not
	 * distinguishable from ctrl+<letter> in most terminals). */
	shortcut: string;
	/** Extra key that only stops playback. Default "alt+x". */
	stopShortcut: string;
	/** HF repo or local path for the model. */
	model: string;
	lang: string;
	quant: string;
	/** Voice name or catalog id; "" uses the checkpoint's own voice. */
	voice: string;
	/** Playback rate: 1 = normal, 1.25 = a quarter faster, 0.5..4. */
	speed: number;
	/** Speak new replies automatically when a run settles. */
	auto: boolean;
	/** Start the shared server at session start (interactive sessions only). */
	warm: boolean;
	/** Stop after this many characters (0 = whole message). */
	maxChars: number;
	/** Say "code block" where fenced code is skipped. */
	announceCode: boolean;
	/** Command used to run speak.py (default: uv). */
	python: string;
	/** Minutes without clients before the shared server exits (0 = never). */
	idleMinutes: number;
	/** CPU threads for synthesis. 1 is ~7x realtime and keeps RSS flat at ~170 MB. */
	threads: number;
};

const DEFAULTS: Config = {
	shortcut: "alt+r",
	stopShortcut: "alt+x",
	model: "hf://gradium/phonon-40m-en",
	lang: "en",
	quant: "q8_0",
	voice: "",
	speed: 1,
	auto: false,
	warm: true,
	maxChars: 0,
	announceCode: false,
	python: "uv",
	idleMinutes: 10,
	threads: 1,
};

function primaryConfigPath(): string {
	return join(getAgentDir(), "pi-tts.json");
}

function loadConfig(): Config {
	const cfg: Config = { ...DEFAULTS };

	// 1. JSON config file (agent-dir takes precedence over ~/.pi-tts.json)
	for (const file of [primaryConfigPath(), join(homedir(), ".pi-tts.json")]) {
		try {
			if (!existsSync(file)) continue;
			const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<Config>;
			for (const [key, value] of Object.entries(raw)) {
				if (value !== undefined && value !== null && key in DEFAULTS) {
					(cfg as Record<string, unknown>)[key] = value;
				}
			}
			break;
		} catch (err) {
			console.warn(`pi-tts: could not read ${file}: ${err instanceof Error ? err.message : err}`);
		}
	}

	// 2. Environment variables always override config files
	const env = process.env;
	if (env.PI_TTS_MODEL) cfg.model = env.PI_TTS_MODEL;
	if (env.PI_TTS_LANG) cfg.lang = env.PI_TTS_LANG;
	if (env.PI_TTS_QUANT) cfg.quant = env.PI_TTS_QUANT;
	if (env.PI_TTS_VOICE !== undefined) cfg.voice = env.PI_TTS_VOICE;
	if (env.PI_TTS_SPEED) {
		const speed = Number(env.PI_TTS_SPEED);
		if (Number.isFinite(speed) && speed >= 0.5 && speed <= 4) cfg.speed = speed;
	}
	if (env.PI_TTS_SHORTCUT) cfg.shortcut = env.PI_TTS_SHORTCUT;
	if (env.PI_TTS_STOP_SHORTCUT !== undefined) cfg.stopShortcut = env.PI_TTS_STOP_SHORTCUT;
	if (env.PI_TTS_AUTO !== undefined) cfg.auto = /^(1|true|yes|on)$/i.test(env.PI_TTS_AUTO);
	if (env.PI_TTS_WARM !== undefined) cfg.warm = /^(1|true|yes|on)$/i.test(env.PI_TTS_WARM);
	if (env.PI_TTS_PYTHON) cfg.python = env.PI_TTS_PYTHON;
	if (env.PI_TTS_IDLE_MINUTES !== undefined) {
		const mins = Number(env.PI_TTS_IDLE_MINUTES);
		if (Number.isFinite(mins) && mins >= 0) cfg.idleMinutes = mins;
	}
	if (env.PI_TTS_THREADS !== undefined) {
		const threads = Number(env.PI_TTS_THREADS);
		if (Number.isFinite(threads) && threads >= 1) cfg.threads = Math.round(threads);
	}

	return cfg;
}

function saveUserPrefs(cfg: Config, auto: boolean): string {
	const file = primaryConfigPath();
	mkdirSync(dirname(file), { recursive: true });
	let existing: Record<string, unknown> = {};
	if (existsSync(file)) {
		try {
			const parsed = JSON.parse(readFileSync(file, "utf8"));
			if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
				existing = parsed as Record<string, unknown>;
			}
		} catch {
			existing = {};
		}
	}
	const updated: Record<string, unknown> = {
		...existing,
		speed: cfg.speed,
		auto,
	};
	if (cfg.voice) updated.voice = cfg.voice;
	else delete updated.voice;
	writeFileSync(file, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
	return file;
}

/* ------------------------------------------------------------------ */
/* Session transcript -> plain speech                                   */
/* ------------------------------------------------------------------ */

type ContentBlock = { type?: string; text?: string };
type AgentMsg = { role?: string; content?: unknown };

function textOf(message: AgentMsg): string {
	const content = message.content;
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return (content as ContentBlock[])
		.filter((block) => block?.type === "text" && typeof block.text === "string")
		.map((block) => block.text as string)
		.join("\n\n")
		.trim();
}

/** Most recent assistant message that actually contains prose. */
function lastAssistantText(ctx: ExtensionContext): string {
	const branch = ctx.sessionManager.getBranch();
	for (let i = branch.length - 1; i >= 0; i--) {
		const entry = branch[i] as { type?: string; message?: AgentMsg };
		if (entry.type !== "message" || entry.message?.role !== "assistant") continue;
		const text = textOf(entry.message);
		if (text) return text;
	}
	return "";
}

const PH = "\u0000";
const GENERIC_FILENAMES = new Set([
	"index.ts",
	"index.js",
	"index.tsx",
	"index.jsx",
	"main.ts",
	"main.py",
	"main.go",
	"main.rs",
	"mod.rs",
	"init.py",
	"__init__.py",
	"skill.md",
	"readme.md",
	"agents.md",
	"claude.md",
	"package.json",
	"settings.json",
]);

function shortenPathForSpeech(rawPath: string): string {
	// Strip trailing :line or :line:col ranges for cleaner speech
	const withoutLines = rawPath.replace(/:\d+(?:[-:]\d+)?$/, "");
	const parts = withoutLines.replace(/\/+$/, "").split("/").filter(Boolean);
	if (parts.length <= 2) return withoutLines;
	const last = parts[parts.length - 1];
	const prev = parts[parts.length - 2];
	if (GENERIC_FILENAMES.has(last.toLowerCase()) && prev) {
		return `${prev} ${last}`;
	}
	return last;
}

const TABLE_SEP_RE = /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)+\|?[ \t]*$/;
const BOX_DRAWING_RE = /[\u2500-\u257F]/;

function isLikelyTableRow(line: string): boolean {
	const trimmed = line.trim();
	if (!trimmed.includes("|")) return false;
	if (TABLE_SEP_RE.test(trimmed)) return true;
	if (trimmed.startsWith("|") && trimmed.endsWith("|")) return true;
	// At least 2 pipe separators (3+ cells) not inside inline code
	const pipes = (trimmed.match(/\|/g) ?? []).length;
	return pipes >= 2;
}

/** Strip fenced code blocks properly (supporting arbitrary fence length >= 3). */
function stripFencedCode(lines: string[], announceCode: boolean): string[] {
	const out: string[] = [];
	let fenceChar = "";
	let fenceLen = 0;

	for (const line of lines) {
		if (!fenceChar) {
			const open = line.match(/^\s{0,3}(`{3,}|~{3,})/);
			if (open) {
				fenceChar = open[1][0];
				fenceLen = open[1].length;
				if (announceCode) out.push("code block.");
				continue;
			}
			out.push(line);
		} else {
			const closeRe = new RegExp(`^\\s{0,3}${fenceChar}{${fenceLen},}\\s*$`);
			if (closeRe.test(line)) {
				fenceChar = "";
				fenceLen = 0;
			}
		}
	}
	return out;
}

/** Convert actual markdown tables (not inline `a | b` pipes) into readable clauses. */
function convertMarkdownTables(lines: string[]): string[] {
	// Identify indices that belong to real markdown tables (contiguous pipe-table runs
	// that contain a separator row or leading/trailing pipe framing).
	const inTable = new Array<boolean>(lines.length).fill(false);
	for (let i = 0; i < lines.length; i++) {
		if (TABLE_SEP_RE.test(lines[i])) {
			inTable[i] = true;
			// Mark contiguous table rows above and below
			for (let j = i - 1; j >= 0 && isLikelyTableRow(lines[j]); j--) inTable[j] = true;
			for (let j = i + 1; j < lines.length && isLikelyTableRow(lines[j]); j++) inTable[j] = true;
		}
	}

	const out: string[] = [];
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (!inTable[i]) {
			out.push(line);
			continue;
		}
		if (TABLE_SEP_RE.test(line)) continue;
		const cells = line
			.split("|")
			.map((cell) => cell.trim())
			.filter(Boolean);
		if (cells.length > 0) out.push(`${cells.join(", ")}.`);
	}
	return out;
}

/** Markdown -> something worth listening to. */
export function toSpeakable(markdown: string, announceCode: boolean): string {
	const keep: string[] = [];
	const stash = (value: string) => {
		keep.push(value);
		return `${PH}${keep.length - 1}${PH}`;
	};

	const rawLines = markdown.replace(/\r\n?/g, "\n").split("\n");
	const noCodeLines = stripFencedCode(rawLines, announceCode);

	// Drop pure box-drawing lines (ASCII/Unicode tables, TUI frames, dividers)
	const filteredLines = noCodeLines
		.filter((line) => {
			const trimmed = line.trim();
			if (!trimmed) return true;
			// Lines that are mostly box-drawing or progress-bar punctuation
			const boxCount = (trimmed.match(/[\u2500-\u257F\u2580-\u259F═║╔╗╚╝╠╣╦╩╬─│┌┐└┘├┤┬┴┼╭╮╰╯]/g) ?? []).length;
			if (boxCount >= 4 && boxCount / trimmed.length > 0.35) return false;
			return true;
		})
		.map((line) => {
			// If a Unicode box-bordered table row contains real text cells separated by │, extract cells
			if (BOX_DRAWING_RE.test(line) && line.includes("│")) {
				const cells = line
					.split("│")
					.map((c) => c.trim())
					.filter(Boolean);
				return cells.length > 0 ? `${cells.join(", ")}.` : "";
			}
			return line;
		});

	let text = convertMarkdownTables(filteredLines).join("\n");

	// Inline code: shorten long filesystem paths before stashing so emphasis doesn't eat `snake_case`.
	text = text.replace(/`([^`\n]+)`/g, (_m, code: string) => {
		const trimmed = code.trim();
		const shortened = trimmed.replace(/(?:~\/|\/(?:home|Users|tmp|usr|etc|var|opt)\/)[^\s`"')]+/g, (p) =>
			shortenPathForSpeech(p),
		);
		return stash(shortened);
	});

	// Links and images: keep the label, drop the URL.
	text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt: string) => stash(alt));
	text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, (_m, label: string) => stash(label));
	text = text.replace(/https?:\/\/[^\s)>\]]+/g, " link ");
	text = text.replace(/<\/?[a-zA-Z][^>]*>/g, " ");

	// Long filesystem paths in plain prose.
	text = text.replace(/(?:~\/|\/(?:home|Users|tmp|usr|etc|var|opt)\/)[^\s`"'),;]+/g, (p) =>
		shortenPathForSpeech(p),
	);

	// ASCII/Unicode progress bars like [######....] or [████░░░░]
	text = text.replace(/\[[#█▓▒░.=_-]{4,}\]/g, " ");
	text = text.replace(/[█▓▒░]{3,}/g, " ");

	// Block structure.
	text = text.replace(/^\s{0,3}#{1,6}\s+/gm, "");
	text = text.replace(/^\s*>\s?/gm, "");
	text = text.replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?/gm, "");
	text = text.replace(/^\s*([-*_])(?:\s*\1){2,}\s*$/gm, " ");

	// Emphasis markers.
	text = text.replace(/(\*\*\*|___)(.+?)\1/g, "$2");
	text = text.replace(/(\*\*|__)(.+?)\1/g, "$2");
	text = text.replace(/(?<![\w*])\*([^*\n]+)\*(?![\w*])/g, "$1");
	text = text.replace(/(?<![\w_])_([^_\n]+)_(?![\w_])/g, "$1");
	text = text.replace(/~~(.+?)~~/g, "$1");

	// Backfill stashed spans.
	text = text.replace(new RegExp(`${PH}(\\d+)${PH}`, "g"), (_m, i: string) => keep[Number(i)] ?? "");

	// Normalize typographic symbols and strip decorative emojis / TUI badges.
	text = text
		.replace(/\s*(?:→|=>|->)\s*/g, " to ")
		.replace(/\s*(?:←|<-)\s*/g, " from ")
		.replace(/\s*·\s*/g, ", ")
		.replace(/\s*[—–]\s*/g, ", ")
		.replace(/[\u2500-\u257F\u2580-\u259F]/g, " ")
		.replace(/[●✓✗⊘▸▪▫•◆◇▲▼↑↓←→↔🔊📋✅❌⚠⏱]/g, " ")
		.replace(/\p{Extended_Pictographic}/gu, " ");

	return text
		.replace(/[ \t]+/g, " ")
		.replace(/[ \t]*\n[ \t]*/g, "\n")
		.replace(/\n{2,}/g, "\n")
		.trim();
}

/* ------------------------------------------------------------------ */
/* Shared server client                                                */
/* ------------------------------------------------------------------ */

type ServerEvent = {
	event: string;
	id?: string;
	message?: string;
	voices?: string[];
	model?: string;
	loaded?: boolean;
	speaking?: string | null;
	clients?: number;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function runtimePaths() {
	const base = process.env.XDG_RUNTIME_DIR || (process.platform === "win32" ? homedir() : "/tmp");
	const uid = typeof process.getuid === "function" ? process.getuid() : "user";
	const dir = join(base, `pi-tts-${uid}`);
	return { dir, socket: process.env.PI_TTS_SOCKET || join(dir, "speak.sock"), log: join(dir, "server.log") };
}

class TtsClient {
	private socket: Socket | null = null;
	private buffer = "";
	private connecting: Promise<boolean> | null = null;
	private prefix = randomUUID().slice(0, 8);
	private seq = 0;
	private currentId: string | null = null;
	private lastError: string | null = null;
	private cachedVoices: string[] = [];

	constructor(
		private readonly cfg: Config,
		private readonly script: string,
		private readonly onEvent: (event: ServerEvent, isOwn: boolean) => void,
	) {}

	get paths() {
		return runtimePaths();
	}

	get connected(): boolean {
		return this.socket !== null;
	}

	get speaking(): boolean {
		return this.currentId !== null;
	}

	get voicesCache(): string[] {
		return this.cachedVoices;
	}

	private attach(socket: Socket): void {
		this.socket = socket;
		this.buffer = "";
		socket.setEncoding("utf8");
		socket.on("data", (data: string) => this.ingest(data));
		socket.on("error", () => this.detach());
		socket.on("close", () => this.detach());
	}

	private detach(): void {
		if (!this.socket) return;
		this.socket.removeAllListeners();
		try {
			this.socket.destroy();
		} catch {
			/* already gone */
		}
		this.socket = null;
		this.currentId = null;
	}

	private ingest(data: string): void {
		this.buffer += data;
		let index = this.buffer.indexOf("\n");
		while (index !== -1) {
			const line = this.buffer.slice(0, index).trim();
			this.buffer = this.buffer.slice(index + 1);
			if (line) {
				try {
					const event = JSON.parse(line) as ServerEvent;
					if (Array.isArray(event.voices) && event.voices.length > 0) {
						this.cachedVoices = event.voices;
					}
					const isOwn = event.id !== undefined ? event.id === this.currentId : true;
					if (
						(event.event === "done" || event.event === "stopped" || event.event === "preempted") &&
						event.id === this.currentId
					) {
						this.currentId = null;
					}
					this.onEvent(event, isOwn);
				} catch {
					/* not protocol traffic */
				}
			}
			index = this.buffer.indexOf("\n");
		}
	}

	private tryConnect(): Promise<Socket | null> {
		return new Promise((resolve) => {
			const socket = connect(this.paths.socket);
			let settled = false;
			const finish = (result: Socket | null) => {
				if (settled) return;
				settled = true;
				socket.removeAllListeners();
				if (!result) socket.destroy();
				resolve(result);
			};
			socket.once("connect", () => finish(socket));
			socket.once("error", () => finish(null));
			setTimeout(() => finish(null), 400);
		});
	}

	/** Start the shared server if nobody is listening. */
	private spawnServer(): void {
		const { dir, log } = runtimePaths();
		mkdirSync(dir, { recursive: true });
		// `uv run --script` provisions the inline dependencies; anything else is
		// expected to be a Python interpreter that already has `ptts` installed.
		const args =
			basename(this.cfg.python) === "uv" ? ["run", "--quiet", "--script", this.script] : [this.script];
		let fd: number | undefined;
		try {
			fd = openSync(log, "a");
		} catch {
			fd = undefined;
		}
		try {
			const child = spawn(this.cfg.python, args, {
				detached: true,
				stdio: ["ignore", "ignore", fd ?? "ignore"],
				env: {
					...process.env,
					// Set before Python starts so speak.py avoids os.execv re-exec on every cold launch.
					MALLOC_ARENA_MAX: process.env.MALLOC_ARENA_MAX ?? "1",
					PI_TTS_MODEL: this.cfg.model,
					PI_TTS_LANG: this.cfg.lang,
					PI_TTS_QUANT: this.cfg.quant,
					PI_TTS_VOICE: this.cfg.voice,
					PI_TTS_SPEED: String(this.cfg.speed),
					PI_TTS_IDLE: String(Math.max(0, Math.round(this.cfg.idleMinutes * 60))),
					PI_TTS_THREADS: String(Math.max(1, this.cfg.threads)),
				},
			});
			child.unref();
		} catch (err) {
			this.lastError = `could not start the tts server: ${err instanceof Error ? err.message : err}`;
		} finally {
			if (fd !== undefined) {
				try {
					closeSync(fd);
				} catch {
					/* ignore */
				}
			}
		}
	}

	private tailLog(lines = 6): string {
		try {
			const text = readFileSync(runtimePaths().log, "utf8").trimEnd().split("\n");
			return text.slice(-lines).join("\n");
		} catch {
			return "";
		}
	}

	async connect(): Promise<boolean> {
		if (this.socket) return true;
		if (this.connecting) return this.connecting;
		this.connecting = (async () => {
			let socket = await this.tryConnect();
			if (!socket) {
				this.spawnServer();
				// uv may need a moment to provision the environment the first time.
				for (let attempt = 0; attempt < 120 && !socket; attempt++) {
					await sleep(100);
					socket = await this.tryConnect();
				}
			}
			if (!socket) {
				const log = this.tailLog();
				this.onEvent(
					{
						event: "error",
						message: this.lastError ?? `tts server did not start (see ${runtimePaths().log})${log ? `\n${log}` : ""}`,
					},
					true,
				);
				return false;
			}
			this.attach(socket);
			return true;
		})();
		try {
			return await this.connecting;
		} finally {
			this.connecting = null;
		}
	}

	private send(payload: Record<string, unknown>): void {
		if (!this.socket) return;
		try {
			this.socket.write(`${JSON.stringify(payload)}\n`);
		} catch {
			this.detach();
		}
	}

	async speak(text: string, speed = this.cfg.speed): Promise<void> {
		if (!(await this.connect())) return;
		this.currentId = `${this.prefix}-${++this.seq}`;
		this.send({ cmd: "speak", id: this.currentId, text, voice: this.cfg.voice || undefined, speed });
	}

	stop(): void {
		if (!this.socket) return;
		this.send({ cmd: "stop", id: this.currentId ?? `${this.prefix}-stop` });
		this.currentId = null;
	}

	async voices(): Promise<void> {
		if (!(await this.connect())) return;
		this.send({ cmd: "voices" });
	}

	async status(): Promise<void> {
		if (!(await this.connect())) return;
		this.send({ cmd: "status" });
	}

	async restart(): Promise<boolean> {
		if (!this.socket) {
			const existing = await this.tryConnect();
			if (existing) this.attach(existing);
		}
		if (this.socket) {
			this.send({ cmd: "shutdown" });
			this.detach();
			// Wait briefly for the old process to unlink the socket.
			for (let i = 0; i < 20; i++) {
				if (!existsSync(this.paths.socket)) break;
				await sleep(100);
			}
		}
		return await this.connect();
	}

	disconnect(): void {
		this.detach();
	}
}

/* ------------------------------------------------------------------ */
/* Extension                                                           */
/* ------------------------------------------------------------------ */

const TTS_SUBCOMMANDS: AutocompleteItem[] = [
	{ value: "last", label: "last", description: "Speak the last assistant message" },
	{ value: "stop", label: "stop", description: "Stop playback" },
	{ value: "auto", label: "auto [on|off]", description: "Toggle reading new replies automatically" },
	{ value: "voice", label: "voice <name>", description: "Switch voice for this session (default resets)" },
	{ value: "voices", label: "voices", description: "List available voices" },
	{ value: "speed", label: "speed <0.5–4>", description: "Set speaking rate (e.g. 1.25)" },
	{ value: "say", label: "say <text>", description: "Speak arbitrary text" },
	{ value: "status", label: "status", description: "Show shared TTS server status" },
	{ value: "save", label: "save", description: "Persist voice, speed, and auto to pi-tts.json" },
	{ value: "restart", label: "restart", description: "Restart the shared TTS server" },
];

export default function (pi: ExtensionAPI) {
	const cfg = loadConfig();
	const script = join(dirname(fileURLToPath(import.meta.url)), "speak.py");
	let ui: ExtensionContext["ui"] | undefined;
	let auto = cfg.auto;
	let lastSpokenKey = "";
	let voicesClearTimer: ReturnType<typeof setTimeout> | undefined;

	const status = (text: string | undefined) => {
		try {
			ui?.setStatus("pi-tts", text);
		} catch {
			/* status is cosmetic */
		}
	};

	const client = new TtsClient(cfg, script, (event, isOwn) => {
		switch (event.event) {
			case "hello":
				break;
			case "loading":
				if (isOwn) status("🔊 loading model…");
				break;
			case "ready":
				if (!client.speaking) status(undefined);
				break;
			case "start":
				if (isOwn) status("🔊 speaking");
				break;
			case "done":
			case "stopped":
			case "preempted":
				if (isOwn) status(undefined);
				break;
			case "voices": {
				const names = event.voices ?? [];
				const columns = 4;
				const width = Math.max(...names.map((n) => n.length), 8) + 2;
				const lines: string[] = [`pi-tts · ${names.length} voices · /tts voice <name>`];
				for (let i = 0; i < names.length; i += columns) {
					lines.push(names.slice(i, i + columns).map((n) => n.padEnd(width)).join("").trimEnd());
				}
				if (voicesClearTimer) {
					clearTimeout(voicesClearTimer);
					voicesClearTimer = undefined;
				}
				ui?.setWidget("pi-tts-voices", lines);
				voicesClearTimer = setTimeout(() => {
					voicesClearTimer = undefined;
					ui?.setWidget("pi-tts-voices", undefined);
				}, 12_000);
				voicesClearTimer.unref?.();
				break;
			}
			case "status":
				ui?.notify(
					`pi-tts: ${event.loaded ? "model loaded" : "model loading"} · ${event.clients ?? 0} client(s) · ` +
						`${event.speaking ? "speaking" : "idle"} · ${cfg.model} · voice ${cfg.voice || "(default)"} · ${cfg.speed}x · auto:${auto ? "on" : "off"}`,
					"info",
				);
				break;
			case "error":
				if (isOwn) {
					status(undefined);
					ui?.notify(`pi-tts: ${event.message ?? "unknown error"}`, "error");
				}
				break;
		}
	});

	// Allow notify.ts (or other extensions) to synchronously query TTS state regardless of load order.
	pi.events.on("pi-tts:query", (data: unknown) => {
		if (data && typeof data === "object") {
			const state = data as { auto?: boolean; speaking?: boolean };
			state.auto = auto;
			state.speaking = client.speaking;
		}
	});

	const speakLast = async (ctx: ExtensionContext): Promise<void> => {
		ui = ctx.ui;
		const markdown = lastAssistantText(ctx);
		if (!markdown) {
			ctx.ui.notify("pi-tts: no assistant message to read yet", "info");
			return;
		}
		let speech = toSpeakable(markdown, cfg.announceCode);
		if (cfg.maxChars > 0 && speech.length > cfg.maxChars) {
			speech = `${speech.slice(0, cfg.maxChars)}…`;
		}
		if (!speech) {
			ctx.ui.notify("pi-tts: nothing speakable in the last message", "info");
			return;
		}
		await client.speak(speech);
	};

	const toggle = async (ctx: ExtensionContext): Promise<void> => {
		ui = ctx.ui;
		if (client.speaking) {
			client.stop();
			status(undefined);
			return;
		}
		await speakLast(ctx);
	};

	pi.registerShortcut(cfg.shortcut as Parameters<ExtensionAPI["registerShortcut"]>[0], {
		description: "Read the last assistant message aloud",
		handler: toggle,
	});
	if (cfg.stopShortcut) {
		pi.registerShortcut(cfg.stopShortcut as Parameters<ExtensionAPI["registerShortcut"]>[0], {
			description: "Stop pi-tts playback",
			handler: async (ctx) => {
				ui = ctx.ui;
				client.stop();
				status(undefined);
			},
		});
	}

	pi.registerCommand("tts", {
		description:
			"Text to speech: /tts [last|stop|auto on|off|voice <name>|voices|speed [x]|say <text>|status|save|restart]",
		getArgumentCompletions(prefix: string): AutocompleteItem[] | null {
			const trimmed = prefix.trimStart();
			const spaceIdx = trimmed.indexOf(" ");
			if (spaceIdx === -1) {
				const matches = TTS_SUBCOMMANDS.filter((s) => s.value.startsWith(trimmed.toLowerCase()));
				return matches.length > 0 ? matches : null;
			}
			const sub = trimmed.slice(0, spaceIdx).toLowerCase();
			const rest = trimmed.slice(spaceIdx + 1).trimStart().toLowerCase();
			if (sub === "auto") {
				const opts: AutocompleteItem[] = [
					{ value: "auto on", label: "on", description: "Auto-read every settled reply" },
					{ value: "auto off", label: "off", description: "Manual read only" },
				].filter((o) => o.label.startsWith(rest));
				return opts.length > 0 ? opts : null;
			}
			if (sub === "speed") {
				const presets = ["0.75", "1", "1.15", "1.25", "1.5", "1.75", "2", "reset"];
				const opts = presets
					.filter((p) => p.startsWith(rest))
					.map((p) => ({ value: `speed ${p}`, label: p === "reset" ? "reset (1x)" : `${p}x` }));
				return opts.length > 0 ? opts : null;
			}
			if (sub === "voice") {
				const all = ["default", ...client.voicesCache];
				const opts = all
					.filter((v) => v.toLowerCase().startsWith(rest))
					.slice(0, 20)
					.map((v) => ({
						value: `voice ${v}`,
						label: v,
						description: v === "default" ? "Reset to model default voice" : undefined,
					}));
				return opts.length > 0 ? opts : null;
			}
			return null;
		},
		handler: async (args, ctx) => {
			ui = ctx.ui;
			const [sub, ...rest] = args.trim().split(/\s+/).filter(Boolean);
			const value = rest.join(" ");
			switch (sub?.toLowerCase()) {
				case undefined:
				case "last":
				case "read":
					await speakLast(ctx);
					return;
				case "stop":
				case "quiet":
					client.stop();
					status(undefined);
					return;
				case "auto":
					if (value === "on") auto = true;
					else if (value === "off") auto = false;
					else auto = !auto;
					pi.events.emit("pi-tts:auto-changed", { auto });
					ctx.ui.notify(`pi-tts: auto-read ${auto ? "on" : "off"}`, "info");
					return;
				case "voices":
					await client.voices();
					return;
				case "say":
					if (!value) {
						ctx.ui.notify("usage: /tts say <text to speak>", "warning");
						return;
					}
					await client.speak(value);
					return;
				case "voice":
					if (!value) {
						ctx.ui.notify(`pi-tts: voice is ${cfg.voice || "(model default)"}`, "info");
						return;
					}
					cfg.voice = value === "default" ? "" : value;
					ctx.ui.notify(
						`pi-tts: voice ${cfg.voice || "(model default)"} for this session — /tts save to persist`,
						"info",
					);
					return;
				case "speed":
					if (!value) {
						ctx.ui.notify(`pi-tts: speed ${cfg.speed}x (0.5–4, e.g. /tts speed 1.25)`, "info");
						return;
					}
					if (value === "default" || value === "reset") {
						cfg.speed = 1;
					} else {
						const speed = Number(value.replace(/x$/i, ""));
						if (!Number.isFinite(speed) || speed < 0.5 || speed > 4) {
							ctx.ui.notify("pi-tts: speed must be a number between 0.5 and 4, e.g. /tts speed 1.25", "warning");
							return;
						}
						cfg.speed = speed;
					}
					ctx.ui.notify(`pi-tts: speed ${cfg.speed}x for this session — /tts save to persist`, "info");
					return;
				case "save":
					try {
						const saved = saveUserPrefs(cfg, auto);
						ctx.ui.notify(
							`pi-tts: saved (voice:${cfg.voice || "default"}, speed:${cfg.speed}x, auto:${auto ? "on" : "off"}) to ${saved}`,
							"info",
						);
					} catch (err) {
						ctx.ui.notify(`pi-tts: save failed: ${err instanceof Error ? err.message : err}`, "error");
					}
					return;
				case "restart": {
					status("🔊 restarting…");
					const ok = await client.restart();
					status(undefined);
					if (ok) {
						ctx.ui.notify("pi-tts: shared server restarted", "info");
					}
					return;
				}
				case "status":
					await client.status();
					return;
				default:
					ctx.ui.notify(
						"usage: /tts [last|stop|auto on|off|voice <name>|voices|speed [x]|say <text>|status|save|restart]",
						"warning",
					);
			}
		},
	});

	pi.on("session_start", async (_event, ctx) => {
		ui = ctx.ui;
		pi.events.emit("pi-tts:auto-changed", { auto });
		// Subagents and `pi -p` runs have no UI and no shortcuts: don't wake the
		// model for them, they would only connect to an already-running server.
		if (cfg.warm && ctx.hasUI) void client.connect();
	});

	pi.on("agent_settled", async (event, ctx) => {
		if (!auto || !ctx.hasUI || event.aborted) return;
		const text = lastAssistantText(ctx);
		if (!text) return;
		const leaf = ctx.sessionManager.getLeafEntry() as { id?: string } | undefined;
		const key = leaf?.id ?? text.slice(0, 64);
		if (key === lastSpokenKey) return;
		lastSpokenKey = key;
		ui = ctx.ui;
		const speech = toSpeakable(text, cfg.announceCode);
		if (speech) await client.speak(cfg.maxChars > 0 ? `${speech.slice(0, cfg.maxChars)}…` : speech);
	});

	pi.on("session_shutdown", async () => {
		if (voicesClearTimer) {
			clearTimeout(voicesClearTimer);
			voicesClearTimer = undefined;
		}
		client.disconnect();
		status(undefined);
	});

	process.once("exit", () => client.disconnect());
}
