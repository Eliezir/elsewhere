import { useEffect, useRef, useState } from "react";
import {
  createActionController,
  type ActionController,
  type ActionOptions,
  type ActionRunResult,
  type ActionSnapshot,
} from "./actionController";

export type {
  ActionButtonState,
  ActionOptions,
  ActionOutcome,
  ActionOutcomeState,
  ActionRunResult,
  ActionSnapshot,
  ActionState,
} from "./actionController";

export interface UseActionResult<A extends unknown[], R> extends ActionSnapshot<R> {
  /** Start the action. Resolves with the outcome, or `undefined` if a newer run or unmount overtook it. */
  run: (...args: A) => Promise<ActionRunResult<R> | undefined>;
  /** Back to idle and clear the message. */
  reset: () => void;
  /** True while a run is in flight. */
  busy: boolean;
}

/**
 * Wrap an async function in the idle → loading → success | error | warning state machine.
 *
 * ```tsx
 * const send = useAction(() => window.api.sendTestNotification(), {
 *   resolve: (result) => result === "shown" ? "Sent." : { state: "error", message: "Not shown." },
 * });
 * <Button state={send.buttonState} loadingLabel="Sending…" successLabel="Sent" onClick={() => void send.run()}>Send</Button>
 * <ResultLine state={send.state} message={send.message} />
 * ```
 *
 * The button holds "success" for 1.6 s; a success message clears after 6 s; errors and warnings
 * stay until the next run. Results that arrive after unmount or after a newer run are ignored.
 * The latest `fn` and `options` are always used, so inline closures are fine.
 */
export function useAction<A extends unknown[], R>(
  fn: (...args: A) => Promise<R> | R,
  options: ActionOptions<R> = {},
): UseActionResult<A, R> {
  const fnRef = useRef(fn);
  const optionsRef = useRef(options);
  fnRef.current = fn;
  optionsRef.current = options;

  const [snapshot, setSnapshot] = useState<ActionSnapshot<R>>(() => ({
    state: "idle",
    buttonState: "idle",
    message: undefined,
    value: undefined,
    error: undefined,
  }));
  const controllerRef = useRef<ActionController<A, R> | null>(null);
  if (controllerRef.current === null) {
    controllerRef.current = createActionController<A, R>(
      () => fnRef.current,
      () => optionsRef.current,
      setSnapshot,
    );
  }
  const controller = controllerRef.current;

  useEffect(() => {
    controller.activate();
    return () => controller.dispose();
  }, [controller]);

  return { ...snapshot, run: controller.run, reset: controller.reset, busy: snapshot.state === "loading" };
}
