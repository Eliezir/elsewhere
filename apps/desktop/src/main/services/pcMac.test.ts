import { expect, it } from "vitest";
import { parseMac } from "./pcMac";

it("reads the card's address, and whether it's a cable", () => {
  expect(parseMac("noise\r\n@@MAC AA-BB-CC-DD-EE-FF True\r\n")).toEqual({ mac: "aa:bb:cc:dd:ee:ff", wired: true });
  expect(parseMac("@@MAC AA-BB-CC-DD-EE-FF False")).toEqual({ mac: "aa:bb:cc:dd:ee:ff", wired: false });
  expect(parseMac("")).toBeNull();
  expect(parseMac("@@MAC  True")).toBeNull();
});
