import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SpaceItem, SpaceNote, SpaceTarget } from "@vmc/shared";
import { useState } from "react";
import { useToast } from "@/components/ui";
import { cleanMessage, type Choice } from "@/lib/space";

const NO_NOTES: Record<string, SpaceNote> = {};
/** What is chosen on each computer, kept when switching to another one. */
const choices = new Map<string, Choice>();
const KEEP = { staleTime: 0, gcTime: Infinity, retry: false } as const;

/** Scan, Claude's review, what is chosen and the cleanup of one computer. Work goes on when the user leaves the screen. */
export function useSpace(target: SpaceTarget, name: string, refresh: () => Promise<unknown>) {
  const client = useQueryClient();
  const toast = useToast();
  const key = target === null ? "local" : `${target.user}@${target.host}`;
  const scanOptions = { queryKey: ["space-scan", key], queryFn: () => window.api.scanSpace(target), ...KEEP };
  const reviewOptions = { queryKey: ["space-review", key], queryFn: () => window.api.reviewSpace(target), ...KEEP };
  const scan = useQuery({ ...scanOptions, enabled: false });
  const review = useQuery({ ...reviewOptions, enabled: false });
  const ready = scan.data?.status === "ready" ? scan.data : null;
  const [choice, showChoice] = useState<Choice>(() => choices.get(key) ?? new Set());
  const setChoice = (next: Choice) => {
    choices.set(key, next);
    showChoice(next);
  };

  const start = async () => {
    setChoice(new Set());
    clean.reset();
    void refresh();
    const result = await client.fetchQuery(scanOptions).catch(() => null);
    // The list shows right away; Claude's notes join it a little later.
    if (result?.status === "ready") await client.fetchQuery(reviewOptions).catch(() => undefined);
  };

  const mutationKey = ["space-clean", key];
  const clean = useMutation({
    mutationKey,
    mutationFn: (items: SpaceItem[]) => window.api.cleanSpace({ target, items }),
    onSuccess: (result) => {
      if (result.status === "unavailable") return void toast.error(`Cleanup on ${name}`, { description: result.reason });
      const outcome = cleanMessage(result, nameOf);
      toast[outcome.state](`Cleanup on ${name}`, { description: outcome.message });
    },
    onError: () => void toast.error(`Cleanup on ${name}`, { description: "It stopped. Scan again to see what was deleted." }),
    onSettled: () => {
      void client.fetchQuery(scanOptions).catch(() => undefined);
      void refresh();
    },
  });
  const nameOf = (kind: string, id: string) =>
    (kind === "cache" ? ready?.caches.find((c) => c.id === id)?.label : ready?.projects.find((p) => p.id === id)?.name) ?? "Item";
  // Also true after coming back to the screen while a cleanup still runs.
  const cleaning = useIsMutating({ mutationKey }) > 0;
  const result = clean.isError ? { state: "error" as const, message: "Cleanup stopped. Scan again to see what was deleted." }
    : !clean.data ? null
    : clean.data.status === "unavailable" ? { state: "error" as const, message: clean.data.reason }
    : cleanMessage(clean.data, nameOf);

  const set = (keys: readonly string[], on: boolean) => {
    clean.reset();
    const next = new Set(choices.get(key));
    for (const item of keys) if (on) next.add(item); else next.delete(item);
    setChoice(next);
  };

  return {
    ready, start, choice, set, cleaning, result,
    clear: () => { clean.reset(); setChoice(new Set()); },
    run: (items: SpaceItem[]) => {
      // Cleared now, so switching computers meanwhile doesn't bring the choice back.
      setChoice(new Set());
      clean.mutate(items);
    },
    /** A scan can replace the list, so nothing may be chosen or deleted until it ends. */
    locked: cleaning || scan.isFetching,
    scanning: scan.isFetching,
    scanError: scan.isFetching ? null : scan.isError ? "The scan stopped before it finished." : scan.data?.status === "unavailable" ? scan.data.reason : null,
    reviewing: review.isFetching,
    reviewText: review.isError ? "Claude didn't finish the review. The list is from Elsewhere's own checks." : review.data?.status === "unavailable" ? review.data.reason : review.data?.summary ?? null,
    notes: review.data?.status === "ready" ? review.data.notes : NO_NOTES,
  };
}

export type Space = ReturnType<typeof useSpace>;
