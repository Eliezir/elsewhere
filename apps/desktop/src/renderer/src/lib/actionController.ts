// The state machine behind `useAction`, kept free of React so it can be tested in node.
//
//   idle → loading → success | error | warning
//
// - The button shows "success" for `buttonSuccessMs` (1.6 s), then returns to idle.
// - A success message clears after `resultSuccessMs` (6 s). Errors and warnings stay until
//   the next run (or `reset`).
// - A run that is overtaken by a newer run, by `reset`, or by `dispose` (unmount) is ignored
//   when it settles.

export type ActionState = "idle" | "loading" | "success" | "error" | "warning";
export type ActionButtonState = "idle" | "loading" | "success";
export type ActionOutcomeState = "success" | "error" | "warning";

/** What a settled run means for the UI. */
export interface ActionOutcome {
  state: ActionOutcomeState;
  message?: string;
}

export interface ActionSnapshot<R> {
  state: ActionState;
  /** Drives `<Button state>`: success only for the short hold after a success. */
  buttonState: ActionButtonState;
  /** Text for the result line; undefined when there is nothing to say. */
  message: string | undefined;
  /** The last resolved value of a run that was not overtaken. */
  value: R | undefined;
  /** The last error thrown by a run that was not overtaken. */
  error: unknown;
}

export interface ActionOptions<R> {
  /** Result-line text while the action runs (for example "Sending the test…"). */
  loadingMessage?: string;
  /** Message on success. Ignored when `resolve` returns its own message. */
  successMessage?: string | ((value: R) => string | undefined);
  /**
   * Map a resolved value to an outcome. Return a string for a success with that message,
   * an `ActionOutcome` to report an error or warning, or nothing for a plain success.
   */
  resolve?: (value: R) => ActionOutcome | string | undefined | void;
  /** Map a thrown error to an outcome. Default: error with the error's message. */
  reject?: (error: unknown) => ActionOutcome | string | undefined | void;
  /** Called once a non-stale run settles, after the snapshot is updated. */
  onSettled?: (outcome: ActionOutcome, value: R | undefined) => void;
  /** Milliseconds the button keeps its success look. Default 1600. */
  buttonSuccessMs?: number;
  /** Milliseconds a success message stays. Default 6000. `null` keeps it. */
  resultSuccessMs?: number | null;
}

export interface ActionRunResult<R> extends ActionOutcome {
  value?: R;
  error?: unknown;
}

export interface Timers {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

export const DEFAULT_BUTTON_SUCCESS_MS = 1600;
export const DEFAULT_RESULT_SUCCESS_MS = 6000;
export const DEFAULT_ERROR_MESSAGE = "Something went wrong. Try again.";

export const IDLE_SNAPSHOT: ActionSnapshot<never> = Object.freeze({
  state: "idle",
  buttonState: "idle",
  message: undefined,
  value: undefined,
  error: undefined,
});

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return DEFAULT_ERROR_MESSAGE;
}

export interface ActionController<A extends unknown[], R> {
  /** Start a run. Resolves with the outcome, or `undefined` when the run was overtaken. */
  run: (...args: A) => Promise<ActionRunResult<R> | undefined>;
  /** Back to idle; a run in flight is ignored when it settles. */
  reset: () => void;
  /** Stop for good until `activate` (unmount): clears timers, ignores runs in flight. */
  dispose: () => void;
  /** Undo `dispose` (React StrictMode mounts effects twice). */
  activate: () => void;
  getSnapshot: () => ActionSnapshot<R>;
}

export function createActionController<A extends unknown[], R>(
  getFn: () => (...args: A) => Promise<R> | R,
  getOptions: () => ActionOptions<R>,
  onChange: (snapshot: ActionSnapshot<R>) => void,
  timers: Timers = { setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms), clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>) },
): ActionController<A, R> {
  let snapshot: ActionSnapshot<R> = IDLE_SNAPSHOT;
  let runId = 0;
  let disposed = false;
  let buttonTimer: unknown;
  let resultTimer: unknown;

  const clearTimers = () => {
    if (buttonTimer !== undefined) timers.clearTimeout(buttonTimer);
    if (resultTimer !== undefined) timers.clearTimeout(resultTimer);
    buttonTimer = undefined;
    resultTimer = undefined;
  };

  const set = (next: Partial<ActionSnapshot<R>>) => {
    if (disposed) return;
    snapshot = { ...snapshot, ...next };
    onChange(snapshot);
  };

  const settle = (id: number, outcome: ActionOutcome, value: R | undefined, error: unknown) => {
    const options = getOptions();
    set({ state: outcome.state, buttonState: outcome.state === "success" ? "success" : "idle", message: outcome.message, value, error });
    if (outcome.state === "success") {
      buttonTimer = timers.setTimeout(() => {
        buttonTimer = undefined;
        if (id === runId) set({ buttonState: "idle" });
      }, options.buttonSuccessMs ?? DEFAULT_BUTTON_SUCCESS_MS);
      const hold = options.resultSuccessMs === undefined ? DEFAULT_RESULT_SUCCESS_MS : options.resultSuccessMs;
      if (hold !== null) {
        resultTimer = timers.setTimeout(() => {
          resultTimer = undefined;
          if (id === runId) set({ state: "idle", buttonState: "idle", message: undefined });
        }, hold);
      }
    }
    options.onSettled?.(outcome, value);
  };

  return {
    async run(...args: A) {
      const id = ++runId;
      clearTimers();
      const options = getOptions();
      set({ state: "loading", buttonState: "loading", message: options.loadingMessage, error: undefined });
      let value: R;
      try {
        value = await getFn()(...args);
      } catch (error) {
        if (id !== runId || disposed) return undefined;
        const mapped = getOptions().reject?.(error);
        const outcome: ActionOutcome =
          typeof mapped === "string" ? { state: "error", message: mapped } : mapped ? mapped : { state: "error", message: errorMessage(error) };
        settle(id, outcome, undefined, error);
        return { ...outcome, error };
      }
      if (id !== runId || disposed) return undefined;
      const latest = getOptions();
      const mapped = latest.resolve?.(value);
      let outcome: ActionOutcome;
      if (typeof mapped === "string") outcome = { state: "success", message: mapped };
      else if (mapped) outcome = mapped;
      else {
        const success = latest.successMessage;
        outcome = { state: "success", message: typeof success === "function" ? success(value) : success };
      }
      settle(id, outcome, value, undefined);
      return { ...outcome, value };
    },
    reset() {
      runId++;
      clearTimers();
      set({ ...IDLE_SNAPSHOT });
    },
    dispose() {
      runId++;
      clearTimers();
      disposed = true;
    },
    activate() {
      disposed = false;
    },
    getSnapshot: () => snapshot,
  };
}
