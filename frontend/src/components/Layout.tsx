import React from "react";
import {
  BookOpen,
  Box,
  Compass,
  FileBarChart2,
  Globe,
  Moon,
  Sun,
  Terminal,
} from "lucide-react";
import { useI18n } from "../i18n";
import { useTheme } from "../theme";
import type { NavTab } from "../types/api";

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeSandboxesCount?: number;
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({
  activeTab,
  onSelectTab,
  activeSandboxesCount = 0,
  children,
}) => {
  const { lang, toggleLang, t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === "light";

  const navItems: { id: NavTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: "setup", label: t.nav.setup, icon: <Compass className="w-4 h-4" /> },
    { id: "preflight", label: t.nav.preflight, icon: <Box className="w-4 h-4" /> },
    {
      id: "ranges",
      label: t.nav.ranges,
      icon: <Terminal className="w-4 h-4" />,
      badge: activeSandboxesCount > 0 ? activeSandboxesCount : undefined,
    },
    { id: "runs", label: t.nav.runs, icon: <FileBarChart2 className="w-4 h-4" /> },
    { id: "docs", label: t.nav.docs, icon: <BookOpen className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex bg-[#060a14] text-slate-100">
      {/* Fixed Left Sidebar */}
      <aside className="w-64 shrink-0 fixed inset-y-0 left-0 z-30 flex flex-col bg-[#0a0f1d] border-r border-slate-800/80">
        {/* Brand */}
        <div className="px-5 py-5 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <img
              src="/logo-dark.png"
              alt="AstralEdge Logo"
              className={`w-9 h-9 object-contain shrink-0 transition ${isLight ? "" : "brightness-125 drop-shadow-[0_0_8px_rgba(56,189,248,0.35)]"}`}
            />
            <div className="min-w-0 leading-tight">
              <div className="font-bold text-sm tracking-wide text-slate-100">
                Astral Edge
              </div>
              <div className="text-xs font-medium text-cyan-400/90 mt-0.5">
                Range Studio
              </div>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                  active
                    ? "bg-gradient-to-r from-cyan-500/15 to-indigo-500/15 text-cyan-300 border border-cyan-500/35 shadow-[0_0_14px_rgba(6,182,212,0.1)]"
                    : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <span className={active ? "text-cyan-400" : "text-slate-500"}>{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge != null && (
                  <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer: Theme switcher, Language switcher & version */}
        <div className="p-3.5 border-t border-slate-800/80 space-y-2">
          {/* Dark / Light Theme Switcher */}
          <button
            type="button"
            onClick={toggleTheme}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800/80 border border-slate-800 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              {isLight ? (
                <Sun className="w-3.5 h-3.5 text-amber-500" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-cyan-400" />
              )}
              <span>{lang === "zh" ? "主题外观" : "Theme"}</span>
            </span>
            <span className="inline-flex items-center rounded bg-slate-800 p-0.5 text-[11px]">
              <span
                className={`px-1.5 py-0.5 rounded ${
                  !isLight ? "bg-cyan-500/25 text-cyan-300 font-semibold" : "text-slate-400"
                }`}
              >
                {lang === "zh" ? "深色" : "Dark"}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded ${
                  isLight ? "bg-cyan-500/25 text-cyan-300 font-semibold" : "text-slate-400"
                }`}
              >
                {lang === "zh" ? "浅色" : "Light"}
              </span>
            </span>
          </button>

          {/* Language Switcher */}
          <button
            type="button"
            onClick={toggleLang}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-slate-900/90 hover:bg-slate-800/80 border border-slate-800 text-xs font-medium text-slate-300 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Globe className="w-3.5 h-3.5 text-cyan-400" />
              <span>{lang === "zh" ? "界面语言" : "Language"}</span>
            </span>
            <span className="inline-flex items-center rounded bg-slate-800 p-0.5 text-[11px]">
              <span
                className={`px-1.5 py-0.5 rounded ${
                  lang === "zh" ? "bg-cyan-500/25 text-cyan-300 font-semibold" : "text-slate-400"
                }`}
              >
                中文
              </span>
              <span
                className={`px-1.5 py-0.5 rounded ${
                  lang === "en" ? "bg-cyan-500/25 text-cyan-300 font-semibold" : "text-slate-400"
                }`}
              >
                EN
              </span>
            </span>
          </button>

          <div className="flex items-center justify-between px-1 pt-0.5 text-[11px] text-slate-500">
            <span>Harbor Local Edition</span>
            <span className="font-mono text-slate-400">v1.0</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 pl-64 min-w-0">
        <div className="max-w-[1480px] mx-auto px-6 py-6">{children}</div>
      </main>
    </div>
  );
};
