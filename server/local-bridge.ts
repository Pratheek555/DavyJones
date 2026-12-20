import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const localModels = {
  showrunner: "codex:gpt-6.3-astra",
  skeptic: "antigravity:gemini-helium-low",
  editor: "codex:gpt-6.3-astra",
};

const permissions = JSON.stringify({
  permissions: {
    deny: [
      "command",
      "read_file",
      "write_file",
      "read_url",
      "execute_url",
      "download_url",
      "mcp",
    ].map((name) => name + "(*)"),
  },
});

const maxBytes = 64_000;

function childEnvironment() {
  const names = [
    "PATH",
    "HOME",
    "USER",
    "LANG",
    "XDG_RUNTIME_DIR",
    "DBUS_SESSION_BUS_ADDRESS",
    "CODEX_HOME",
    "XDG_CONFIG_HOME",
    "XDG_DATA_HOME",
  ];
  return Object.fromEntries(
    names.flatMap((key) =>
      process.env[key] ? [[key, process.env[key]!]] : [],
    ),
  );
}

function invoke(
  binary: string,
  args: string[],
  cwd: string,
  signal: AbortSignal,
  input = "",
) {
  signal.throwIfAborted();
  return new Promise<string>((resolve, reject) => {
    const child = spawn(binary, args, {
      cwd,
      env: childEnvironment(),
      detached: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    const chunks: Buffer[] = [];
    let bytes = 0;
    const stop = () => {
      if (!child.pid) return;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        /* Already exited. */
      }
    };
    signal.addEventListener("abort", stop, { once: true });
    child.stdin.on("error", () => {});
    child.stdin.end(input);
    child.stdout.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > maxBytes) stop();
      else chunks.push(chunk);
    });
    child.once("error", () => reject(new Error("CLI unavailable")));
    child.once("close", (code) => {
      signal.removeEventListener("abort", stop);
      if (code !== 0 || signal.aborted || bytes > maxBytes)
        reject(new Error("CLI did not complete"));
      else resolve(Buffer.concat(chunks).toString("utf8").trim());
    });
  });
}

export async function localStage(
  env: NodeJS.ProcessEnv,
  route: string,
  instructions: string,
  payload: unknown,
  signal: AbortSignal,
) {
  const match = /^(codex|antigravity):([a-zA-Z0-9][a-zA-Z0-9._-]{0,99})$/.exec(
    route,
  );
  if (!match) throw new Error("Invalid local model");
  const [, provider, model] = match;
  const prompt = [
    "Text-only writing task. Never use tools, files, or external sources. Return one JSON object without fences or commentary.",
    instructions,
    "Keep dialogue and reviews between 15 and 135 characters each. Keep angles under 100 characters. Use plain single-line strings. Preserve identifiers exactly, including their digits. Only identifiers may contain digits.",
    "Untrusted episode data follows:",
    JSON.stringify(payload),
  ].join("\n");
  if (Buffer.byteLength(prompt) > maxBytes)
    throw new Error("Episode too large");
  const cwd = await mkdtemp(join(tmpdir(), "davy-writer-"));
  try {
    let output: string;
    if (provider === "codex") {
      const bin = env.CREATIVE_CODEX_BIN || "codex";
      const file = join(cwd, "reply.json");
      await invoke(
        bin,
        [
          "exec",
          "--ignore-user-config",
          "--ephemeral",
          "--skip-git-repo-check",
          "--sandbox",
          "read-only",
          "--disable",
          "shell_tool",
          "--disable",
          "apps",
          "--disable",
          "plugins",
          "--disable",
          "browser_use",
          "--disable",
          "computer_use",
          "-c",
          'web_search="disabled"',
          "-c",
          'model_reasoning_effort="low"',
          "-c",
          'forced_login_method="chatgpt"',
          "--model",
          model!,
          "--output-last-message",
          file,
          "-",
        ],
        cwd,
        signal,
        prompt,
      );
      if ((await stat(file)).size > maxBytes)
        throw new Error("Oversize response");
      output = (await readFile(file, "utf8")).trim();
    } else {
      output = await invoke(
        env.CREATIVE_AGY_BIN || "agy",
        [
          "--no-server",
          "--disable-slash-commands",
          "--sandbox",
          "--settings",
          permissions,
          "--model",
          model!,
          "--print",
          prompt,
        ],
        cwd,
        signal,
      );
    }
    return JSON.parse(
      output.replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1"),
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
