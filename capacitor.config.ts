import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.preciziei.ecart",
  appName: "Ecart",
  webDir: "dist/client",
  android: { allowMixedContent: false },
  plugins: {
    // Hidden from JS once the static bundle is ready (see main.tsx / Shell).
    SplashScreen: { launchAutoHide: false, launchShowDuration: 0, backgroundColor: "#fdfbff", showSpinner: false },
  },
};

export default config;
