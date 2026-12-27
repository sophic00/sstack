#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.9"
# dependencies = ["ptts", "numpy"]
# ///
"""Phonon TTS server for the Pi `pi-tts` extension.

Runs as ONE process for the whole machine/user, shared by every pi session and
subagent over a Unix socket, so the model is loaded once instead of once per
pi process (~180 MB saved per extra session).

Audio streams straight to the output device as it is generated.

Protocol: one JSON object per line, over the socket.
  client -> server
    {"cmd": "speak", "id": "...", "text": "...", "voice": "Easton"?, "speed": 1.25?}
    {"cmd": "stop", "id": "..."}
    {"cmd": "voices"}
    {"cmd": "status"}
    {"cmd": "ping"}
    {"cmd": "shutdown"}
  server -> all clients
    {"event": "loading"}
    {"event": "ready", "sampleRate": 24000, "voices": [...]}
    {"event": "start", "id": "..."}
    {"event": "done", "id": "..."}
    {"event": "stopped", "id": "..."}
    {"event": "preempted", "id": "..."}        # someone else spoke over you
    {"event": "error", "id"?: "...", "message": "..."}
    {"event": "voices", "voices": [...]}
    {"event": "status", "loaded": bool, "speaking": "id" | null, "clients": n}

Configuration (environment of the process that spawns the server):
  PI_TTS_MODEL  PI_TTS_LANG  PI_TTS_QUANT  PI_TTS_VOICE  PI_TTS_THREADS
  PI_TTS_SPEED (playback rate, 1.0 = normal)  PI_TTS_PLAYER (command line
  override)  PI_TTS_IDLE (seconds, 0 = never)

Defaults are tuned for a background reader: one CPU thread (still ~7x faster
than realtime, first audio in ~100 ms) and one malloc arena, which keeps the
resident set flat at ~170 MB while speaking, instead of growing past 500 MB.
"""

import os
import sys

# glibc grows one arena per thread and never gives the memory back. This must be
# set before the C runtime starts allocating, so re-exec once at startup.
if os.environ.get("MALLOC_ARENA_MAX") is None:
    os.environ["MALLOC_ARENA_MAX"] = "1"
    os.execv(sys.executable, [sys.executable, os.path.abspath(__file__), *sys.argv[1:]])

import json  # noqa: E402
import shutil  # noqa: E402
import socket  # noqa: E402
import subprocess  # noqa: E402
import threading  # noqa: E402
import time  # noqa: E402

import numpy as np  # noqa: E402
import ptts  # noqa: E402

MODEL = os.environ.get("PI_TTS_MODEL") or "hf://gradium/phonon-40m-en"
LANG = os.environ.get("PI_TTS_LANG") or "en"
QUANT = os.environ.get("PI_TTS_QUANT") or "q8_0"
VOICE = os.environ.get("PI_TTS_VOICE") or ""
PLAYER = os.environ.get("PI_TTS_PLAYER") or ""
_RAW_IDLE = os.environ.get("PI_TTS_IDLE")
try:
    IDLE = 600.0 if (_RAW_IDLE is None or _RAW_IDLE == "") else max(0.0, float(_RAW_IDLE))
except ValueError:
    IDLE = 600.0
THREADS = int(os.environ.get("PI_TTS_THREADS") or 1)
try:
    SPEED = min(4.0, max(0.5, float(os.environ.get("PI_TTS_SPEED") or 1.0)))
except ValueError:
    SPEED = 1.0


def default_socket_path():
    base = os.environ.get("XDG_RUNTIME_DIR") or "/tmp"
    return os.path.join(base, f"pi-tts-{os.getuid()}", "speak.sock")


SOCKET_PATH = os.environ.get("PI_TTS_SOCKET") or default_socket_path()


def log(msg):
    if os.environ.get("PI_TTS_DEBUG"):
        sys.stderr.write(f"[pi-tts] {msg}\n")
        sys.stderr.flush()


