import { EventEmitter } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ spawn: vi.fn(), listen: vi.fn(), runSsh: vi.fn() }));
vi.mock("node:child_process", () => ({ spawn: mocks.spawn }));
vi.mock("node:net", () => ({ createServer: () => ({
  once: () => undefined,
  close: (done: () => void) => done(),
  listen: (_port: number, _host: string, done: () => void) => mocks.listen(done),
}) }));
vi.mock("./ssh", () => ({ runSsh: mocks.runSsh, runLocal: vi.fn(), sshBaseArgs: () => [], describeSshFailure: () => "offline" }));

const A = { host: "a", user: "dev" };
const B = { host: "b", user: "dev" };
const listing = [{ port: 5173, key: "/project|5173" }];
const stdout = 'LISTEN 0 511 127.0.0.1:5173 0.0.0.0:* users:(("node",pid=1,fd=20))\n@@CWDS\n1 /project\n@@BRANCHES\n1 main\n';

function fakeChild() {
  return Object.assign(new EventEmitter(), { kill: vi.fn() });
}

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv("VMC_HOME", await mkdtemp(join(tmpdir(), "vmc-forward-race-")));
  mocks.listen.mockImplementation((done: () => void) => done());
  mocks.spawn.mockImplementation(fakeChild);
});
afterEach(() => vi.unstubAllEnvs());

it("discards a stale SSH listing before it can reconcile ports", async () => {
  const { getVmPorts } = await import("./vmPorts");
  const { setForwardTarget, forwardState } = await import("./forwards");
  setForwardTarget(A);
  let resolve!: (value: { code: number; stdout: string }) => void;
  mocks.runSsh.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  let current = true;
  const previous = getVmPorts(A, true, () => current);
  expect(mocks.runSsh).toHaveBeenCalledWith(A, expect.any(String), { timeout: 20000, strictHostKey: true });
  current = false;
  setForwardTarget(B);
  setForwardTarget(A);
  resolve({ code: 0, stdout });
  await previous;
  expect(mocks.spawn).not.toHaveBeenCalled();
  expect(forwardState(5173)).toMatchObject({ state: "off", localPort: null });
});

it("clears existing tunnels and ignores a stale pending port allocation when it resumes", async () => {
  const { setForwardTarget, reconcileForwards, targetForwardPort, forwardState, loadPins } = await import("./forwards");
  await loadPins();
  setForwardTarget(A);
  await reconcileForwards(A, listing, true);
  const existing = mocks.spawn.mock.results[0]?.value as ReturnType<typeof fakeChild>;
  expect(targetForwardPort(A, 5173)).toBe(5173);
  setForwardTarget(B);
  expect(existing.kill).toHaveBeenCalledWith("SIGTERM");
  expect(forwardState(5173)).toMatchObject({ state: "off", localPort: null });

  const pending: (() => void)[] = [];
  mocks.listen.mockImplementation((done: () => void) => pending.push(done));
  const previous = reconcileForwards(B, listing, true);
  await vi.waitFor(() => expect(pending).toHaveLength(3));
  setForwardTarget(A);
  mocks.listen.mockImplementation((done: () => void) => done());
  await reconcileForwards(A, listing, true);
  for (const done of pending) done();
  await previous;
  expect(mocks.spawn).toHaveBeenCalledTimes(2);
  expect(targetForwardPort(A, 5173)).toBe(5173);
  expect(targetForwardPort(B, 5173)).toBeNull();
  const current = mocks.spawn.mock.results[1]?.value as ReturnType<typeof fakeChild>;
  existing.emit("exit");
  expect(current.kill).not.toHaveBeenCalled();
  expect(targetForwardPort(A, 5173)).toBe(5173);
});
