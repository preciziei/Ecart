import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import { DataProvider, queryClient } from "./data";
import "./index.css";
import { NativeBoot } from "./native/NativeBoot";
import { syncSystemBars } from "./native/system";
import { isNative } from "./platform";
import { Shell } from "./Shell";
import { useStore } from "./store";
import { applyTheme, bootTheme } from "./theme";

// Paint with the saved theme right away; IndexedDB hydration happens a moment later.
const boot = bootTheme();
useStore.setState({ dark: applyTheme(boot.seed, boot.mode), seed: boot.seed, mode: boot.mode });

function Root() {
  const seed = useStore((s) => s.seed);
  const mode = useStore((s) => s.mode);
  const lang = useStore((s) => s.lang);
  const setDark = useStore((s) => s.setDark);
  const uiAccent = useStore((s) => s.uiAccent);

  useEffect(() => {
    const apply = () => {
      const dark = applyTheme(seed, mode, uiAccent);
      setDark(dark);
      syncSystemBars(dark);
    };
    apply();
    if (mode !== "system") return;
    const m = matchMedia("(prefers-color-scheme: dark)");
    m.addEventListener("change", apply);
    return () => m.removeEventListener("change", apply);
  }, [seed, mode, uiAccent, setDark]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <BrowserRouter>
      <DataProvider>
        <Shell />
        <NativeBoot />
      </DataProvider>
    </BrowserRouter>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Root />
    </QueryClientProvider>
  </StrictMode>,
);

// Native builds ship their assets in the APK; a service worker cache would only serve stale bundles.
if (!isNative) registerSW({ immediate: true });