def player_command(rate):
    """A command that reads raw s16le mono PCM at `rate` from stdin."""
    if PLAYER:
        return PLAYER.split()
    if shutil.which("paplay"):
        return ["paplay", "--raw", f"--rate={rate}", "--channels=1", "--format=s16le"]
    if shutil.which("pw-cat"):  # PipeWire without the PulseAudio shim
        return ["pw-cat", "--playback", "--raw", "--rate", str(rate), "--channels", "1", "--format", "s16"]
    if shutil.which("ffplay"):
        return [
            "ffplay", "-nodisp", "-autoexit", "-loglevel", "quiet",
            "-f", "s16le", "-ar", str(rate), "-ac", "1", "-",
        ]
    if shutil.which("mpv"):
        return [
            "mpv", "--no-video", "--really-quiet", "-",
            "--demuxer=rawaudio", f"--demuxer-rawaudio-rate={rate}",
            "--demuxer-rawaudio-channels=1", "--demuxer-rawaudio-format=s16le",
        ]
    if shutil.which("aplay"):
        return ["aplay", "-q", "-f", "S16_LE", "-r", str(rate), "-c", "1", "-"]
    return None


def tempo_chain(speed):
    """An ffmpeg filter chain that changes tempo by `speed`, keeping the pitch.

    One atempo instance only covers 0.5..2.0, so extreme rates are chained
    (e.g. 3x becomes atempo=2.0,atempo=1.5).
    """
    parts = []
    while speed > 2.0:
        parts.append("atempo=2.0")
        speed /= 2.0
    while speed < 0.5:
        parts.append("atempo=0.5")
        speed /= 0.5
    parts.append(f"atempo={speed:.4f}")
    return ",".join(parts)


def open_player(rate, speed):
    """Start playback of `rate` Hz s16le mono and return (sink, processes).

    `sink` is the process whose stdin takes the PCM; `processes` is every
    process in the chain, so stopping playback kills all of them.

    speed != 1 goes through ffmpeg's atempo, which changes duration without
    changing pitch. Without ffmpeg the player is just lied to about the sample
    rate: exact too, but the voice comes out higher (or lower) pitched.
    """
    cmd = player_command(rate)
    if cmd is None:
        return None, []
    if abs(speed - 1.0) < 0.005:
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        return proc, [proc]
    if shutil.which("ffmpeg"):
        tempo = subprocess.Popen(
            [
                "ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin",
                "-f", "s16le", "-ar", str(rate), "-ac", "1", "-i", "pipe:0",
                "-filter:a", tempo_chain(speed),
                "-f", "s16le", "-ar", str(rate), "-ac", "1", "pipe:1",
            ],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
        )
        try:
            player = subprocess.Popen(cmd, stdin=tempo.stdout)
        except Exception:  # noqa: BLE001
            tempo.kill()
            raise
        tempo.stdout.close()  # let the player's exit close ffmpeg's stdout
        log(f"speed {speed:.2f}x via ffmpeg {tempo_chain(speed)}")
        return tempo, [tempo, player]
    if PLAYER:
        # A custom player command carries no rate, so there is nothing to scale.
        log("speed ignored: PI_TTS_PLAYER is set and ffmpeg is not available")
        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        return proc, [proc]
    scaled = player_command(max(1, int(round(rate * speed))))
    if scaled is None:
        return None, []
    log(f"speed {speed:.2f}x by scaling the sample rate (pitch follows)")
    proc = subprocess.Popen(scaled, stdin=subprocess.PIPE)
    return proc, [proc]


