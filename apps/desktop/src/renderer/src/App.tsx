import { AnimatedSidebarProvider } from "@/components/motion/animated-sidebar";
import { Sidebar } from "@/components/Sidebar";
import { profileKey } from "@/lib/connection";
import { VmTargetSchema } from "@vmc/shared";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { pageSwitch, presence } from "@/lib/motion";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { TopBar } from "@/components/TopBar";
import { ToastProvider } from "@/components/ui/Toast";
import { isNavId, NAV_ITEMS, type NavId } from "@/lib/nav";
import { NavProvider } from "@/lib/nav-context";
import { activeOf, hostKind } from "@/lib/hosts";
import { useSettings } from "@/lib/settings";
import { DevPreviewView } from "@/views/DevPreviewView";
import { OverviewView } from "@/views/OverviewView";
import { PopoverView } from "@/views/PopoverView";
import { SettingsView } from "@/views/SettingsView";
import { StorageView } from "@/views/StorageView";

const VIEWS: Record<NavId, ReactNode> = {
  devPreview: <DevPreviewView />,
  overview: <OverviewView />,
  storage: <StorageView />,
  settings: <SettingsView />,
};

const navIndex = (id: NavId) => NAV_ITEMS.findIndex((item) => item.id === id);

function MainWindow() {
  const [{ active, direction }, setPage] = useState<{ active: NavId; direction: number }>({ active: "overview", direction: 1 });
  const setActive = useCallback((next: NavId) => {
    setPage((page) => (page.active === next ? page : { active: next, direction: navIndex(next) > navIndex(page.active) ? 1 : -1 }));
  }, []);
  const reduce = useReducedMotion();
  const [settings] = useSettings();
  const [wide, setWide] = useState(() => window.innerWidth >= 1000);

  useEffect(() => {
    const target = VmTargetSchema.safeParse({ host: settings.host.trim(), user: settings.user.trim() });
    void window.api.setForwardConfig({ profileId: activeOf(settings).id, target: target.success ? target.data : null, autoForward: settings.autoForward, kind: hostKind(activeOf(settings)), name: activeOf(settings).name.trim() || undefined, mac: activeOf(settings).mac.trim() || undefined });
  }, [settings]);

  useEffect(() => {
    void window.api.setAppPrefs({ startAtLogin: settings.startAtLogin, runInBackground: settings.runInBackground, showInMenuBar: settings.showInMenuBar, hideFromDock: settings.hideFromDock, notifyUnreachable: settings.notifyUnreachable, notifyDisk: settings.notifyDisk, notifyPorts: settings.notifyPorts, diskWarn: settings.diskWarn });
  }, [settings.startAtLogin, settings.runInBackground, settings.showInMenuBar, settings.hideFromDock, settings.notifyUnreachable, settings.notifyDisk, settings.notifyPorts, settings.diskWarn]);

  useEffect(
    () =>
      window.api.onNavigate((section) => {
        if (isNavId(section)) setActive(section);
      }),
    [setActive],
  );

  return (
    <NavProvider value={setActive}>
      <AnimatedSidebarProvider className="app-shell" open={wide} onOpenChange={setWide}
        style={{ "--sidebar-width": "218px", "--sidebar-width-icon": "68px" }}>
        <TopBar active={active} />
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
