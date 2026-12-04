import type { Metadata } from "next";

// Home page: tell Google this is the main address of the site
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function HomeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
