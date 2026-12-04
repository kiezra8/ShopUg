// ShopUg — Helpers for the Android / iPhone app (Capacitor).
// The same website runs inside the store apps; these tell the code when it is inside the app.

import { Capacitor } from "@capacitor/core";

/** Custom link scheme the app answers to (registered in AndroidManifest.xml and Info.plist) */
export const APP_SCHEME = "ug.shopug.app";

/** Where Google sign-in sends people back to inside the app */
export const NATIVE_AUTH_CALLBACK = `${APP_SCHEME}://auth-callback`;

/** True when running inside the Android or iPhone app (not a normal browser) */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function nativePlatform(): "android" | "ios" | "web" {
  try {
    return Capacitor.getPlatform() as "android" | "ios" | "web";
  } catch {
    return "web";
  }
}
