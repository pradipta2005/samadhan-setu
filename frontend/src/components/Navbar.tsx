import { motion } from "motion/react";
import {
  Globe2,
  LayoutDashboard,
  MessageSquarePlus,
  Moon,
  Sun,
} from "lucide-react";
import type { TabKey } from "../types";

interface NavbarProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  backendOnline: boolean | null;
  isDark: boolean;
  onToggleTheme: () => void;
}

const TABS: Array<{
  key: TabKey;
  label: string;
  icon: typeof MessageSquarePlus;
}> = [
  { key: "citizen", label: "Citizen Portal", icon: MessageSquarePlus },
  { key: "command", label: "Authority Command Center", icon: LayoutDashboard },
  { key: "map", label: "India Civic Map", icon: Globe2 },
];

export function Navbar({
  activeTab,
  onSelectTab,
  backendOnline,
  isDark,
  onToggleTheme,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-white transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827]">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        {/* Cropped Official Brand Logo */}
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onSelectTab("citizen")}
            className="flex items-center gap-3 text-left focus:outline-none"
          >
            <div className="inline-flex items-center rounded-lg transition-colors duration-300 dark:bg-white/95 dark:px-2.5 dark:py-1">
              <img
                src="/Samadhan_Setu_logo.png"
                alt="Samadhan Setu"
                className="h-9 w-auto object-contain"
              />
            </div>
            <span className="hidden border-l border-[#E2E8F0] pl-3 text-[11px] font-medium tracking-tight text-slate-500 dark:border-[#1E293B] dark:text-slate-400 xl:inline">
              Every Voice. One Bridge.
            </span>
          </button>

          {/* Mobile Status + Theme Toggle */}
          <div className="flex items-center gap-2 lg:hidden">
            <div className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  backendOnline === true
                    ? "bg-[#059669]"
                    : backendOnline === false
                      ? "bg-[#DC2626]"
                      : "bg-[#D97706]"
                }`}
              />
              <span>
                {backendOnline === true
                  ? "Online"
                  : backendOnline === false
                    ? "Offline"
                    : "Checking"}
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-slate-600 transition hover:border-[#163C7A] hover:text-[#163C7A] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-[#3B82F6] dark:hover:text-white"
            >
              {isDark ? (
                <Sun strokeWidth={1.75} className="h-4 w-4 text-[#F97316]" />
              ) : (
                <Moon strokeWidth={1.75} className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* 1-Click 3-Tab Switcher */}
        <nav
          aria-label="Primary Navigation"
          className="flex items-center gap-1 overflow-x-auto rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#0B1120]"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onSelectTab(tab.key)}
                className={`relative flex shrink-0 items-center gap-2 rounded-md px-3.5 py-1.5 text-xs font-semibold tracking-tight transition-colors sm:text-sm ${
                  isActive
                    ? "text-[#163C7A] dark:text-[#F8FAFC]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="activeTabIndicator"
                    transition={{ type: "spring", stiffness: 440, damping: 34 }}
                    className="absolute inset-0 rounded-md border border-[#E2E8F0] bg-white dark:border-[#1E293B] dark:bg-[#111827]"
                  />
                )}
                <Icon
                  strokeWidth={1.75}
                  className={`relative z-10 h-4 w-4 ${
                    isActive
                      ? "text-[#F97316]"
                      : "text-slate-400 dark:text-slate-500"
                  }`}
                />
                <span className="relative z-10">{tab.label}</span>
                {isActive && (
                  <motion.span
                    layoutId="activeTabUnderline"
                    transition={{ type: "spring", stiffness: 440, damping: 34 }}
                    className="absolute right-3 bottom-0 left-3 z-10 h-0.5 rounded-full bg-[#F97316]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Desktop Status + Theme Toggle */}
        <div className="hidden items-center gap-2.5 lg:flex">
          <div className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                backendOnline === true
                  ? "bg-[#059669]"
                  : backendOnline === false
                    ? "bg-[#DC2626]"
                    : "bg-[#D97706]"
              }`}
            />
            <span>
              {backendOnline === true
                ? "Online"
                : backendOnline === false
                  ? "Offline"
                  : "Checking"}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
            title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-slate-600 transition hover:border-[#163C7A] hover:text-[#163C7A] dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300 dark:hover:border-[#3B82F6] dark:hover:text-white"
          >
            {isDark ? (
              <Sun strokeWidth={1.75} className="h-4 w-4 text-[#F97316]" />
            ) : (
              <Moon strokeWidth={1.75} className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
