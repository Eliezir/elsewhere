import { expect, it } from "vitest";
import { createWslReader, defaultWsl, parseWslActivity, wslNames } from "./wslActivity";

const cpu = (busy: number, uptime: number) => `@@CPU ${busy} ${uptime.toFixed(2)}\n`;
const quiet = cpu(1000, 50);

it("measures WSL processor use between two checks", () => {
  const first = parseWslActivity("@@AGENT\n@@CPU 1000 50.00\n", null);
  expect(first.activity).toEqual({ agent: true, build: false, cores: null });
  const second = parseWslActivity("@@BUILD\n@@CPU 4000 80.00\n", first.sample);
  expect(second.activity).toEqual({ agent: false, build: true, cores: 1 });
  // WSL restarted: the counters went back, so there is nothing to compare.
  expect(parseWslActivity("@@CPU 10 2.00\n", second.sample).activity.cores).toBeNull();
  expect(() => parseWslActivity("", null)).toThrow();
});

it("finds the default distribution without relying on Windows' language", () => {
  const listing = "  NOME              ESTADO          VERSÃO\r\n* Ubuntu 24.04      Em Execução     2\r\n  docker-desktop    Parado          2\r\n";
  expect(defaultWsl([...listing].join("\0") + "\0")).toBe("Ubuntu 24.04");
  expect(defaultWsl("")).toBeNull();
  expect(wslNames("Ubuntu\r\ndocker-desktop\r\n")).toEqual(["Ubuntu", "docker-desktop"]);
});

it("counts work in any running distribution and never asks a stopped one", async () => {
  let running = "Ubuntu\r\nDebian\r\ndocker-desktop\r\n";
  const asked: string[] = [];
  const answers: Record<string, string> = { Ubuntu: quiet, Debian: "@@AGENT\n" + quiet };
  const wsl = createWslReader({ running: async () => running, shell: async (_, name) => { asked.push(name); return answers[name] ?? ""; } });
  expect(await wsl.read()).toEqual({ agent: true, build: false, cores: null });
  expect(asked).toEqual(["Ubuntu", "Debian"]);

  answers.Ubuntu = cpu(1000, 80);
  answers.Debian = cpu(7000, 80);
  expect(await wsl.read()).toEqual({ agent: false, build: false, cores: 2 });

  asked.length = 0;
  running = "Debian\r\n";
  answers.Debian = cpu(7000, 110);
  expect(await wsl.read()).toEqual({ agent: false, build: false, cores: 0 });
  expect(asked).toEqual(["Debian"]);

  running = "";
  expect(await wsl.read()).toBe("stopped");
});

it("starts measuring again when another distribution appears, and can't tell when one doesn't answer", async () => {
  let running = "Ubuntu\n";
  const answers: Record<string, string> = { Ubuntu: quiet };
  const wsl = createWslReader({ running: async () => running, shell: async (_, name) => answers[name] ?? "" });
  await wsl.read();
  running = "Ubuntu\nDebian\n";
  await expect(wsl.read()).rejects.toThrow();
  answers.Debian = answers.Ubuntu = cpu(1000, 80);
  expect(await wsl.read()).toMatchObject({ cores: null });
});

it("only measures the processor when nothing but Docker runs", async () => {
  const scripts: string[] = [];
  const wsl = createWslReader({ running: async () => "docker-desktop\n", shell: async (script) => { scripts.push(script); return quiet; } });
  expect(await wsl.read()).toEqual({ agent: false, build: false, cores: null });
  expect(scripts[0]).not.toContain(".claude");
});
