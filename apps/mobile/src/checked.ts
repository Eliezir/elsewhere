import type { PhonePair } from "@vmc/shared/phone";
import { useQuery } from "@tanstack/react-query";
import { check } from "./check";

/** The last check of the PC, shared by the screens. Quicker while something is about to change. */
export const useChecked = (pair: PhonePair | null) => useQuery({
  queryKey: ["check", pair?.host],
  queryFn: () => check(),
  enabled: pair !== null,
  refetchInterval: ({ state: { data } }) => (!data || data.state === "leaving" || data.state === "waking" || data.state === "restarting" || data.status?.idle.state === "counting-down" || data.status?.scanning ? 3_000 : 10_000),
});
