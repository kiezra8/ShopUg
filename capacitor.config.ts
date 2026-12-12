import type { CapacitorConfig } from "@capacitor/cli";

// ShopUg — Android (Google Play) and iPhone (App Store) apps.
// The apps bundle the exported website (`out/`), so screens open instantly from the phone itself;
// products, orders and chat still come live from Supabase.
const config: CapacitorConfig = {
  // Android app ID (Google Play: com.shopug.myapp). The iPhone project keeps its own bundle ID.
  appId: "com.shopug.myapp",
  appName: "ShopUg",
  webDir: "out",
  backgroundColor: "#ffffff",
  android: {
    // Release builds must not be debuggable through Chrome DevTools
    webContentsDebuggingEnabled: false,
  },
  ios: {
    contentInset: "automatic",
    backgroundColor: "#ffffff",
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: "#ffffff",
      showSpinner: false,
      androidScaleType: "CENTER_INSIDE",
    },
    SystemBars: {
      insetsHandling: "native",
    },
    Keyboard: {
      resize: "native",
    },
  },
};

export default config;
