import { expect, it } from "vitest";
import { classifyWindowsPowerRequests } from "./workModePowerRequests";

const noRequests = "DISPLAY:\r\nNone.\r\n\r\nSYSTEM:\r\nNone.\r\n\r\nAWAYMODE:\r\nNone.\r\n";

it("recognizes a separate OS keep-awake request without exposing its identity", () => {
  const output = noRequests + "\r\nEXECUTION:\r\n[PROCESS] C:\\example.exe\r\nA job is running.";
  expect(classifyWindowsPowerRequests(output)).toBe("activity-requested");
});

it("distinguishes a recognized empty listing from an unavailable one", () => {
  expect(classifyWindowsPowerRequests("\uFEFF" + noRequests)).toBe("no-requests-reported");
  for (const value of ["", "Access denied.", "SYSTEM:\nNone.", "X".repeat(16_385),
    noRequests + "SYSTEM:\nNone.", noRequests.replaceAll("None.", "Nenhum."),
    noRequests.replace("None.", "[PROCESS]"), noRequests + "\0"]) {
    expect(classifyWindowsPowerRequests(value)).toBe("unavailable");
  }
});
