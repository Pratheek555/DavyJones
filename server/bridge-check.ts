import { samples } from "../shared/episodes.js";
import { produce } from "./newsroom.js";
import { createCreativeRuntime } from "./creative.js";

const room = createCreativeRuntime();
const config = room.config();
if (!config.enabled || !config.local || config.requestLimit < 3) {
  throw new Error(
    "Enable the local creative room with at least three requests.",
  );
}
const draft = produce(samples[1]!)!;
const output = await room.enhance(draft, (from, to, message) => {
  console.log(`${from} → ${to}\n${message}`);
});
if (!output.editorial?.reason.includes("Multi-agent creative room")) {
  process.exitCode = 1;
} else {
  console.log(output.editorial.reason);
}
