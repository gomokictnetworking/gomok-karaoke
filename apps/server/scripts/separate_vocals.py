#!/usr/bin/env python3
"""
GOMOK Karaoke - AI vocal separation worker (Phase 2B).

Spawned by apps/server/src/services/aiSeparationService.ts, one process per
job, never by hand in normal operation:

    python3 separate_vocals.py <input_path> <out_dir> [--stub]

  input_path  Absolute path of the song's AUDIO_ORIGINAL upload (any format
              ffmpeg can decode - mp3, wav, flac, m4a, even a video file).
  out_dir     Absolute path of this job's scratch dir (media/ai-jobs/<jobId>).
              Both stems are written here; the server then *moves* them into
              media/songs/<songId>/ (a rename, so they must live on the same
              filesystem as the media root - which out_dir always does) and
              deletes out_dir afterwards.
  --stub      Test-only placeholder mode, passed by the server when
              AI_SEPARATION_STUB=1 (see below).

Protocol (stdout - one JSON object per line, flushed immediately):

    {"type": "progress", "percent": <int 0-100>}        any number of these
    {"type": "result", "vocalsPath": "<abs path>",      exactly one terminal
     "instrumentalPath": "<abs path>", "stub": <bool>}  line on success, or
    {"type": "error", "message": "<human-readable>"}    on failure

The server treats every non-"progress" line as the terminal outcome and only
distinguishes "error" from success, so NOTHING else may ever be written to
stdout - all diagnostics go to stderr (the server keeps the last ~4KB of it
and quotes it only if the process dies without a terminal line). Progress
percents are stored in an integer column, so they are always whole numbers.

Both stems are 16-bit PCM WAV (the server registers them as audio/wav):
    <out_dir>/vocals.wav        -> AUDIO_GUIDE_VOCAL
    <out_dir>/instrumental.wav  -> AUDIO_INSTRUMENTAL

Exit codes: 0 = success, 1 = separation failed, 2 = bad invocation. The
server doesn't rely on them (the terminal JSON line is the contract) but
they make manual runs and logs readable.

Real mode (default): Demucs (https://github.com/facebookresearch/demucs),
model "htdemucs" unless DEMUCS_MODEL says otherwise, on CUDA when available
else CPU. Two-stem split exactly like `demucs --two-stems vocals`: the
vocals stem, and everything else summed as the instrumental. Needs
`pip install demucs` (pulls in PyTorch) and ffmpeg on PATH, and internet
access the first time to download the pretrained model weights (cached
under ~/.cache/torch afterwards).

Stub mode (--stub): NOT REAL SEPARATION. For automated tests and sandboxes
with no internet/Demucs only - a fast ffmpeg-only placeholder that exercises
the whole job pipeline (spawn, progress, result, file moves, DB rows). The
"vocals" stem is just the mix band-passed to the voice range and the
"instrumental" is the mix with that band notched down; neither is a real
separation. The result line carries "stub": true, which the server stores in
ai_jobs.is_stub and uses to label the version "AI Generated (Stub - Test
Only, Not Real Separation)" so it can never be mistaken for the real thing.
Never enable it in a real venue deployment.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import wave
from typing import Any, Callable, NoReturn

VOCALS_FILENAME = "vocals.wav"
INSTRUMENTAL_FILENAME = "instrumental.wav"


# ---------------------------------------------------------------------------
# Protocol helpers
# ---------------------------------------------------------------------------

def _claim_protocol_stdout():
    """Keeps the real stdout for protocol lines only.

    Libraries print to stdout on their own (torch.hub announces model
    downloads there, for one), so fd 1 - and sys.stdout - are pointed at
    stderr for everything else, including writes from native code.
    """
    protocol = os.fdopen(os.dup(sys.stdout.fileno()), "w", encoding="utf-8")
    sys.stdout.flush()
    os.dup2(sys.stderr.fileno(), sys.stdout.fileno())
    sys.stdout = sys.stderr
    return protocol


_protocol_out = _claim_protocol_stdout()


def emit(message: dict[str, Any]) -> None:
    _protocol_out.write(json.dumps(message) + "\n")
    _protocol_out.flush()


_last_percent = -1


def progress(percent: float) -> None:
    """Report progress; whole numbers only, never going backwards, no duplicates."""
    global _last_percent
    value = max(0, min(100, int(percent)))
    if value <= _last_percent:
        return
    _last_percent = value
    emit({"type": "progress", "percent": value})


def log(message: str) -> None:
    sys.stderr.write(f"[separate_vocals] {message}\n")
    sys.stderr.flush()


class SeparationError(Exception):
    """A failure with a message fit to show an admin as-is."""


def fail(message: str, exit_code: int = 1) -> NoReturn:
    emit({"type": "error", "message": message})
    sys.exit(exit_code)


# ---------------------------------------------------------------------------
# Stub mode - ffmpeg-only placeholder, clearly NOT real separation
# ---------------------------------------------------------------------------

def run_ffmpeg(args: list[str]) -> None:
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", *args],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        text=True,
    )
    if proc.returncode != 0:
        detail = (proc.stderr or "").strip()
        if detail:
            log(detail)
        raise SeparationError(
            "ffmpeg could not process the source audio"
            + (f": {detail.splitlines()[-1]}" if detail else f" (exit code {proc.returncode})")
        )


def separate_stub(input_path: str, out_dir: str) -> tuple[str, str]:
    if shutil.which("ffmpeg") is None:
        raise SeparationError("Stub AI separation needs ffmpeg on PATH, and it wasn't found.")

    log("STUB MODE - producing placeholder stems with ffmpeg filters; this is NOT real vocal separation")
    vocals_path = os.path.join(out_dir, VOCALS_FILENAME)
    instrumental_path = os.path.join(out_dir, INSTRUMENTAL_FILENAME)
    output_format = ["-vn", "-ac", "2", "-ar", "44100", "-c:a", "pcm_s16le"]

    progress(10)
    # "Vocals": the mix limited to the core voice band.
    run_ffmpeg(["-i", input_path, "-af", "highpass=f=200,lowpass=f=3500", *output_format, vocals_path])
    progress(50)
    # "Instrumental": the mix with the voice band notched down.
    run_ffmpeg(["-i", input_path, "-af", "equalizer=f=1000:t=o:w=2:g=-18", *output_format, instrumental_path])
    progress(90)
    return vocals_path, instrumental_path


# ---------------------------------------------------------------------------
# Real mode - Demucs
# ---------------------------------------------------------------------------

def write_wav_pcm16(path: str, samples: Any, samplerate: int) -> None:
    """Writes a (channels, frames) float tensor in [-1, 1] as 16-bit PCM WAV.

    Done with the stdlib `wave` module rather than torchaudio so saving
    doesn't depend on which torchaudio I/O backend happens to be installed.
    """
    # Same clipping policy as `demucs` CLI's default ("rescale"): scale the
    # whole stem down rather than hard-clip if it peaks above full scale.
    peak = float(samples.abs().max())
    if peak > 1.0:
        samples = samples / (1.01 * peak)
    pcm = (samples.clamp(-1.0, 1.0) * 32767.0).round().short()
    interleaved = pcm.t().contiguous().cpu().numpy().tobytes()
    with wave.open(path, "wb") as wav_file:
        wav_file.setnchannels(int(samples.shape[0]))
        wav_file.setsampwidth(2)
        wav_file.setframerate(samplerate)
        wav_file.writeframes(interleaved)


def install_progress_hook(model: Any, start: float, end: float) -> None:
    """Maps Demucs' internal per-chunk tqdm loop onto our progress protocol.

    demucs.apply.apply_model(progress=True) wraps its chunk futures in
    `tqdm.tqdm(...)`, once per sub-model of a BagOfModels. We swap that for
    an iterator that reports how far through all sub-models we are. Purely
    cosmetic: if the Demucs internals differ, separation still works, just
    with coarser progress.
    """
    try:
        import demucs.apply as demucs_apply
    except ImportError:
        return

    sub_models = len(getattr(model, "models", [])) or 1
    state = {"started": 0}

    def tracking_tqdm(iterable: Any, *args: Any, **kwargs: Any) -> Any:
        index = state["started"]
        state["started"] += 1
        items = list(iterable)
        total = max(1, len(items))
        for done, item in enumerate(items, start=1):
            yield item
            fraction = (min(index, sub_models - 1) + done / total) / sub_models
            progress(start + (end - start) * fraction)

    class _TqdmShim:
        tqdm = staticmethod(tracking_tqdm)

    demucs_apply.tqdm = _TqdmShim  # type: ignore[attr-defined]


def separate_demucs(input_path: str, out_dir: str) -> tuple[str, str]:
    try:
        import torch
        from demucs.apply import apply_model
        from demucs.audio import AudioFile
        from demucs.pretrained import get_model
    except ImportError as err:
        raise SeparationError(
            "Demucs is not installed for this Python interpreter "
            f"({sys.executable}) - run `pip install demucs` (see PYTHON_EXECUTABLE). ({err})"
        ) from err
    if shutil.which("ffmpeg") is None:
        raise SeparationError("AI separation needs ffmpeg on PATH to decode the source audio, and it wasn't found.")

    model_name = os.environ.get("DEMUCS_MODEL", "htdemucs")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    log(f"loading Demucs model {model_name!r} on {device}")
    progress(5)
    try:
        model = get_model(model_name)
    except Exception as err:  # network failure on first download, unknown model name, ...
        raise SeparationError(
            f"Could not load the Demucs model {model_name!r} - the first run needs internet access to "
            f"download it. ({err})"
        ) from err
    model.cpu()
    model.eval()
    if "vocals" not in model.sources:
        raise SeparationError(f"Demucs model {model_name!r} has no 'vocals' stem (sources: {model.sources}).")
    progress(10)

    log(f"decoding {input_path}")
    try:
        # Same loader the demucs CLI uses: ffmpeg-backed, resamples/remixes
        # to what the model expects, and accepts video containers too.
        wav = AudioFile(input_path).read(streams=0, samplerate=model.samplerate, channels=model.audio_channels)
    except Exception as err:
        raise SeparationError(f"Could not decode the source audio ({err}).") from err
    if wav.numel() == 0:
        raise SeparationError("The source audio is empty.")
    progress(15)

    # Normalize like the demucs CLI does, and undo it on the outputs.
    ref = wav.mean(0)
    ref_mean = ref.mean()
    ref_std = ref.std() + 1e-8
    normalized = (wav - ref_mean) / ref_std

    install_progress_hook(model, start=15, end=90)
    log("separating")
    with torch.no_grad():
        sources = apply_model(
            model,
            normalized[None],
            device=device,
            shifts=1,
            split=True,
            overlap=0.25,
            progress=True,
        )[0]
    sources = sources * ref_std + ref_mean

    vocals_index = model.sources.index("vocals")
    vocals = sources[vocals_index]
    # Two-stem mode, as in `demucs --two-stems vocals`: everything that isn't
    # the vocal stem, summed.
    instrumental = sum(sources[i] for i in range(len(model.sources)) if i != vocals_index)

    progress(92)
    vocals_path = os.path.join(out_dir, VOCALS_FILENAME)
    instrumental_path = os.path.join(out_dir, INSTRUMENTAL_FILENAME)
    write_wav_pcm16(vocals_path, vocals, model.samplerate)
    write_wav_pcm16(instrumental_path, instrumental, model.samplerate)
    return vocals_path, instrumental_path


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

USAGE = "usage: separate_vocals.py <input_path> <out_dir> [--stub]"


def main(argv: list[str]) -> None:
    flags = [a for a in argv if a.startswith("--")]
    positional = [a for a in argv if not a.startswith("--")]
    unknown = [f for f in flags if f != "--stub"]
    if len(positional) != 2 or unknown:
        log(USAGE)
        fail(f"AI worker was invoked incorrectly ({USAGE}).", exit_code=2)

    stub = "--stub" in flags
    input_path = os.path.abspath(positional[0])
    out_dir = os.path.abspath(positional[1])

    if not os.path.isfile(input_path):
        fail("The original-vocal audio file for this song is missing from the media folder.")

    separate: Callable[[str, str], tuple[str, str]] = separate_stub if stub else separate_demucs
    try:
        os.makedirs(out_dir, exist_ok=True)
        progress(0)
        vocals_path, instrumental_path = separate(input_path, out_dir)
        for produced in (vocals_path, instrumental_path):
            if not os.path.isfile(produced) or os.path.getsize(produced) == 0:
                raise SeparationError(f"Separation finished but produced no output for {os.path.basename(produced)}.")
    except SeparationError as err:
        log(f"failed: {err}")
        fail(str(err))
    except Exception as err:  # anything unexpected still gets an honest terminal line
        import traceback

        traceback.print_exc(file=sys.stderr)
        fail(f"AI separation failed unexpectedly: {type(err).__name__}: {err}")

    progress(99)
    emit(
        {
            "type": "result",
            "vocalsPath": vocals_path,
            "instrumentalPath": instrumental_path,
            "stub": stub,
        }
    )


if __name__ == "__main__":
    main(sys.argv[1:])
