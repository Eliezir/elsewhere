import { expect, it } from "vitest";
import { anyOf } from "./anyOf";

const fail = (reason: string) => Promise.reject(new Error(reason));

it("is done with the first that works, and otherwise gives every reason", async () => {
  await expect(anyOf([fail("No helper."), Promise.resolve()])).resolves.toBeUndefined();
  await expect(anyOf([Promise.resolve(), new Promise(() => {})])).resolves.toBeUndefined();
  await expect(anyOf([fail("No helper."), fail("No Alexa.")])).rejects.toThrow("No helper. No Alexa.");
});
