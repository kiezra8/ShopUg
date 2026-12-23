"use client";

// ShopUg — Category side bar for wide screens (tablets in landscape, laptops).
// Replaces the "Shop by Category" picture grid there, so categories appear in one place only.

import React from "react";
import Link from "next/link";
import { LayoutGrid } from "lucide-react";
import { SafeImage } from "@/components/ui/SafeImage";
import { useSiteContent } from "@/context/SiteContentContext";
import { siteImageKey } from "@/lib/data/siteService";
import { CATEGORIES } from "@/lib/data/store";

export function CategorySidebar() {
  const { imageFor } = useSiteContent();

  return (
    <aside className="hidden lg:block w-56 xl:w-60 shrink-0" aria-label="Categories">
      <nav className="sticky top-24 my-6 bg-white border border-gray-200 rounded-2xl overflow-hidden">
        <h2 className="px-4 py-3 text-xs font-black text-gray-900 uppercase tracking-wider border-b border-gray-100 bg-gray-50">
          Categories
        </h2>
        <ul className="py-1">
          {CATEGORIES.map((cat) => (
            <li key={cat.id}>
              <Link
                href={`/categories/${cat.slug}`}
                className="flex items-center gap-2.5 px-3 py-2 text-[13px] font-semibold text-gray-800 hover:bg-emerald-50 hover:text-emerald-800 transition"
              >
                <span className="relative w-8 h-8 rounded-lg overflow-hidden bg-gray-100 shrink-0">
                  <SafeImage src={imageFor(siteImageKey.category(cat.id))} alt="" fill className="object-cover" sizes="32px" />
                </span>
                <span className="leading-tight">{cat.name}</span>
              </Link>
            </li>
          ))}
          <li className="border-t border-gray-100 mt-1">
            <Link
              href="/categories"
              className="flex items-center gap-2.5 px-3 py-2.5 text-[13px] font-bold text-emerald-700 hover:bg-emerald-50"
            >
              <LayoutGrid size={16} className="mx-2" /> All categories
            </Link>
          </li>
        </ul>
      </nav>
    </aside>
  );
}
