import { z } from "zod";
import { CHAT_MESSAGE_LIMIT } from "../shared/types.js";

export const submitSchema = z.object({
  topics: z.tuple([z.string().max(150), z.string().max(150)]),
});
export const voteSchema = z.object({ id: z.string().uuid() });
export const chatSchema = z.object({
  text: z.string().trim().min(1).max(CHAT_MESSAGE_LIMIT),
});
export const producerSchema = z
  .object({
    action: z.enum(["opener", "skip", "hold", "resume", "reject", "standby", "cut"]),
    id: z.string().uuid().optional(),
  })
  .refine(({ action, id }) => action !== "reject" || Boolean(id));

export function stationSession(cookie: string | null | undefined) {
  return cookie?.match(
    /(?:^|;\s*)davyjones_session=([a-f\d-]{36})(?:;|$)/i,
  )?.[1];
}
