/** Resolves with the first that works. Fails only when all did, with every reason. `Promise.any` isn't in every Hermes. */
export function anyOf(tries: Promise<void>[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const problems: string[] = [];
    let left = tries.length;
    tries.forEach((attempt, i) => attempt.then(resolve, (error: unknown) => {
      problems[i] = error instanceof Error ? error.message : "Something went wrong.";
      if (--left === 0) reject(new Error(problems.join(" ")));
    }));
  });
}
