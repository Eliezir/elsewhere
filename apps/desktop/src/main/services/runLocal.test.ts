import { expect, it } from "vitest";
import { runLocal } from "./ssh";

it.runIf(process.platform !== "win32")("also ends what the command started when time runs out", async () => {
  const started = Date.now();
  const result = await runLocal("/bin/sh", ["-s"], { input: "sleep 20 | cat\n", timeout: 200, group: true });
  expect(result.code).toBeNull();
  expect(Date.now() - started).toBeLessThan(5_000);
});
