import { AnimatedSidebarProvider } from "@/components/motion/animated-sidebar";
import { Sidebar } from "@/components/Sidebar";
import { profileKey } from "@/lib/connection";
import { VmTargetSchema } from "@vmc/shared";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { pageSwitch, presence } from "@/lib/motion";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { TopBar } from "@/components/TopBar";
import { ToastProvider } from "@/components/ui/Toast";
import { isNavId, NAV_ITEMS, visibleNav, type Destination, type NavId } from "@/lib/nav";
import { NavProvider } from "@/lib/nav-context";
import { activeOf, hostKind } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";
import { DevPreviewView } from "@/views/DevPreviewView";
import { OverviewView } from "@/views/OverviewView";
import { PopoverView } from "@/views/PopoverView";
import { SettingsView } from "@/views/SettingsView";
import { StorageView } from "@/views/StorageView";
import { Tour } from "@/components/Tour";
import { UpdatePanel } from "@/components/UpdatePanel";
import { WelcomeView } from "@/views/WelcomeView";

const VIEWS: Record<NavId, ReactNode> = {
  devPreview: <DevPreviewView />,
  overview: <OverviewView />,
  storage: <StorageView />,
  settings: <SettingsView />,
};

const navIndex = (id: NavId) => NAV_ITEMS.findIndex((item) => item.id === id);

function MainWindow() {
  const [{ active, direction }, setPage] = useState<{ active: NavId; direction: number }>({ active: "overview", direction: 1 });
  const [updating, setUpdating] = useState(false);
  const [tour, setTour] = useState<"first" | "again" | null>(null);
  const [{ features, onboarded }] = useSettings();
  const setActive = useCallback((to: Destination) => {
    if (to === "update") return setUpdating(true);
    if (to === "tour") setTour("again");
    // Anything else that opens a page ends the tour.
    else if (to !== "overview") setTour(null);
    // An old notification can still point to a page that is off now.
    const next = visibleNav(features).find(({ id }) => id === to)?.id ?? "overview";
    setPage((page) => (page.active === next ? page : { active: next, direction: navIndex(next) > navIndex(page.active) ? 1 : -1 }));
  }, [features]);
  const reduce = useReducedMotion();
  const [settings] = useSettings();
  const [wide, setWide] = useState(() => window.innerWidth >= 1000);

  useEffect(() => {
    const target = VmTargetSchema.safeParse({ host: settings.host.trim(), user: settings.user.trim() });
    void window.api.setForwardConfig({ profileId: activeOf(settings).id, target: target.success ? target.data : null, autoForward: settings.autoForward && settings.features.devPreview, kind: hostKind(activeOf(settings)), name: activeOf(settings).name.trim() || undefined, mac: activeOf(settings).mac.trim() || undefined });
  }, [settings]);

  useEffect(() => {
    void window.api.setAppPrefs({ startAtLogin: settings.startAtLogin, runInBackground: settings.runInBackground, showInMenuBar: settings.showInMenuBar, hideFromDock: settings.hideFromDock, notifyUnreachable: settings.notifyUnreachable, notifyDisk: settings.notifyDisk, notifyPorts: settings.notifyPorts, diskWarn: settings.diskWarn, features: settings.features });
  }, [settings.startAtLogin, settings.runInBackground, settings.showInMenuBar, settings.hideFromDock, settings.notifyUnreachable, settings.notifyDisk, settings.notifyPorts, settings.diskWarn, settings.features]);

  useEffect(
    () =>
      window.api.onNavigate((section) => {
        if (isNavId(section) || section === "update") setActive(section);
      }),
    [setActive],
  );

  if (!onboarded) {
    return (
      <AnimatedSidebarProvider className="app-shell" open={wide} onOpenChange={setWide}>
        <TopBar title="Welcome" sidebar={false} />
        <WelcomeView onDone={(tour) => { setActive("overview"); if (tour) setTour("first"); }} />
      </AnimatedSidebarProvider>
    );
  }

  return (
    <NavProvider value={setActive}>
      <AnimatedSidebarProvider className="app-shell" open={wide} onOpenChange={setWide}
        style={{ "--sidebar-width": "218px", "--sidebar-width-icon": "68px" }}>
        <TopBar title={NAV_ITEMS[navIndex(active)]?.label ?? ""} />
        <div className="flex min-h-0 flex-1">
          <Sidebar active={active} />
          <main className="inset-content">
            <AnimatePresence initial={false} custom={direction}>
              <motion.div key={active === "settings" ? active : `${active}:${profileKey(activeOf(settings))}`} className="page-motion"
                custom={direction} {...presence(pageSwitch, reduce)}>
                {VIEWS[active]}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </AnimatedSidebarProvider>
      {tour && active === "overview" && <Tour ask={tour === "again"} onEnd={() => setTour(null)} />}
      <UpdatePanel open={updating} onClose={() => setUpdating(false)} />
    </NavProvider>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        {window.location.hash === "#/popover" ? <PopoverView /> : <MainWindow />}
      </ToastProvider>
    </MotionConfig>
  );
}
