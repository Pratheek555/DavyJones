"""Render dialogue locally from the same two voices as the bundled pilots."""
import io
import json
import subprocess
import sys
import wave
from pathlib import Path
from piper import PiperVoice

voices = {}
durations = []
for i, cue in enumerate(json.load(sys.stdin)):
    speaker = cue["speaker"]
    if speaker == "none":
        durations.append(cue["durationMs"])
        continue
    if speaker not in voices:
        model = "en_GB-alan" if speaker == "host" else "en_US-lessac"
        voices[speaker] = PiperVoice.load(f"data/voices/{model}-medium.onnx")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        voices[speaker].synthesize_wav(cue["text"], out)
    with wave.open(io.BytesIO(buf.getvalue()), "rb") as source:
        durations.append(round(1000 * source.getnframes() / source.getframerate()) + 650)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-b:a", "64k",
                    str(Path(sys.argv[1]) / f"{i}.mp3")], input=buf.getvalue(), check=True)
print(json.dumps(durations))
