import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { basename } from "node:path";
import type { Episode } from "../shared/types.js";

export async function narrate(episode: Episode, signal: AbortSignal) {
  const python = "data/voices/.venv/bin/python";
  if (!existsSync(python) || episode.cues.some((c) => c.audioUrl))
    return episode;
  await mkdir("audio", { recursive: true });
  const dir = await mkdtemp("audio/desk-");
  try {
    const durations = await new Promise<number[]>((resolve, reject) => {
      const child = execFile(
        python,
        ["server/narrate.py", dir],
        { signal, timeout: 45000 },
        (error, stdout) => {
          if (error) return reject(error);
          try {
            resolve(JSON.parse(stdout));
          } catch (err) {
            reject(err);
          }
        },
      );
      child.stdin?.on("error", reject);
      child.stdin?.end(JSON.stringify(episode.cues));
    });
    if (
      durations.length !== episode.cues.length ||
      durations.some((n) => !Number.isFinite(n) || n <= 0) ||
      durations.reduce((n, d) => n + d, 0) > 120000
    )
      throw new Error("Voice timing exceeds program slot");
    let startMs = 0;
    return {
      ...episode,
      cues: episode.cues.map((cue, i) => {
        const durationMs = durations[i]!;
        const next = {
          ...cue,
          startMs,
          durationMs,
          audioUrl:
            cue.speaker === "none"
              ? undefined
              : `/audio/${basename(dir)}/${i}.mp3`,
        };
        startMs += durationMs;
        return next;
      }),
    };
  } catch {
    await rm(dir, { recursive: true, force: true });
    return episode;
  }
}
