import { expect, it } from "vitest";
import { decodeWslListing } from "./wslListing";

it("reads the listing when wsl.exe succeeds, whatever it printed as warnings", () => {
  expect(decodeWslListing(null, Buffer.from("Ubuntu\r\n", "utf16le"))).toBe("Ubuntu\r\n");
  expect(decodeWslListing(null, Buffer.from("Ubuntu\n", "utf8"))).toBe("Ubuntu\n");
});

it("reports the inventory as unavailable when wsl.exe fails", () => {
  expect(() => decodeWslListing(new Error("exit 1"), Buffer.from("Ubuntu\n"))).toThrow("exit 1");
});
