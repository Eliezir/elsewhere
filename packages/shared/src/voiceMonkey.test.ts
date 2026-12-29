import { afterEach, expect, it, vi } from "vitest";
import { triggerWake } from "./voiceMonkey";

afterEach(() => vi.unstubAllGlobals());
const answer = (status: number, body: unknown) => {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
};

it("sends the token in a header, never in the address", async () => {
  const fetch = answer(200, { success: true, data: "OK" });
  await triggerWake({ device: "wake-pc", token: "secret" });
  const [url, init] = fetch.mock.calls[0]!;
  expect(url).toBe("https://api-v3.voicemonkey.io/trigger");
  expect(init).toMatchObject({ method: "POST", body: '{"device":"wake-pc"}', headers: { authorization: "Bearer secret" } });
});

it("says what went wrong in plain words", async () => {
  answer(401, { error: "INVALID_TOKEN" });
  await expect(triggerWake({ device: "a", token: "b" })).rejects.toThrow("doesn't accept this token");
  answer(502, "gateway");
  await expect(triggerWake({ device: "a", token: "b" })).rejects.toThrow("couldn't run the routine");
});
