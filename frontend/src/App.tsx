import React, { useCallback, useEffect, useState } from "react";
import { getSandboxes } from "./api/client";
import { Layout } from "./components/Layout";
import { I18nProvider } from "./i18n";
import { DocsPage } from "./pages/DocsPage";
import { PreflightPage } from "./pages/PreflightPage";
import { RangesPage } from "./pages/RangesPage";
import { RunsPage } from "./pages/RunsPage";
import { SetupPage } from "./pages/SetupPage";
import { ThemeProvider } from "./theme";
import type { NavTab } from "./types/api";

function StudioApp() {
  const [activeTab, setActiveTab] = useState<NavTab>("setup");
  const [activeSandboxesCount, setActiveSandboxesCount] = useState(0);

  const refreshSandboxesCount = useCallback(() => {
    getSandboxes()
      .then((list) => {
        setActiveSandboxesCount(list.filter((s) => s.status === "running").length);
      })
      .catch(() => {
        // backend may not be up yet in dev
      });
  }, []);

  useEffect(() => {
    refreshSandboxesCount();
    const timer = window.setInterval(refreshSandboxesCount, 15000);
    return () => window.clearInterval(timer);
  }, [refreshSandboxesCount]);

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      activeSandboxesCount={activeSandboxesCount}
    >
      {activeTab === "setup" && <SetupPage onNavigate={setActiveTab} />}
      {activeTab === "preflight" && <PreflightPage />}
      {activeTab === "ranges" && <RangesPage onSandboxesChanged={refreshSandboxesCount} />}
      {activeTab === "runs" && <RunsPage />}
      {activeTab === "docs" && <DocsPage />}
    </Layout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <I18nProvider>
        <StudioApp />
      </I18nProvider>
    </ThemeProvider>
  );
}
