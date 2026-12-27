/**
 * Pi Notify Extension
 *
 * Sends context-rich terminal/desktop notifications and PipeWire/PulseAudio sound cues
 * when Pi finishes a non-trivial run or pauses waiting for user input (`ui_prompt_start`).
 *
 * Features:
 * - Separate sounds for completion (`done.wav`) and attention needed (`needs-you.wav`),
 *   reusing ~/.claude/sounds/{done,needs-you}.wav when present (falling back to freedesktop).
 * - Duration threshold (`minDurationMs`, default 5s) to avoid chiming on quick turns.
 * - Context in notifications: project/session name, duration, and error status.
 * - No triple-alerting: terminal bell is off by default; desktop notification + sound are independent.
 * - Tmux-aware: uses `notify-send` when inside tmux (falling back to DCS passthrough).
 * - Coordinates with `pi-tts` over `pi.events` (`pi-tts:query`) to avoid chiming over auto-TTS.
 * - Runtime control via `/notify [on|off|mute|unmute|bell on|off|min <sec>|test|save]`.
 *
 * Config: ~/.pi/agent/notify.json (env vars PI_NOTIFY* always take precedence).
 */

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { AutocompleteItem } from "@earendil-works/pi-tui";

interface NotifyConfig {
	enabled: boolean;
	desktop: boolean;
	sound: boolean;
	bell: boolean;
	minDurationMs: number;
	doneSound: string;
	promptSound: string;
	player: string;
}

const FALLBACK_DONE_SOUND = "/usr/share/sounds/freedesktop/stereo/complete.oga";
const CLAUDE_DONE_SOUND = join(homedir(), ".claude", "sounds", "done.wav");
const CLAUDE_PROMPT_SOUND = join(homedir(), ".claude", "sounds", "needs-you.wav");

function resolveDefaultDoneSound(): string {
	if (existsSync(CLAUDE_DONE_SOUND)) return CLAUDE_DONE_SOUND;
	if (existsSync(FALLBACK_DONE_SOUND)) return FALLBACK_DONE_SOUND;
	return "";
}

function resolveDefaultPromptSound(): string {
	if (existsSync(CLAUDE_PROMPT_SOUND)) return CLAUDE_PROMPT_SOUND;
	return resolveDefaultDoneSound();
}

function findExecutable(candidates: string[]): string {
	const pathDirs = (process.env.PATH ?? "").split(":").filter(Boolean);
	for (const cmd of candidates) {
		if (cmd.includes("/")) {
			if (existsSync(cmd)) return cmd;
			continue;
		}
		for (const dir of pathDirs) {
			if (existsSync(join(dir, cmd))) return cmd;
		}
	}
	return "";
}

function configPath(): string {
	return join(getAgentDir(), "notify.json");
}

function parseBoolEnv(val: string | undefined): boolean | undefined {
	if (val === undefined) return undefined;
	if (/^(1|true|yes|on)$/i.test(val.trim())) return true;
	if (/^(0|false|no|off)$/i.test(val.trim())) return false;
	return undefined;
}

