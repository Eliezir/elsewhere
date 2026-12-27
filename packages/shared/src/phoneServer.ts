import { z } from "zod";
import { VmTargetSchema } from "./worktree";

export const PhoneControlSchema = z.object({ target: VmTargetSchema, action: z.enum(["status", "on", "off", "code", "unpair"]) });
export type PhoneControl = z.infer<typeof PhoneControlSchema>;

export type PhoneServer =
  | { state: "on"; /** The pairing QR code as an image, only for `code`. */ code?: string }
  | { state: "off" }
  | { state: "stopped" }
  | { state: "unavailable"; message: string };
