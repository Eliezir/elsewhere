import { z } from "zod";
import { LinkSleepSchema } from "./hostSleep";
import { VmTargetSchema } from "./worktree";

const PortNumber = z.number().int().min(1).max(65535);

export const VmPortsInputSchema = z.object({
  target: VmTargetSchema,
  autoForward: z.boolean(),
});
export type VmPortsInput = z.infer<typeof VmPortsInputSchema>;

export const PortForwardStateSchema = z.enum(["off", "active", "remapped", "failed"]);
export type PortForwardState = z.infer<typeof PortForwardStateSchema>;

export const VmPortSchema = z.object({
  port: PortNumber,
  process: z.string(),
  pid: z.number().int().nullable(),
  cwd: z.string().nullable(),
  branch: z.string().nullable(),
  kind: z.enum(["project", "service"]),
  state: PortForwardStateSchema,
  localPort: PortNumber.nullable(),
  busyBy: z.string().nullable(),
  pinKey: z.string(),
  pinnedLocal: PortNumber.nullable(),
});
export type VmPort = z.infer<typeof VmPortSchema>;

export const VmPortsSchema = z.object({
  reachable: z.boolean(),
  error: z.string().nullable(),
  approvalUrl: z.string().nullable(),
  ports: z.array(VmPortSchema),
});
export type VmPorts = z.infer<typeof VmPortsSchema>;

export const PortForwardToggleSchema = z.object({
  target: VmTargetSchema,
  port: PortNumber,
  enabled: z.boolean(),
});
export type PortForwardToggle = z.infer<typeof PortForwardToggleSchema>;

export const KillPortSchema = z.object({
  target: VmTargetSchema,
  port: PortNumber,
  force: z.boolean(),
});
export type KillPortInput = z.infer<typeof KillPortSchema>;

export const KillPortResultSchema = z.object({
  ok: z.boolean(),
  message: z.string().nullable(),
});
export type KillPortResult = z.infer<typeof KillPortResultSchema>;

export const ForwardConfigSchema = z.object({
  target: VmTargetSchema.nullable(),
  profileId: z.string().min(1).max(200).optional(),
  autoForward: z.boolean(),
  kind: z.enum(["pc", "vm"]).optional(),
  name: z.string().max(80).optional(),
  mac: z.string().max(32).optional(),
});
export type ForwardConfig = z.infer<typeof ForwardConfigSchema>;

export const LinkStateSchema = z.enum(["unknown", "ok", "approval", "offline"]);
export type LinkState = z.infer<typeof LinkStateSchema>;

export const LinkStatusSchema = z.object({
  state: LinkStateSchema,
  target: VmTargetSchema.nullable().optional(),
  profileId: z.string().min(1).max(200).optional(),
  canWake: z.boolean().optional(),
  sleep: LinkSleepSchema.nullable().optional(),
  approvalUrl: z.string().nullable(),
  message: z.string().nullable(),
});
export type LinkStatus = z.infer<typeof LinkStatusSchema>;

export const AppPrefsSchema = z.object({
  startAtLogin: z.boolean(),
  runInBackground: z.boolean(),
  showInMenuBar: z.boolean(),
  hideFromDock: z.boolean().default(false),
  notifyUnreachable: z.boolean().default(true),
  notifyDisk: z.boolean().default(true),
  notifyPorts: z.boolean().default(true),
  diskWarn: z.number().int().min(50).max(95).default(80),
});
export type AppPrefs = z.infer<typeof AppPrefsSchema>;

export type WakeMethod = "lan" | "alexa";

export type WakeCheckResult =
  | { status: "confirmed" }
  | { status: "approval"; url: string }
  | { status: "unconfirmed"; message: string; retryable?: true };

export const WakeInputSchema = z.object({
  mac: z.string().regex(/^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/, "Use the format aa:bb:cc:dd:ee:ff"),
});
export type WakeInput = z.infer<typeof WakeInputSchema>;

export const WakeResultSchema = z.object({
  ok: z.boolean(),
  sent: z.number(),
  error: z.string().nullable(),
});
export type WakeResult = z.infer<typeof WakeResultSchema>;

export const PortPinSchema = z.object({
  key: z.string().min(1).max(400),
  local: z.number().int().min(1024).max(65535).nullable(),
});
export type PortPin = z.infer<typeof PortPinSchema>;

export const LocalPortSchema = z.number().int().min(1024).max(65535);

export const VmStorageInputSchema = z.object({ target: VmTargetSchema });
export type VmStorageInput = z.infer<typeof VmStorageInputSchema>;

export const StorageKindSchema = z.enum(["worktree", "hub", "home"]);
export type StorageKind = z.infer<typeof StorageKindSchema>;

export const StorageEntrySchema = z.object({
  path: z.string(),
  bytes: z.number().min(0),
  kind: StorageKindSchema,
});
export type StorageEntry = z.infer<typeof StorageEntrySchema>;

export const VmStorageSchema = z.object({
  reachable: z.boolean(),
  error: z.string().nullable(),
  diskUsedBytes: z.number().min(0),
  diskTotalBytes: z.number().min(0),
  entries: z.array(StorageEntrySchema),
});
export type VmStorage = z.infer<typeof VmStorageSchema>;
