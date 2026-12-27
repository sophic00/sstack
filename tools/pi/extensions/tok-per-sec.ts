/**
 * Token-rate status extension.
 *
 * Shows output tokens per second in Pi's status line.
 * - While an assistant response streams, shows an estimate from streamed
 *   characters (~chars / 4) measured from the first token.
 * - Once the response ends, replaces it with the exact rate from the
 *   provider-reported output tokens over decode time (total duration minus
 *   time to first token), plus that response's output token count.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const STATUS_KEY = "token-rate";
const CHARS_PER_TOKEN = 4;
const RENDER_INTERVAL_MS = 200;
const MIN_LIVE_MS = 250;

interface StreamState {
	startedAt: number;
	firstDeltaAt?: number;
	chars: number;
	lastRenderAt: number;
	lastStatus?: string;
}

function formatCount(count: number): string {
	if (count < 1000) return `${Math.round(count)}`;
	if (count < 1_000_000) return `${(count / 1000).toFixed(1)}k`;
	return `${(count / 1_000_000).toFixed(1)}M`;
}

export default function (pi: ExtensionAPI) {
	let state: StreamState | undefined;

	pi.on("session_start", async (_event, ctx) => {
		state = undefined;
		ctx.ui.setStatus(STATUS_KEY, undefined);
	});

	pi.on("message_start", async (event, ctx) => {
		if (event.message.role !== "assistant") return;
		state = {
			startedAt: performance.now(),
			chars: 0,
			lastRenderAt: 0,
		};
		// Hide the previous response's rate while waiting for the first token.
		ctx.ui.setStatus(STATUS_KEY, undefined);
	});

	pi.on("message_update", async (event, ctx) => {
		if (event.message.role !== "assistant") return;
		const streamEvent = event.assistantMessageEvent;
		if (
			streamEvent.type !== "text_delta" &&
			streamEvent.type !== "thinking_delta" &&
			streamEvent.type !== "toolcall_delta"
		) {
			return;
		}
		if (!streamEvent.delta) return;

		const now = performance.now();
		state ??= { startedAt: now, chars: 0, lastRenderAt: 0 };
		if (state.firstDeltaAt === undefined) state.firstDeltaAt = now;
		state.chars += streamEvent.delta.length;

		const elapsedMs = now - state.firstDeltaAt;
		if (elapsedMs < MIN_LIVE_MS) return;
		if (now - state.lastRenderAt < RENDER_INTERVAL_MS) return;
		state.lastRenderAt = now;

		const rate = state.chars / CHARS_PER_TOKEN / (elapsedMs / 1000);
		const theme = ctx.ui.theme;
		const status = `${theme.fg("dim", "~")}${theme.fg("accent", Math.round(rate).toString())}${theme.fg("dim", " tok/s")}`;
		if (status === state.lastStatus) return;
		state.lastStatus = status;
		ctx.ui.setStatus(STATUS_KEY, status);
	});

	pi.on("message_end", async (event, ctx) => {
		if (event.message.role !== "assistant") return;
		const message = event.message;
		const current = state;
		state = undefined;

		const output = message.usage.output;
		const now = performance.now();
		const totalMs = message.durationMs ?? (current ? now - current.startedAt : 0);
		const ttftMs =
			current?.firstDeltaAt !== undefined ? Math.max(0, current.firstDeltaAt - current.startedAt) : 0;
		const decodeMs = totalMs - ttftMs;

		if (!Number.isFinite(output) || output <= 0 || !Number.isFinite(decodeMs) || decodeMs <= 0) {
			ctx.ui.setStatus(STATUS_KEY, undefined);
			return;
		}

		const rate = output / (decodeMs / 1000);
		const theme = ctx.ui.theme;
		const status =
			`${theme.fg("accent", rate.toFixed(1))}${theme.fg("dim", " tok/s · ")}` +
			`${theme.fg("dim", `${formatCount(output)} tok`)}`;
		ctx.ui.setStatus(STATUS_KEY, status);
	});
}
