import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import { api } from "./api";
import { CitizenPortal } from "./components/CitizenPortal";
import { CommandCenter } from "./components/CommandCenter";
import { Footer } from "./components/Footer";
import { Navbar } from "./components/Navbar";
import { Preloader } from "./components/Preloader";
import { SemanticMap } from "./components/SemanticMap";
import type { TabKey } from "./types";

const THEME_KEY = "samadhan_setu_theme";

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("citizen");
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [lastSubmittedTicketId, setLastSubmittedTicketId] = useState<
    string | null
  >(null);
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === "dark";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      localStorage.setItem(THEME_KEY, isDark ? "dark" : "light");
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  const checkHealth = useCallback(async () => {
    try {
      const res = await api.ping();
      setBackendOnline(res.status === "ok");
    } catch {
      setBackendOnline(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth();
    const interval = window.setInterval(() => {
      void checkHealth();
    }, 30000);
    return () => window.clearInterval(interval);
  }, [checkHealth]);

  const handleComplaintSubmitted = (ticketId: string | null) => {
    if (ticketId) {
      setLastSubmittedTicketId(ticketId);
    }
    setRefreshSignal((prev) => prev + 1);
    void checkHealth();
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900 transition-colors duration-300 dark:bg-[#0B1120] dark:text-[#F8FAFC]">
      <Preloader />

      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        backendOnline={backendOnline}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
        >
          {activeTab === "citizen" && (
            <CitizenPortal
              onComplaintSubmitted={handleComplaintSubmitted}
              onViewInCommandCenter={() => setActiveTab("command")}
            />
          )}
          {activeTab === "command" && (
            <CommandCenter
              refreshSignal={refreshSignal}
              isDark={isDark}
              lastSubmittedTicketId={lastSubmittedTicketId}
            />
          )}
          {activeTab === "map" && (
            <SemanticMap
              refreshSignal={refreshSignal}
              isDark={isDark}
              onStatusUpdated={() => setRefreshSignal((prev) => prev + 1)}
            />
          )}
        </motion.div>
      </main>

      <Footer />
    </div>
  );
}
