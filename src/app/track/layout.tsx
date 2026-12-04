import type { Metadata } from "next";

// Private screen — kept out of Google
export const metadata: Metadata = {
  title: "Track Order",
  robots: { index: false, follow: false },
};

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