function loadConfig(): NotifyConfig {
	const doneSound = resolveDefaultDoneSound();
	const cfg: NotifyConfig = {
		enabled: true,
		desktop: true,
		sound: true,
		bell: false,
		minDurationMs: 5_000,
		doneSound,
		promptSound: resolveDefaultPromptSound(),
		player: findExecutable(["pw-play", "paplay", "ffplay", "aplay"]),
	};

	// 1. Optional JSON config file
	const file = configPath();
	if (existsSync(file)) {
		try {
			const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<NotifyConfig>;
			if (typeof raw.enabled === "boolean") cfg.enabled = raw.enabled;
			if (typeof raw.desktop === "boolean") cfg.desktop = raw.desktop;
			if (typeof raw.sound === "boolean") cfg.sound = raw.sound;
			if (typeof raw.bell === "boolean") cfg.bell = raw.bell;
			if (typeof raw.minDurationMs === "number" && Number.isFinite(raw.minDurationMs) && raw.minDurationMs >= 0) {
				cfg.minDurationMs = raw.minDurationMs;
			}
			if (typeof raw.doneSound === "string") cfg.doneSound = raw.doneSound;
			if (typeof raw.promptSound === "string") cfg.promptSound = raw.promptSound;
			if (typeof raw.player === "string" && raw.player.trim()) cfg.player = raw.player.trim();
		} catch (err) {
			console.warn(`notify: could not read ${file}: ${err instanceof Error ? err.message : err}`);
		}
	}

	// 2. Environment variables always take precedence over config file
	const env = process.env;
	const envEnabled = parseBoolEnv(env.PI_NOTIFY);
	if (envEnabled !== undefined) cfg.enabled = envEnabled;

	const envMute = parseBoolEnv(env.PI_NOTIFY_MUTE);
	if (envMute !== undefined) cfg.sound = !envMute;

	const envBell = parseBoolEnv(env.PI_NOTIFY_BELL);
	if (envBell !== undefined) cfg.bell = envBell;

	if (env.PI_NOTIFY_MIN_SECONDS !== undefined) {
		const secs = Number(env.PI_NOTIFY_MIN_SECONDS);
		if (Number.isFinite(secs) && secs >= 0) cfg.minDurationMs = Math.round(secs * 1000);
	}
	if (env.PI_NOTIFY_SOUND !== undefined) {
		cfg.doneSound = env.PI_NOTIFY_SOUND;
		if (!env.PI_NOTIFY_SOUND) cfg.sound = false;
	}
	if (env.PI_NOTIFY_PROMPT_SOUND !== undefined) {
		cfg.promptSound = env.PI_NOTIFY_PROMPT_SOUND;
	}
	if (env.PI_NOTIFY_PLAYER?.trim()) {
		cfg.player = env.PI_NOTIFY_PLAYER.trim();
	}

	return cfg;
}