class Server:
    def __init__(self, path):
        self.path = path
        self.tts = None
        self.ready = threading.Event()
        self.lock = threading.Lock()
        self.clients = set()
        self.player = None  # list of processes feeding the speakers
        self.current_id = None
        self.current_voice = None
        self.generation = 0
        self.idle_timer = None
        self.idle_after = IDLE

    # -- plumbing ---------------------------------------------------
    def broadcast(self, **event):
        payload = (json.dumps(event) + "\n").encode()
        with self.lock:
            clients = list(self.clients)
        for conn in clients:
            try:
                conn.sendall(payload)
            except OSError:
                with self.lock:
                    self.clients.discard(conn)

    def bind(self):
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        try:
            os.unlink(self.path)
        except FileNotFoundError:
            pass
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        sock.bind(self.path)
        os.chmod(self.path, 0o600)
        sock.listen(8)
        return sock

    def serve_forever(self, sock):
        while True:
            conn, _ = sock.accept()
            threading.Thread(target=self.handle, args=(conn,), daemon=True).start()

    def handle(self, conn):
        with self.lock:
            self.clients.add(conn)
            self.cancel_idle()
            clients = len(self.clients)
        log(f"client connected ({clients} total)")
        loaded = self.ready.is_set()
        self.send(
            conn,
            event="hello",
            loaded=loaded,
            voices=self.voice_names() if loaded else None,
        )
        buf = b""
        try:
            while True:
                data = conn.recv(65536)
                if not data:
                    break
                buf += data
                while b"\n" in buf:
                    line, buf = buf.split(b"\n", 1)
                    if line.strip():
                        self.dispatch(conn, line)
        except (ConnectionResetError, OSError):
            pass
        finally:
            with self.lock:
                self.clients.discard(conn)
                empty = not self.clients
            log("client disconnected")
            try:
                conn.close()
            except OSError:
                pass
            if empty:
                self.schedule_idle()

    def dispatch(self, conn, line):
        try:
            msg = json.loads(line)
        except json.JSONDecodeError:
            self.send(conn, event="error", message="bad json")
            return
        cmd = msg.get("cmd")
        if cmd == "speak":
            text = str(msg.get("text") or "")
            speed = msg.get("speed", SPEED)
            try:
                speed = min(4.0, max(0.5, float(speed)))
            except (TypeError, ValueError):
                speed = SPEED
            log(f"speak {msg.get('id')} ({len(text)} chars, {speed:.2f}x): {text[:300]}")
            self.speak(msg.get("id"), text, msg.get("voice"), speed)
        elif cmd == "stop":
            self.stop()
        elif cmd == "voices":
            if self.ready.is_set():
                self.send(conn, event="voices", voices=self.voice_names())
            else:
                self.send(conn, event="error", message="model still loading")
        elif cmd == "status":
            with self.lock:
                speaking, clients = self.current_id, len(self.clients)
            self.send(conn, event="status", loaded=self.ready.is_set(),
                      speaking=speaking, clients=clients, model=MODEL)
        elif cmd == "ping":
            self.send(conn, event="pong")
        elif cmd == "quit":  # one client asking everyone to stop
            self.stop()
        elif cmd == "shutdown":
            log("shutdown requested by client")
            self.stop()
            try:
                os.unlink(self.path)
            except OSError:
                pass
            os._exit(0)
        else:
            self.send(conn, event="error", message=f"unknown cmd {cmd!r}")

    def send(self, conn, **event):
        try:
            conn.sendall((json.dumps(event) + "\n").encode())
        except OSError:
            with self.lock:
                self.clients.discard(conn)

    def schedule_idle(self):
        if self.idle_after <= 0:
            return
        self.cancel_idle()
        self.idle_timer = threading.Timer(self.idle_after, self.idle_exit)
        self.idle_timer.daemon = True
        self.idle_timer.start()

    def cancel_idle(self):
        if self.idle_timer is not None:
            self.idle_timer.cancel()
            self.idle_timer = None

    def idle_exit(self):
        with self.lock:
            if self.clients:
                return
            if self.current_id is not None:
                return
        log("idle timeout, exiting")
        try:
            os.unlink(self.path)
        except OSError:
            pass
        os._exit(0)

    # -- model ------------------------------------------------------
    def load(self):
        started = time.time()
        try:
            ptts.set_num_threads(max(1, THREADS))
            self.tts = ptts.TTS(MODEL, lang=LANG, quant=QUANT)
            log(f"model loaded in {time.time() - started:.1f}s")
            self.ready.set()
            self.broadcast(event="ready", sampleRate=self.tts.sample_rate,
                           voices=self.voice_names())
        except Exception as exc:  # noqa: BLE001
            self.broadcast(event="error", message=f"could not load model: {exc}")
            sys.exit(1)

    def voice_names(self):
        """Checkpoint voices plus the catalog voices for this model's language.

        Catalog entries are only names here: a voice is downloaded when it is
        first spoken, so listing forty of them costs nothing.
        """
        names = list(self.tts.voices)
        seen = set(names)
        try:
            for entry in ptts.catalog_voices():
                name = entry.get("name")
                language = str(entry.get("language") or "")
                if not name or name in seen:
                    continue
                if LANG and language and not language.startswith(LANG):
                    continue
                seen.add(name)
                names.append(name)
        except Exception as exc:  # noqa: BLE001
            log(f"voice catalog unavailable: {exc}")
        return names

    # -- playback ---------------------------------------------------
    def stop(self, preempted=False):
        with self.lock:
            self.generation += 1
            procs, job_id = self.player or [], self.current_id
            self.player = None
            self.current_id = None
        for proc in procs:
            try:
                proc.kill()
            except OSError:
                pass
        if job_id is not None:
            self.broadcast(event="preempted" if preempted else "stopped", id=job_id)

    def speak(self, job_id, text, voice, speed=1.0):
        with self.lock:
            previous = self.current_id
        self.stop(preempted=(previous is not None and previous != job_id))
        if not self.ready.is_set():
            self.broadcast(event="loading", id=job_id)
        with self.lock:
            self.current_id = job_id
            self.current_voice = voice
            generation = self.generation
        threading.Thread(
            target=self._run, args=(job_id, text, voice, speed, generation), daemon=True
        ).start()

    def _run(self, job_id, text, voice, speed, generation):
        self.ready.wait()
        rate = self.tts.sample_rate
        try:
            proc, procs = open_player(rate, speed)
        except Exception as exc:  # noqa: BLE001
            self.broadcast(event="error", id=job_id, message=f"could not start player: {exc}")
            self._clear(job_id)
            return
        if proc is None:
            self.broadcast(event="error", id=job_id,
                           message="no audio player found (tried paplay, pw-cat, ffplay, mpv, aplay)")
            self._clear(job_id)
            return
        with self.lock:
            stale = generation != self.generation
            if not stale:
                self.player = procs
        if stale:
            for p in procs:
                p.kill()
            return
        self.broadcast(event="start", id=job_id)
        error = None
        stream = None
        try:
            stream = self.tts.stream(text, voice=voice or VOICE or None)
            for chunk in stream:
                if generation != self.generation or proc.poll() is not None:
                    break
                pcm = np.clip(np.asarray(chunk, dtype=np.float32).reshape(-1), -1.0, 1.0)
                proc.stdin.write((pcm * 32767.0).astype(np.int16).tobytes())
                proc.stdin.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as exc:  # noqa: BLE001
            error = str(exc)
        finally:
            if stream is not None:
                try:
                    stream.close()
                except Exception:  # noqa: BLE001
                    pass
            try:
                proc.stdin.close()
            except Exception:  # noqa: BLE001
                pass
            for p in procs:
                try:
                    p.wait(timeout=3)
                except Exception:  # noqa: BLE001
                    p.kill()
            with self.lock:
                if self.player is procs:
                    self.player = None
            if error:
                self.broadcast(event="error", id=job_id, message=error)
            if self._clear(job_id):
                self.broadcast(event="done", id=job_id)

    def _clear(self, job_id):
        with self.lock:
            if self.current_id != job_id:
                return False
            self.current_id = None
            empty = not self.clients
        if empty:
            self.schedule_idle()
        return True


def main():
    server = Server(SOCKET_PATH)

    # Single instance per user: if someone already listens, step aside before
    # touching the socket file.
    probe = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    try:
        probe.settimeout(0.5)
        probe.connect(SOCKET_PATH)
        log("another server is already listening, exiting")
        probe.close()
        return 0
    except OSError:
        pass
    finally:
        try:
            probe.close()
        except OSError:
            pass

    try:
        sock = server.bind()
    except OSError as exc:
        log(f"bind failed: {exc}")
        return 1

    log(f"listening on {SOCKET_PATH}")
    # Bind first, load second: clients can connect and queue while the model warms up.
    threading.Thread(target=server.load, daemon=True).start()
    server.schedule_idle()
    try:
        server.serve_forever(sock)
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
