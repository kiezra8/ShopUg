import type { Metadata } from "next";

// Private screen — kept out of Google
export const metadata: Metadata = {
  title: "Chat",
  robots: { index: false, follow: false },
};

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
