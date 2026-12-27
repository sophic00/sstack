# pi-tts

Read Pi's last assistant message out loud with a local TTS model —
[gradium/phonon-40m-en](https://huggingface.co/gradium/phonon-40m-en) running
through the [`ptts`](https://pypi.org/project/ptts/) runtime (a Rust extension,
no PyTorch, no cloud).

| Key | Action |
|---|---|
| `alt+r` | Speak the last assistant message. Press again to stop. |
| `alt+x` | Stop playback. |

```text
/tts                 speak the last assistant message (same as alt+r)
/tts stop            stop playback
/tts auto on|off     read every new reply automatically
/tts voice <name>    switch voice for this session ("default" resets)
/tts voices          list the voices in a widget (37 English ones in the catalog)
/tts speed 1.25      speaking rate for this session (0.5–4, 1 = normal)
/tts say <text>      speak arbitrary text — handy for auditioning a voice
/tts status          server state: model loaded, clients, model id
/tts save            save current voice, speed, and auto setting to pi-tts.json
/tts restart         cleanly restart the shared server (e.g. after model/quant change)
```

## How it works

```
pi (interactive)  ──┐
pi (tmux pane)    ──┼──► unix socket ──► one speak.py server ──► speakers
pi (subagent)     ──┘   $XDG_RUNTIME_DIR/pi-tts-<uid>/speak.sock
```

- **One server per user, not per Pi process.** The model is loaded once
  (~1.9 s) and shared; extra sessions and subagents only connect, so they cost
  nothing. The server exits after `idleMinutes` without clients and is
  respawned on the next use.
- **Subagents and `pi -p` never start it.** Print-mode runs have no UI and no
  shortcuts, so the extension stays completely idle there.
- **Streaming.** Audio is written to `paplay`/`ffplay`/`mpv` as the model
  generates it: first sound ~100 ms after the keypress for a warm server.
- **Cheap.** One synthesis thread and one malloc arena keep the server flat at
  **~170 MB RSS** (measured: 169 MB after 20 utterances, no growth) while still
  synthesizing ~7× faster than realtime.
- **Markdown is cleaned up** before it is spoken: fenced code blocks, real
  markdown tables, box-drawing diagrams, progress bars, link URLs, list bullets,
  emojis, and emphasis markers are cleaned up; long absolute paths are shortened
  to readable filenames while inline code stays intact.
- **Speed.** `speed` (or `/tts speed`) changes the playback rate without
  restarting the server: the server pipes the PCM through `ffmpeg -af atempo`,
  so 1.25x is exact and the pitch stays the same. Without `ffmpeg` on `PATH` it
  falls back to scaling the sample rate, which is exact too but shifts the
  pitch up with the speed.

## Requirements

- `uv` on `PATH` (it provisions `ptts` + `numpy` automatically on first run).
- One of `paplay`, `pw-cat`, `ffplay`, `mpv` or `aplay` for output.
- First run downloads the 75 MB `q8_0` weights from Hugging Face into the
  normal `~/.cache/huggingface` cache.

## Configuration

Optional file: `<agent-dir>/pi-tts.json` (default `~/.pi/agent/pi-tts.json`).
Every key is optional; see `pi-tts.example.json`.

```json
{
  "shortcut": "alt+r",
  "stopShortcut": "alt+x",
  "voice": "",
  "speed": 1,
  "auto": false,
  "warm": true,
  "maxChars": 0,
  "announceCode": false,
  "threads": 1,
  "idleMinutes": 10
}
```

| Key | Default | Meaning |
|---|---|---|
| `shortcut` | `alt+r` | Speak/stop key. Extension shortcuts are literal keys: this file is the only place to change it, not `keybindings.json`. |
| `stopShortcut` | `alt+x` | Stop-only key (`""` disables). |
| `model` | `hf://gradium/phonon-40m-en` | Any `ptts` model id or local path (`phonon-31m-en` is Apache-2.0). |
| `lang` | `en` | Text normalization language. |
| `quant` | `q8_0` | `q4k` is ~10 MB smaller, same speed. |
| `voice` | `""` | Catalog voice name/id; `""` = the checkpoint's own voice. |
| `speed` | `1` | Playback rate, `0.5`–`4`. `1.25` = a quarter faster, `0.75` = slower. Pitch-preserving via `ffmpeg` (`atempo`). |
| `auto` | `false` | Read every new reply when a run settles. |
| `warm` | `true` | Connect (and load the model) at session start in interactive sessions only. Set `false` to pay nothing until the first keypress (+~2 s). |
| `maxChars` | `0` | Cut the spoken text after N characters. `0` = whole message. |
| `announceCode` | `false` | Say "code block" where fenced code was skipped. |
| `threads` | `1` | Synthesis threads. 2 is ~1.3× faster but +150 MB. |
| `idleMinutes` | `10` | Server lifetime with no clients (`0` = never exit). |
| `python` | `uv` | Launcher for `speak.py`. |

Environment overrides (take precedence over `pi-tts.json`): `PI_TTS_MODEL`,
`PI_TTS_LANG`, `PI_TTS_QUANT`, `PI_TTS_VOICE`, `PI_TTS_SPEED`,
`PI_TTS_SHORTCUT`, `PI_TTS_STOP_SHORTCUT`, `PI_TTS_AUTO`, `PI_TTS_WARM`,
`PI_TTS_IDLE_MINUTES`, `PI_TTS_THREADS`, `PI_TTS_PYTHON`.

`voice` and `speed` are chosen per request, so `/tts voice <name>` and
`/tts speed 1.25` take effect on the next utterance in that session (use
`/tts save` to persist them to `pi-tts.json`).
`model`, `lang`, `quant` and `threads` describe the shared server, so after
changing them run `/tts restart` (or `pkill -f "extensions/pi-tts/speak.py"`).

## Troubleshooting

- **Nothing happens / no sound.** Check `$XDG_RUNTIME_DIR/pi-tts-<uid>/server.log`
  (or `/tmp/pi-tts-<uid>/server.log`). Run with `PI_TTS_DEBUG=1` to log the
  exact text being spoken.
- **"no audio player found"** — install `ffmpeg` (`ffplay`) or pipewire-pulse
  (`paplay`).
- **First press is slow.** The model is loading; give it ~2 s once. Use
  `warm: true` to preload.
- **`alt+r` does nothing in my terminal.** Some terminals grab `alt+<letter>`.
  Rebind with `"shortcut": "ctrl+r"` (free in the editor) or another free key.

## Files

- `index.ts` — Pi extension: shortcut, `/tts`, transcript extraction, markdown
  cleanup, socket client, server lifecycle.
- `speak.py` — shared TTS server (uv script, dependencies declared inline).
