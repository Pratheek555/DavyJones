import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createCreativeRuntime } from "./creative.js";
import { localStage } from "./local-bridge.js";
import { samples } from "../shared/episodes.js";
import { produce } from "./newsroom.js";

test("local bridge pipes drafts through both CLIs, isolates children and reserves a complete pass", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "bridge-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const log = join(dir, "calls");
  const cli = join(dir, "fake.cjs");
  await writeFile(
    cli,
    `#!/usr/bin/env node
const fs=require("node:fs");
const args=process.argv.slice(2);
const codex=args[0]==="exec";
if(process.env.ADMIN_SECRET || process.env.CREATIVE_API_KEY || process.env.OPENAI_API_KEY) process.exit(1);
if(!args.includes("--sandbox") || (codex ? !args.includes("read-only") : !args.includes("--disable-slash-commands"))) process.exit(2);
const prompt=codex?fs.readFileSync(0,"utf8"):args.at(-1);
const data=JSON.parse(prompt.trim().split("\\n").at(-1));
const stage=data.revisions?"editor":data.candidates?"skeptic":"showrunner";
fs.appendFileSync(${JSON.stringify(log)},stage+" "+args[args.indexOf("--model")+1]+"\\n");
const lines=id=>data.dialogueSlots.map(s=>({cueId:s.cueId,text:id==="a"?"Penguins rent velvet slippers from volcanic bellhops.":"Steam inspectors march across the snow wearing tiny hats."}));
const output={evidenceIds:data.evidenceIds};
if(stage==="showrunner")output.candidates=["a","b"].map(id=>({id,angle:"A very tiny hotel",lines:lines(id)}));
if(stage==="skeptic")output.revised=data.candidates.map(({id,lines})=>({id,lines,critique:"Tighten the timing."}));
if(stage==="editor")Object.assign(output,{selectedId:"a",review:"The slippers make a sharper sight gag.",lines:data.revisions[0].lines});
if(codex)fs.writeFileSync(args[args.indexOf("--output-last-message")+1],JSON.stringify(output));
else console.log(JSON.stringify(output));
`,
    { mode: 0o700 },
  );
  const runtime = createCreativeRuntime({
    env: {
      CREATIVE_TRANSPORT: "local",
      CREATIVE_AGENTS_ENABLED: "true",
      CREATIVE_CODEX_BIN: cli,
      CREATIVE_AGY_BIN: cli,
      CREATIVE_REQUEST_LIMIT: "3",
    },
  });
  const episode = produce(samples[1]!)!;
  const [result, skipped] = await Promise.all([
    runtime.enhance(episode),
    runtime.enhance(episode),
  ]);
  assert.deepEqual(skipped, episode);
  assert.match(result.editorial!.reason, /Multi-agent creative room/);
  assert.deepEqual(result.evidence, episode.evidence);
  assert.equal(runtime.stats().usedRequests, 3);
  assert.equal(
    await readFile(log, "utf8"),
    "showrunner gpt-6.3-astra\nskeptic gemini-helium-low\neditor gpt-6.3-astra\n",
  );
});

test("cancelled, unavailable and invalid providers fail closed without contacting the gateway", async () => {
  const env = {
    CREATIVE_TRANSPORT: "local",
    CREATIVE_AGENTS_ENABLED: "true",
    CREATIVE_REQUEST_LIMIT: "3",
    CREATIVE_CODEX_BIN: "/missing/cli",
    CREATIVE_GATEWAY_URL: "https://example.invalid",
    CREATIVE_API_KEY: "unused",
  };
  let calls = 0;
  const runtime = createCreativeRuntime({
    env,
    fetch: async () => {
      calls++;
      throw new Error();
    },
  });
  const episode = produce(samples[1]!)!;
  assert.deepEqual(await runtime.enhance(episode), episode);
  assert.equal(calls, 0);
  assert.equal(runtime.stats().remainingRequests, 2);
  await assert.rejects(
    localStage(env, "other:invalid", "", {}, AbortSignal.timeout(500)),
    /Invalid local model/,
  );
  await assert.rejects(
    localStage(env, "codex:test", "", {}, AbortSignal.abort()),
    /abort/i,
  );
});

test("deadline stops a hanging CLI and cleans the working directory", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "bridge-timeout-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bin = join(dir, "cli");
  await writeFile(
    bin,
    '#!/bin/sh\npwd > "' + join(dir, "cwd") + '"\nsleep 30\n',
    { mode: 0o700 },
  );
  await assert.rejects(
    localStage(
      { CREATIVE_AGY_BIN: bin },
      "antigravity:test",
      "",
      {},
      AbortSignal.timeout(300),
    ),
    /did not complete/,
  );
  const cwd = (await readFile(join(dir, "cwd"), "utf8")).trim();
  await assert.rejects(readFile(join(cwd, ".")), { code: "ENOENT" });
});
