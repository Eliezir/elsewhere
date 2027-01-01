import { VmTargetSchema, type Features } from "@vmc/shared";
import { Check, Laptop, Network } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlexaWakeSetup } from "@/components/AlexaWakeSetup";
import { ApproveSshButton } from "@/components/ApproveSshButton";
import { Button, TextField } from "@/components/controls";
import { ExpandableRow } from "@/components/ExpandableRow";
import { FeatureRows } from "@/components/Features";
import { HelperWakeSetup } from "@/components/HelperWakeSetup";
import { MacField } from "@/components/MacField";
import { HostAppsRow } from "@/components/HostAppsCard";
import { PcModeRow } from "@/components/PcModeSelectionCard";
import { PhoneRow } from "@/components/PhoneRow";
import { RgbRow } from "@/components/RgbCard";
import { RgbRelayRow, RgbRemoteRow } from "@/components/RgbRemoteCards";
import { ResultLine } from "@/components/ui";
import { useFarWake, useLinkStatus } from "@/data/hooks";
import { connectionState, selectedLink } from "@/lib/connection";
import { activeOf, editActive } from "@/lib/hosts";
import { useMotionPreset } from "@/lib/motion";
import { useTailscaleStatus } from "@/lib/queries";
import { useSettings, type Settings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import mark from "@/assets/retro.png";
import { TopBar } from "@/components/TopBar";

/** The tour of the app is the last one. It happens on Home. */
const STEPS = ["Connect", "Choose", "Set up", "Look around"] as const;
type Step = 0 | 1 | 2;

const mac = () => window.api.platform === "darwin";

function Page({ title, detail, children, back, next }: { title: string; detail: string; children: ReactNode; back?: () => void; next: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // A new step starts at its title, for screen readers and the keyboard too.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <div className="welcome-page flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-[clamp(24px,5vw,64px)] py-[clamp(24px,5vh,52px)]">
        <div className="mx-auto flex w-full max-w-[680px] flex-col gap-6">
          <header>
            <h2 ref={heading} tabIndex={-1} className="welcome-title outline-none!">{title}</h2>
            <p className="mt-2 max-w-[58ch] text-[14px] leading-relaxed text-[var(--text-secondary)]">{detail}</p>
          </header>
          {children}
        </div>
      </div>
      <footer className="border-t border-[var(--hairline)] px-[clamp(24px,5vw,64px)] py-4">
        <div className="mx-auto flex w-full max-w-[680px] items-center justify-between gap-3">
          {back ? <Button variant="ghost" onClick={back}>Back</Button> : <span />}
          <div className="flex items-center gap-2">{next}</div>
        </div>
      </footer>
    </div>
  );
}

/** Elsewhere is for a PC with WSL, so that is what a new setup starts as. */
function asPc(settings: Settings): Partial<Settings> {
  const { name } = activeOf(settings);
  return editActive(settings, { kind: "pc", name: name === "VM" || name === "" ? "My PC" : name });
}

function problemOf(message: string | null, host: string): string {
  if (/refused the SSH login/i.test(message ?? "")) return "WSL refused the login. Check the Linux user name.";
  if (/host key/i.test(message ?? "")) return `This ${mac() ? "Mac" : "PC"} doesn't know that computer yet. Run the ssh command below once and accept it.`;
  if (!message || /can't reach/i.test(message)) return `${host} didn't answer. Check that the PC is awake and that Tailscale is on in both places.`;
  return message;
}

function Connect({ onNext }: { onNext: () => void }) {
  const [settings, update] = useSettings();
  const profile = activeOf(settings);
  const link = useLinkStatus();
  const { data: tailscale } = useTailscaleStatus();
  const [host, setHost] = useState(profile.host);
  // "dev" is only a placeholder until someone types their own.
  const [user, setUser] = useState(profile.host ? profile.user : "");
  const target = VmTargetSchema.safeParse({ host: host.trim(), user: user.trim() });
  const sent = target.success && profile.host === target.data.host && profile.user === target.data.user;
  const state = sent ? connectionState(profile, link) : "empty";
  const answer = selectedLink(profile, link);
  // WSL has its own Tailscale, so it shows up as a Linux device.
  const found = tailscale?.state === "connected" ? tailscale.peers.filter((peer) => peer.os?.toLowerCase() === "linux") : [];
  const connected = state === "ok";

  const connect = () => {
    if (!target.success) return;
    if (sent) return void window.api.refreshLinkStatus();
    update({ ...asPc(settings), host: target.data.host, user: target.data.user });
  };

  const later = () => {
    update(asPc(settings));
    onNext();
  };

  return (
    <Page title={mac() ? "Connect your PC." : "Connect to WSL."}
      detail={mac() ? "Elsewhere talks to WSL on your Windows PC, over your own Tailscale network. There is no account to create." : "The Android app, Cleanup and Dev Preview read WSL on this PC through Tailscale. Lights and automatic sleep work without it."}
      next={<>
        {!connected && <Button variant="ghost" onClick={later}>Do this later</Button>}
        <Button variant="primary" disabled={!connected && !target.success} state={state === "checking" ? "loading" : "idle"} loadingLabel="Connecting…" onClick={connected ? onNext : connect}>{connected ? "Continue" : sent ? "Try again" : "Connect"}</Button>
      </>}>
      {found.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-[13px] font-semibold">Found on your Tailscale</h3>
          <div className="flex flex-wrap gap-2">
            {found.map((peer) => {
              const chosen = host.trim() === peer.name;
              return (
                <button key={peer.dnsName || peer.name} type="button" aria-pressed={chosen} onClick={() => setHost(peer.name)}
                  className={cn("ui-pressable flex min-h-11 items-center gap-2.5 rounded-[12px] border px-3.5 text-sm font-semibold", chosen ? "border-[var(--accent)] bg-[var(--color-muted)]" : "border-[var(--hairline)] bg-[var(--glass-strong)] hover:bg-[var(--state-subtle-hover)]")}>
                  <Network size={16} aria-hidden className="text-[var(--accent)]" />{peer.name}
                  {!peer.online && <span className="text-xs font-normal text-[var(--text-secondary)]">Offline</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <form className="grid grid-cols-2 gap-3" onSubmit={(event) => { event.preventDefault(); connect(); }}>
        <TextField label="WSL address" placeholder="Its Tailscale name" autoComplete="off" spellCheck={false} value={host} onChange={setHost} />
        <TextField label="Linux user name" placeholder="Type whoami in WSL to see it" autoComplete="off" spellCheck={false} value={user} onChange={setUser} />
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden>Connect</button>
      </form>
      <div role="status" className="empty:hidden">
        {connected && <ResultLine state="success" variant="filled" message={`Connected to ${profile.host}.`} />}
        {state === "approval" && answer.approvalUrl && <ApproveSshButton key={answer.approvalUrl} url={answer.approvalUrl} />}
        {(state === "offline" || state === "asleep") && <ResultLine state="error" variant="filled" message={problemOf(answer.message, profile.host)} />}
      </div>
      {!connected && state !== "approval" && (
        <section className="rounded-[14px] bg-[var(--inset)] p-4 text-[13px] leading-relaxed text-[var(--text-secondary)]">
          <h3 className="font-semibold text-[var(--text-primary)]">First time?</h3>
          <ol className="mt-1.5 list-decimal space-y-1 pl-5">
            <li>Install Tailscale on {mac() ? "this Mac and inside WSL" : "Windows and inside WSL"}, and sign in to the same account.</li>
            <li>In WSL, run <code className="select-text rounded bg-[var(--glass-strong)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-primary)]">sudo tailscale set --ssh</code> to allow the connection.</li>
            <li>In {mac() ? "Terminal" : "PowerShell"}, run <code className="select-text break-all rounded bg-[var(--glass-strong)] px-1.5 py-0.5 font-mono text-xs text-[var(--text-primary)]">{`ssh ${target.success ? `${target.data.user}@${target.data.host}` : "user@address"}`}</code> once and accept the computer it shows.</li>
          </ol>
        </section>
      )}
    </Page>
  );
}

function Wake() {
  const [settings, update] = useSettings();
  const profile = activeOf(settings);
  const far = useFarWake(profile.id);
  const ready = [far?.length && `from anywhere with ${far.join(" and ")}`, profile.mac.trim() && "at home"].filter(Boolean).join(", and ");
  return (
    <ExpandableRow icon={<Laptop />} title="Wake the PC" description={ready ? `Works ${ready}.` : "Choose how Elsewhere can wake it."} actionLabel="View options">
      <div className="flex flex-col gap-4">
        <MacField label="MAC address, to wake it from the same network" value={profile.mac} onChange={(value) => update(editActive(settings, { mac: value }))} />
        <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">To wake it from anywhere, something at home has to help. Choose what you have, and do it now or later.</p>
        <HelperWakeSetup profile={profile} />
        <AlexaWakeSetup profile={profile} />
      </div>
    </ExpandableRow>
  );
}

/** What someone new sees instead of the app: connect, choose what to use, and set up only that. */
export function WelcomeView({ onDone }: { onDone: (tour: boolean) => void }) {
  const [settings, update] = useSettings();
  const [step, setStep] = useState<Step>(0);
  const [picks, setPicks] = useState<Features>(() => ({ devPreview: mac(), cleanup: true, lights: false, keyboard: false, gaming: false }));
  const preset = useMotionPreset();
  const online = connectionState(activeOf(settings), useLinkStatus()) === "ok";

  // Someone who already uses the lights on this PC keeps them.
  useEffect(() => {
    if (window.api.platform !== "win32") return;
    void window.api.getRgbStatus().then((rgb) => { if (rgb.configured) setPicks((now) => ({ ...now, lights: true })); }, () => undefined);
  }, []);

  const choose = () => {
    update({ features: picks });
    setStep(2);
  };
  const finish = (tour: boolean) => {
    update({ onboarded: true });
    onDone(tour);
  };

  return (
    <>
      <aside className={"app-rail welcome-rail " + window.api.platform}>
        <div className={"rail-top drag " + window.api.platform}>{!mac() && <><img src={mark} alt="" /><strong>Elsewhere</strong></>}</div>
        <ol aria-label="First steps">
          {STEPS.map((label, i) => {
            // A connection left for later isn't done.
            const done = i < step && (i > 0 || online);
            return (
              <li key={label} aria-current={i === step ? "step" : undefined} data-done={done || undefined}>
                <span aria-hidden>{done ? <Check size={14} strokeWidth={3} /> : i + 1}</span>{label}
              </li>
            );
          })}
        </ol>
      </aside>
      <div className="shell-main">
      <TopBar title="Welcome" />
      <main className="inset-content">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.div key={step} {...preset.fadeRise} className="page-motion">
            {step === 0 && <Connect onNext={() => setStep(1)} />}
            {step === 1 && (
              <Page title="Choose what you'll use." detail="What you leave off disappears from the app and stops running. You can change it later in Settings, under Features." back={() => setStep(0)} next={<Button variant="primary" onClick={choose}>Continue</Button>}>
                <div className="flex flex-col gap-2"><FeatureRows features={picks} without={mac() ? [] : ["keyboard"]} onChange={setPicks} /></div>
                <p className="text-[13px] text-[var(--text-secondary)]">Sleep, wake, restart and shut down are always there.</p>
              </Page>
            )}
            {step === 2 && (
              <Page title="Set up what you chose." detail="All of this is optional, and it's also in Settings." back={() => setStep(1)} next={<><Button variant="ghost" onClick={() => finish(false)}>Skip the tour</Button><Button variant="primary" onClick={() => finish(true)}>Show me around</Button></>}>
                {!online && <ResultLine state="warning" variant="filled" message="Some of these need the connection from the first step." />}
                <div className="flex flex-col gap-2">
                  {mac() ? <Wake /> : <PcModeRow />}
                  <PhoneRow />
                  {picks.lights && (mac() ? <RgbRemoteRow /> : <><RgbRow /><RgbRelayRow /></>)}
                  {picks.keyboard && <HostAppsRow />}
                </div>
              </Page>
            )}
          </motion.div>
        </AnimatePresence>
      </main>
      </div>
    </>
  );
}
