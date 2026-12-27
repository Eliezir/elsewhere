import { expect, it } from "vitest";
import { isTailscaleHost, pairLink, parsePairLink } from "./phone";

const token = "a".repeat(43);

it("round-trips a pairing link and refuses any address outside Tailscale", () => {
  const pair = { host: "100.101.102.103", port: 47615, token };
  expect(parsePairLink(pairLink(pair))).toEqual(pair);
  expect(parsePairLink(` ${pairLink({ ...pair, host: "pc.tail1234.ts.net" })}\n`)?.host).toBe("pc.tail1234.ts.net");
  for (const host of ["192.168.0.10", "100.128.0.1", "100.63.0.1", "100.64.0.999", "evil.example", "ts.net.evil.example", "evil.example/.ts.net"]) {
    expect(isTailscaleHost(host)).toBe(false);
    expect(parsePairLink(pairLink({ ...pair, host }))).toBeNull();
  }
  expect(parsePairLink(pairLink({ ...pair, token: "short" }))).toBeNull();
  expect(parsePairLink(pairLink({ ...pair, port: 70000 }))).toBeNull();
  expect(parsePairLink("https://pair?host=100.101.102.103")).toBeNull();
});
