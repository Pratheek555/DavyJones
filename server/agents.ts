import { z } from "zod";
import type { Episode } from "../shared/types.js";

export const objectives = {
  Scout: "Find fresh cross-topic leads when the broadcast queue needs a show.",
  Researcher:
    "Verify links at recorded revisions and favor less familiar bridges.",
  Showrunner: "Pitch distinct story formats and redraft challenged cases.",
  Skeptic: "Challenge weak scores and repeated premises before production.",
  Director: "Vary the lineup and release only verified shows.",
  Editor: "Choose the strongest viable draft after review.",
  Writer:
    "Prepare the chosen script and voice without repeating recent dialogue.",
  Verifier: "Check timing and evidence IDs and fall back on invalid output.",
};

export type Role = keyof typeof objectives;
export const roles = Object.keys(objectives) as Role[];

export type Assignment = {
  role: Role;
  from: Role | "Audience" | "Station";
  at: number;
  message: string;
};

export type Work = {
  assignment: Assignment;
  template?: Episode;
  draft?: Episode;
  original?: Episode;
  revision?: "quality" | "variety";
  prepared?: Episode;
  cleared?: Episode;
  writerStarted?: boolean;
};

export const memoryLimit = 12;
export const memorySchema = z.object({
  caseId: z.string(),
  at: z.number(),
  decision: z.string(),
  topics: z.tuple([z.string(), z.string()]),
  format: z.string().optional(),
  bridge: z.string().optional(),
  premise: z.string().optional(),
});
export type Memory = z.infer<typeof memorySchema>;

export function challenge(draft: Episode, memory: Memory[]) {
  const editorial = draft.editorial;
  if (!editorial) return;
  if (editorial.score < 82)
    return `Score ${editorial.score}/100 is below 82. Try another format.`;
  if (
    editorial.pitches[0] &&
    memory.some((note) => note.premise === editorial.pitches[0])
  )
    return "This premise was pitched recently. Try another format.";
}

export function chooseDraft(
  first: Episode,
  next: Episode,
  reason: Work["revision"],
  memory: Memory[],
) {
  const a = first.editorial;
  const b = next.editorial;
  if (!a || !b || a.format === b.format) return first;
  if (
    a.score === b.score &&
    reason !== "variety" &&
    memory[0]?.format === b.format
  )
    return first;
  // Never sacrifice more than five points solely to vary the running order.
  return b.score >= a.score - (reason === "variety" ? 5 : 0) ? next : first;
}
