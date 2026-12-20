import { expect, it } from "vitest";
import { runLocal } from "./ssh";

it("drops both streams and fails closed when a local process exceeds a combined output limit", async () => {
  const result = await runLocal(process.execPath, ["-e", 'process.stdout.write("already saw a valid-looking marker");process.stderr.write("x".repeat(55));'], {
    maxOutputBytes: 64, timeout: 4_000,
  });
  expect(result).toEqual({ code: null, stdout: "", stderr: "Process output exceeded the limit.", approvalUrl: null });
});

it("accepts exact-budget output from both streams and leaves other callers unchanged", async () => {
  const args = ["-e", 'process.stdout.write("hello");process.stderr.write("world")'];
  for (const maxOutputBytes of [10, undefined]) {
    const result = await runLocal(process.execPath, args, { maxOutputBytes, timeout: 4_000 });
    expect(result).toEqual({ code: 0, stdout: "hello", stderr: "world", approvalUrl: null });
  }
});
