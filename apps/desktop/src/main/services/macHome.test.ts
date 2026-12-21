import { describe, expect, it } from "vitest";
import { MAC_AWAY_AFTER_MS, MAC_PROBE_MS, createMacHomeDetector, probeMacName } from "./macHome";

function clock() {
  let t = 1_000;
  return { now: () => t, advance: (ms: number) => { t += ms; } };
}

describe("Mac home detector", () => {
  it("knows nothing before the first answer and calls the Mac home once it answers", () => {
    const c = clock();
    const d = createMacHomeDetector(c.now);
    expect(d.read().home).toBe("unknown");
    d.record("seen");
    expect(d.read()).toMatchObject({ home: "home", awayGeneration: 0, lastSeenMinutes: 0 });
  });

  it("needs five minutes of misses before away, and counts one away period once", () => {
    const c = clock();
    const d = createMacHomeDetector(c.now);
    d.record("seen");
    // The first miss is at minute 1, so five minutes of misses end at minute 6.
    for (let i = 0; i < 5; i++) { c.advance(MAC_PROBE_MS); d.record("missing"); }
    expect(d.read().home).toBe("home");
    c.advance(MAC_PROBE_MS); d.record("missing");
    expect(d.read()).toMatchObject({ home: "away", awayGeneration: 1, lastSeenMinutes: 6 });
    c.advance(MAC_PROBE_MS); d.record("missing");
    expect(d.read().awayGeneration).toBe(1);
  });

  it("starts a new away period only after the Mac came home in between", () => {
    const c = clock();
    const d = createMacHomeDetector(c.now);
    d.record("missing");
    c.advance(MAC_AWAY_AFTER_MS); d.record("missing");
    expect(d.read()).toMatchObject({ home: "away", awayGeneration: 1 });
    d.record("error");
    expect(d.read().home).toBe("unknown");
    c.advance(MAC_PROBE_MS); d.record("missing");
    expect(d.read()).toMatchObject({ home: "away", awayGeneration: 1 });
    d.record("seen");
    d.record("missing");
    c.advance(MAC_AWAY_AFTER_MS); d.record("missing");
    expect(d.read()).toMatchObject({ home: "away", awayGeneration: 2 });
  });

  it("treats lookup errors and stale results as unknown, never as away", () => {
    const c = clock();
    const d = createMacHomeDetector(c.now);
    d.record("seen");
    d.record("error");
    expect(d.read().home).toBe("unknown");
    d.record("seen");
    c.advance(10 * MAC_PROBE_MS);
    expect(d.read().home).toBe("unknown");
  });

  it("forgets observations on reset but keeps the away count", () => {
    const c = clock();
    const d = createMacHomeDetector(c.now);
    d.record("missing");
    c.advance(MAC_AWAY_AFTER_MS); d.record("missing");
    d.reset();
    expect(d.read()).toMatchObject({ home: "unknown", awayGeneration: 1, lastSeenMinutes: null });
  });
});

describe("probeMacName", () => {
  it("maps answers, not-found and other failures", async () => {
    const seen: string[] = [];
    expect(await probeMacName("Studio", async (host) => { seen.push(host); return {}; })).toBe("seen");
    expect(seen).toEqual(["Studio.local"]);
    expect(await probeMacName("Studio", () => Promise.reject(Object.assign(new Error("x"), { code: "ENOTFOUND" })))).toBe("missing");
    expect(await probeMacName("Studio", () => Promise.reject(Object.assign(new Error("x"), { code: "EAI_AGAIN" })))).toBe("error");
    expect(await probeMacName("Studio", () => new Promise(() => undefined), 10)).toBe("error");
  });
});