function saveConfig(cfg: NotifyConfig): void {
	const file = configPath();
	mkdirSync(dirname(file), { recursive: true });
	const payload = {
		enabled: cfg.enabled,
		desktop: cfg.desktop,
		sound: cfg.sound,
		bell: cfg.bell,
		minDurationMs: cfg.minDurationMs,
		doneSound: cfg.doneSound,
		promptSound: cfg.promptSound,
		...(cfg.player ? { player: cfg.player } : {}),
	};
	writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

function sanitizeText(value: string, maxLen = 120): string {
	const cleaned = value
		// eslint-disable-next-line no-control-regex
		.replace(/[\x00-\x1f\x7f]/g, " ")
		.replace(/;/g, ",")
		.replace(/\s+/g, " ")
		.trim();
	if (cleaned.length <= maxLen) return cleaned;
	return `${cleaned.slice(0, Math.max(1, maxLen - 1))}…`;
}

function formatElapsed(ms: number): string {
	const totalSec = Math.round(ms / 1000);
	if (totalSec < 60) return `${totalSec}s`;
	const mins = Math.floor(totalSec / 60);
	const secs = totalSec % 60;
	if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
	const hrs = Math.floor(mins / 60);
	const remMins = mins % 60;
	return `${hrs}h ${remMins}m`;
}

function windowsToastScript(title: string, body: string): string {
	const esc = (s: string) => s.replace(/'/g, "''");
	const type = "Windows.UI.Notifications";
	const mgr = `[${type}.ToastNotificationManager, ${type}, ContentType = WindowsRuntime]`;
	const template = `[${type}.ToastTemplateType]::ToastText01`;
	const toast = `[${type}.ToastNotification]::new($xml)`;
	return [
		`${mgr} > $null`,
		`$xml = [${type}.ToastNotificationManager]::GetTemplateContent(${template})`,
		`$xml.GetElementsByTagName('text')[0].AppendChild($xml.CreateTextNode('${esc(body)}')) > $null`,
		`[${type}.ToastNotificationManager]::CreateToastNotifier('${esc(title)}').Show(${toast})`,
	].join("; ");
}

function wrapTmuxPassthrough(seq: string): string {
	// DCS passthrough requires doubling any ESC inside the payload.
	// eslint-disable-next-line no-control-regex
	return `\x1bPtmux;${seq.replace(/\x1b/g, "\x1b\x1b")}\x1b\\`;
}

function writeTerminalSeq(seq: string): void {
	process.stdout.write(process.env.TMUX ? wrapTmuxPassthrough(seq) : seq);
}

function notifyOSC777(title: string, body: string): void {
	writeTerminalSeq(`\x1b]777;notify;${title};${body}\x07`);
}

function notifyOSC99(title: string, body: string): void {
	// Kitty OSC 99: i=notification id, d=0 means not done yet, p=body for second part
	writeTerminalSeq(`\x1b]99;i=1:d=0;${title}\x1b\\`);
	writeTerminalSeq(`\x1b]99;i=1:p=body;${body}\x1b\\`);
}

function notifyWindows(title: string, body: string): void {
	try {
		const child = execFile("powershell.exe", ["-NoProfile", "-Command", windowsToastScript(title, body)], () => {});
		child.unref();
	} catch {
		// ignore
	}
}

const NOTIFY_SEND = findExecutable(["notify-send"]);

function sendDesktopNotification(title: string, body: string, urgency: "normal" | "critical" = "normal"): void {
	const cleanTitle = sanitizeText(title, 80);
	const cleanBody = sanitizeText(body, 160);
	if (process.env.WT_SESSION) {
		notifyWindows(cleanTitle, cleanBody);
		return;
	}
	// Inside tmux on Linux, native desktop notifications via notify-send work reliably
	// regardless of tmux `allow-passthrough` configuration.
	if (process.env.TMUX && NOTIFY_SEND) {
		try {
			const child = execFile(
				NOTIFY_SEND,
				["-a", "Pi", "-u", urgency, cleanTitle, cleanBody],
				() => {},
			);
			child.unref();
			return;
		} catch {
			// Fall through to DCS-wrapped terminal protocol
		}
	}
	if (process.env.KITTY_WINDOW_ID) {
		notifyOSC99(cleanTitle, cleanBody);
	} else {
		notifyOSC777(cleanTitle, cleanBody);
	}
}

function playSoundFile(player: string, soundFile: string): void {
	if (!player || !soundFile || !existsSync(soundFile)) return;
	const base = basename(player);
	const args =
		base === "ffplay"
			? ["-nodisp", "-autoexit", "-loglevel", "quiet", soundFile]
			: base === "aplay"
				? ["-q", soundFile]
				: [soundFile];
	try {
		const child = execFile(player, args, () => {});
		child.unref();
	} catch {
		// ignore audio playback failure
	}
}

function projectLabel(pi: ExtensionAPI, ctx: ExtensionContext): string {
	const sessionName = pi.getSessionName()?.trim();
	const dirName = basename(ctx.cwd) || ctx.cwd;
	if (sessionName) return `${dirName} · ${sessionName}`;
	return dirName;
}

const SUBCOMMANDS: AutocompleteItem[] = [
	{ value: "on", label: "on", description: "Enable notifications" },
	{ value: "off", label: "off", description: "Disable all notifications" },
	{ value: "mute", label: "mute", description: "Mute sound (keep desktop notifications)" },
	{ value: "unmute", label: "unmute", description: "Re-enable sound" },
	{ value: "bell", label: "bell <on|off>", description: "Toggle terminal bell (\\x07)" },
	{ value: "min", label: "min <seconds>", description: "Minimum run duration before notifying" },
	{ value: "test", label: "test", description: "Send a test notification and sound" },
	{ value: "save", label: "save", description: "Save current settings to ~/.pi/agent/notify.json" },
];

export default function (pi: ExtensionAPI) {
	const cfg = loadConfig();
	let runStartedAt: number | undefined;
	let lastAssistantErrored = false;
	let lastPromptNotifyAt = 0;

	const isTtsBusyOrAuto = (): { auto: boolean; speaking: boolean } => {
		const state: { auto?: boolean; speaking?: boolean } = {};
		pi.events.emit("pi-tts:query", state);
		return { auto: Boolean(state.auto), speaking: Boolean(state.speaking) };
	};

	const isBgJobsWaiting = (): boolean => {
		const state: { runningFollowUp?: number } = {};
		pi.events.emit("bg-jobs:query", state);
		return (state.runningFollowUp ?? 0) > 0;
	};

	const dispatchAlert = (opts: {
		title: string;
		body: string;
		soundFile: string;
		urgency?: "normal" | "critical";
		suppressAudio?: boolean;
	}) => {
		if (cfg.desktop) {
			sendDesktopNotification(opts.title, opts.body, opts.urgency ?? "normal");
		}
		if (!opts.suppressAudio) {
			if (cfg.bell) {
				process.stdout.write("\x07");
			}
			if (cfg.sound) {
				playSoundFile(cfg.player, opts.soundFile);
			}
		}
	};

	pi.on("session_start", async () => {
		runStartedAt = undefined;
		lastAssistantErrored = false;
	});

	pi.on("agent_start", async () => {
		if (runStartedAt === undefined) {
			runStartedAt = Date.now();
		}
		lastAssistantErrored = false;
	});

	pi.on("message_end", async (event) => {
		if (event.message.role === "assistant") {
			const msg = event.message as { stopReason?: string };
			lastAssistantErrored = msg.stopReason === "error";
		}
	});

	// `agent_end` fires after each low-level run; Pi may still retry, compact,
	// or continue with queued follow-ups. Notify only after the full run settles.
	pi.on("agent_settled", async (event, ctx) => {
		const errored = lastAssistantErrored;
		lastAssistantErrored = false;

		// Defer alert (and keep runStartedAt) while waiting on a followUp/steer bg job.
		if (!event.aborted && !errored && isBgJobsWaiting()) {
			return;
		}

		const startedAt = runStartedAt;
		runStartedAt = undefined;

		if (ctx.mode !== "tui" || event.aborted || !cfg.enabled) return;

		const elapsedMs = startedAt !== undefined ? Math.max(0, Date.now() - startedAt) : 0;
		if (!errored && elapsedMs < cfg.minDurationMs) return;

		const tts = isTtsBusyOrAuto();
		const suppressAudio = tts.auto || tts.speaking;

		const label = projectLabel(pi, ctx);
		const durPart = elapsedMs >= 1000 ? ` (${formatElapsed(elapsedMs)})` : "";
		const statusWord = errored ? "Error — needs attention" : "Ready for input";

		dispatchAlert({
			title: `Pi · ${label}`,
			body: `${statusWord}${durPart}`,
			soundFile: errored ? cfg.promptSound : cfg.doneSound,
			urgency: errored ? "critical" : "normal",
			suppressAudio,
		});
	});

	// Attention-needed alert for blocking UI prompts (confirm, select, input, editor, or active-turn custom UI).
	pi.on("ui_prompt_start", async (event, ctx) => {
		if (ctx.mode !== "tui" || !cfg.enabled) return;
		// User-opened overlays while idle (e.g. /bg dashboard) shouldn't chime "needs you".
		if (event.kind === "custom" && ctx.isIdle()) return;

		const now = Date.now();
		if (now - lastPromptNotifyAt < 1000) return;
		lastPromptNotifyAt = now;

		const tts = isTtsBusyOrAuto();
		const label = projectLabel(pi, ctx);
		const detail = event.title?.trim() ? `Needs input: ${event.title.trim()}` : `Needs input (${event.kind})`;

		dispatchAlert({
			title: `Pi · ${label}`,
			body: detail,
			soundFile: cfg.promptSound,
			urgency: "normal",
			suppressAudio: tts.speaking,
		});
	});

	pi.registerCommand("notify", {
		description: "Notification settings: /notify [on|off|mute|unmute|bell on|off|min <sec>|test|save]",
		getArgumentCompletions(prefix: string): AutocompleteItem[] | null {
			const trimmed = prefix.trimStart();
			const spaceIdx = trimmed.indexOf(" ");
			if (spaceIdx === -1) {
				const matches = SUBCOMMANDS.filter((item) => item.value.startsWith(trimmed.toLowerCase()));
				return matches.length > 0 ? matches : null;
			}
			const sub = trimmed.slice(0, spaceIdx).toLowerCase();
			const rest = trimmed.slice(spaceIdx + 1).trimStart().toLowerCase();
			if (sub === "bell") {
				const opts: AutocompleteItem[] = [
					{ value: "bell on", label: "on", description: "Enable terminal bell" },
					{ value: "bell off", label: "off", description: "Disable terminal bell" },
				].filter((o) => o.label.startsWith(rest));
				return opts.length > 0 ? opts : null;
			}
			return null;
		},
		handler: async (args, ctx) => {
			const [sub, ...rest] = args.trim().split(/\s+/).filter(Boolean);
			const value = rest.join(" ").toLowerCase();

			switch (sub?.toLowerCase()) {
				case undefined: {
					const minSec = (cfg.minDurationMs / 1000).toFixed(cfg.minDurationMs % 1000 === 0 ? 0 : 1);
					ctx.ui.notify(
						`notify: ${cfg.enabled ? "on" : "off"} · desktop:${cfg.desktop ? "on" : "off"} · ` +
							`sound:${cfg.sound ? "on" : "muted"} · bell:${cfg.bell ? "on" : "off"} · ` +
							`min:${minSec}s · player:${cfg.player || "(none)"}`,
						"info",
					);
					return;
				}
				case "on":
					cfg.enabled = true;
					ctx.ui.notify("notify: enabled", "info");
					return;
				case "off":
					cfg.enabled = false;
					ctx.ui.notify("notify: disabled for this session", "info");
					return;
				case "mute":
					cfg.sound = false;
					ctx.ui.notify("notify: sound muted (desktop notifications stay on)", "info");
					return;
				case "unmute":
					cfg.sound = true;
					ctx.ui.notify("notify: sound unmuted", "info");
					return;
				case "bell":
					if (value === "on") cfg.bell = true;
					else if (value === "off") cfg.bell = false;
					else cfg.bell = !cfg.bell;
					ctx.ui.notify(`notify: terminal bell ${cfg.bell ? "on" : "off"}`, "info");
					return;
				case "min": {
					const secs = Number(value.replace(/s$/i, ""));
					if (!value || !Number.isFinite(secs) || secs < 0) {
						ctx.ui.notify("usage: /notify min <seconds> (e.g. /notify min 5, or 0 for always)", "warning");
						return;
					}
					cfg.minDurationMs = Math.round(secs * 1000);
					ctx.ui.notify(`notify: min duration set to ${secs}s`, "info");
					return;
				}
				case "test": {
					const label = projectLabel(pi, ctx);
					dispatchAlert({
						title: `Pi · ${label}`,
						body: "Test notification",
						soundFile: cfg.doneSound,
					});
					ctx.ui.notify("notify: sent test alert", "info");
					return;
				}
				case "save":
					try {
						saveConfig(cfg);
						ctx.ui.notify(`notify: saved settings to ${configPath()}`, "info");
					} catch (err) {
						ctx.ui.notify(`notify: save failed: ${err instanceof Error ? err.message : err}`, "error");
					}
					return;
				default:
					ctx.ui.notify(
						"usage: /notify [on|off|mute|unmute|bell on|off|min <sec>|test|save]",
						"warning",
					);
			}
		},
	});
}
