import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createActionController, type ActionOptions, type ActionSnapshot } from "./actionController";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup<R>(fn: () => Promise<R>, options: ActionOptions<R> = {}) {
  const changes: ActionSnapshot<R>[] = [];
  const controller = createActionController<[], R>(() => fn, () => options, (snapshot) => changes.push(snapshot));
  return { controller, changes, snapshot: () => controller.getSnapshot() };
}

describe("useAction state machine", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("goes idle → loading → success, holds the button 1.6 s and clears the message after 6 s", async () => {
    const job = deferred<string>();
    const { controller, snapshot } = setup(() => job.promise, { loadingMessage: "Sending…", successMessage: (value) => `Sent ${value}.` });

    expect(snapshot().state).toBe("idle");
    const running = controller.run();
    expect(snapshot()).toMatchObject({ state: "loading", buttonState: "loading", message: "Sending…" });

    job.resolve("ok");
    await expect(running).resolves.toMatchObject({ state: "success", message: "Sent ok.", value: "ok" });
    expect(snapshot()).toMatchObject({ state: "success", buttonState: "success", message: "Sent ok.", value: "ok" });

    vi.advanceTimersByTime(1599);
    expect(snapshot().buttonState).toBe("success");
    vi.advanceTimersByTime(1);
    expect(snapshot()).toMatchObject({ state: "success", buttonState: "idle", message: "Sent ok." });

    vi.advanceTimersByTime(6000 - 1600);
    expect(snapshot()).toMatchObject({ state: "idle", buttonState: "idle", message: undefined });
  });

  it("maps a resolved value to a warning or error outcome that stays until the next run", async () => {
    const { controller, snapshot } = setup(async () => "unsupported", {
      resolve: (value) => (value === "unsupported" ? { state: "warning", message: "Unavailable here." } : "Sent."),
    });

    await controller.run();
    expect(snapshot()).toMatchObject({ state: "warning", buttonState: "idle", message: "Unavailable here." });
    vi.advanceTimersByTime(60_000);
    expect(snapshot()).toMatchObject({ state: "warning", message: "Unavailable here." });
  });

  it("reports a thrown error with its message, or the mapped message", async () => {
    const failing = setup(async () => {
      throw new Error("Bridge closed");
    });
    await expect(failing.controller.run()).resolves.toMatchObject({ state: "error", message: "Bridge closed" });
    expect(failing.snapshot()).toMatchObject({ state: "error", buttonState: "idle", message: "Bridge closed" });
    expect(failing.snapshot().error).toBeInstanceOf(Error);
    vi.advanceTimersByTime(60_000);
    expect(failing.snapshot().state).toBe("error");

    const mapped = setup(
      async () => {
        throw new Error("raw");
      },
      { reject: () => "The system could not show the test notification." },
    );
    await mapped.controller.run();
    expect(mapped.snapshot()).toMatchObject({ state: "error", message: "The system could not show the test notification." });
  });

  it("ignores a run that a newer run overtook", async () => {
    const first = deferred<string>();
    const second = deferred<string>();
    const jobs = [first, second];
    const { controller, snapshot } = setup(() => jobs.shift()!.promise, { successMessage: (value) => value });

    const firstRun = controller.run();
    const secondRun = controller.run();

    second.resolve("second");
    await expect(secondRun).resolves.toMatchObject({ state: "success", message: "second" });

    first.resolve("first");
    await expect(firstRun).resolves.toBeUndefined();
    expect(snapshot()).toMatchObject({ state: "success", message: "second", value: "second" });

    // A stale failure is ignored too.
    const third = deferred<string>();
    const fourth = deferred<string>();
    jobs.push(third, fourth);
    const thirdRun = controller.run();
    const fourthRun = controller.run();
    third.reject(new Error("late failure"));
    await expect(thirdRun).resolves.toBeUndefined();
    expect(snapshot().state).toBe("loading");
    fourth.resolve("fourth");
    await fourthRun;
    expect(snapshot()).toMatchObject({ state: "success", message: "fourth" });
  });

  it("a new run cancels the previous success timers", async () => {
    const firstJob = deferred<string>();
    const secondJob = deferred<string>();
    const queue = [firstJob, secondJob];
    const { controller, snapshot } = setup(() => queue.shift()!.promise, { successMessage: "Sent." });
    const first = controller.run();
    firstJob.resolve("ok");
    await first;
    vi.advanceTimersByTime(5000);
    const next = controller.run();
    expect(snapshot().state).toBe("loading");
    vi.advanceTimersByTime(2000);
    // The first run's 6 s timer must not clear the second run's loading state.
    expect(snapshot()).toMatchObject({ state: "loading", buttonState: "loading" });
    secondJob.resolve("ok");
    await next;
    expect(snapshot().state).toBe("success");
  });

  it("ignores results and timers after dispose (unmount)", async () => {
    const job = deferred<string>();
    const { controller, changes, snapshot } = setup(() => job.promise, { successMessage: "Sent." });
    const running = controller.run();
    const before = changes.length;

    controller.dispose();
    job.resolve("ok");
    await expect(running).resolves.toBeUndefined();
    vi.advanceTimersByTime(10_000);
    expect(changes.length).toBe(before);
    expect(snapshot().state).toBe("loading");
  });

  it("clears pending success timers on dispose", async () => {
    const onSettled = vi.fn();
    const { controller, changes } = setup(async () => "ok", { successMessage: "Sent.", onSettled });
    await controller.run();
    expect(onSettled).toHaveBeenCalledWith({ state: "success", message: "Sent." }, "ok");
    const before = changes.length;
    controller.dispose();
    vi.advanceTimersByTime(10_000);
    expect(changes.length).toBe(before);
  });

  it("reset returns to idle and ignores the run in flight", async () => {
    const job = deferred<string>();
    const { controller, snapshot } = setup(() => job.promise, { successMessage: "Sent." });
    const running = controller.run();
    controller.reset();
    expect(snapshot()).toMatchObject({ state: "idle", buttonState: "idle", message: undefined });
    job.resolve("ok");
    await expect(running).resolves.toBeUndefined();
    expect(snapshot().state).toBe("idle");
  });
});
