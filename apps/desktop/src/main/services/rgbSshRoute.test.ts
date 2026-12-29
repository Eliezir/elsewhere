import { describe, expect, it, vi } from "vitest";
import { interpretRgbSsh, requestRgbOverSsh, rgbSshScript, sshRoute, sshRouteTarget } from "./rgbSshRoute";

const code = "c".repeat(43);
const session = "s".repeat(43);
const ok = (stdout: string) => ({ code: 0, stdout, stderr: "" }) as never;

describe("lighting over SSH", () => {
  it("round-trips the selected PC as a route", () => {
    const route = sshRoute({ host: "eliezir-wsl-pc", user: "eliezir" });
    expect(route?.href).toBe("ssh://eliezir@eliezir-wsl-pc/");
    expect(sshRouteTarget(route!)).toEqual({ host: "eliezir-wsl-pc", user: "eliezir" });
    expect(sshRouteTarget(new URL("https://pc.home.ts.net"))).toBeNull();
  });

  it("keeps the code out of process arguments and refuses anything malformed", () => {
    const script = rgbSshScript(code, "off", session)!;
    expect(script).toContain(`printf 'Authorization: Bearer %s\\nx-elsewhere-rgb-session: %s\\n' '${code}' '${session}' |`);
    expect(script).toContain("-H @-");
    expect(script).toContain("http://127.0.0.1:43771/elsewhere-rgb/v1/off");
    expect(script.split("\n").find((line) => line.includes("curl_exe\" "))).not.toContain(code);
    expect(rgbSshScript("x';rm -rf ~;'", "off", "")).toBeNull();
    expect(rgbSshScript(code, "shutdown" as never, "")).toBeNull();
  });

  it("reads the relay's answer", () => {
    expect(interpretRgbSsh(ok(`{"session":"${session}"}\n@@CODE 200\n@@RGB done\n`), "connect")).toEqual({ code: 200, session });
    expect(interpretRgbSsh(ok("{}\n@@CODE 200\n@@RGB done\n"), "connect")).toEqual({ code: 409 });
    expect(interpretRgbSsh(ok("{}\n@@CODE 200\n"), "heartbeat")).toEqual({ code: 200 });
    expect(interpretRgbSsh(ok(`{"last":"off"}\n@@CODE 200\n`), "heartbeat")).toEqual({ code: 200, last: "off" });
    expect(interpretRgbSsh(ok(`{"last":"disco"}\n@@CODE 200\n`), "off")).toEqual({ code: 200, last: null });
    expect(interpretRgbSsh(ok("{}\n@@CODE 403\n"), "off")).toEqual({ code: 403 });
    expect(interpretRgbSsh(ok("@@CODE 000\n"), "off")).toEqual({ code: 409 });
    expect(interpretRgbSsh(ok("@@RGB no-windows\n"), "off")).toEqual({ code: 409 });
  });

  it("sends the script to the route's host", async () => {
    const probe = vi.fn(async () => ok("{}\n@@CODE 200\n"));
    expect(await requestRgbOverSsh(new URL("ssh://me@pc/"), code, "restore", session, probe)).toEqual({ code: 200 });
    expect(probe).toHaveBeenCalledWith({ host: "pc", user: "me" }, expect.stringContaining("/v1/restore"), expect.anything());
  });
});
