import type { Metadata } from "next";

// Hand-off page used only by the phone app's Google sign-in — kept out of Google
export const metadata: Metadata = {
  title: "Returning to the app",
  robots: { index: false, follow: false },
};

export default function AppReturnLayout({ children }: { children: React.ReactNode }) {
  return children;
}
