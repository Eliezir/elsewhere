import { expect, it } from "vitest";
import { placeOf } from "./place";

const at = (CurAddr: string) => ({ Self: { Addrs: ["203.0.113.7:41641", "192.168.0.10:41641", "[2001:db8:1:2::5]:41641"] }, Peer: { a: { TailscaleIPs: ["100.64.0.9"], CurAddr }, b: { TailscaleIPs: ["100.64.0.8"], CurAddr: "192.168.0.44:1" } } });

it("tells a phone at home from one that is out", () => {
  for (const home of ["192.168.0.20:41641", "172.20.0.1:5", "203.0.113.7:9999", "[2001:db8:1:2::99]:41641", "[fe80::1]:1"]) expect(placeOf(at(home), "100.64.0.9")).toBe("home");
  for (const out of ["198.51.100.4:41641", "172.40.0.1:5", "[2001:db8:9:2::5]:41641"]) expect(placeOf(at(out), "100.64.0.9")).toBe("away");
});

it("doesn't guess through a relay or for an unknown device", () => {
  expect(placeOf(at(""), "100.64.0.9")).toBeNull();
  expect(placeOf(at("192.168.0.20:1"), "100.64.0.1")).toBeNull();
  expect(placeOf({}, "100.64.0.9")).toBeNull();
});
