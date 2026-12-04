import type { Metadata } from "next";

// Search result pages change with every query — Google should follow their links but not list them
export const metadata: Metadata = {
  title: "Search Ugandan Products",
  robots: { index: false, follow: true },
};

export default function SearchLayout({ children }: { children: React.ReactNode }) {
  return children;
}
