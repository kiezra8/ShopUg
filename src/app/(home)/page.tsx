"use client";

import React from "react";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { BottomNavigation } from "@/components/layout/BottomNavigation";
import { HeroCarousel } from "@/components/home/HeroCarousel";
import { CategoryGrid } from "@/components/home/CategoryGrid";
import { HomeProductTabs } from "@/components/home/HomeProductTabs";
import { useProducts } from "@/context/ProductsContext";

export default function HomePage() {
  const { products, loading, error } = useProducts();

  return (
    <div className="min-h-screen bg-white flex flex-col selection:bg-green-100 selection:text-green-900">
      {/* MAIN HEADER */}
      <Header />

      <main className="flex-1 w-full">
        {/* HERO CAROUSEL */}
        <HeroCarousel />

        <div className="max-w-7xl mx-auto px-3 sm:px-5">
          {/* 10 CATEGORIES — 5 by 2 square cards with round borders */}
          <CategoryGrid />

          {/* TABBED SECTIONS: Trending Products, All Products, Discounts */}
          {products.length === 0 ? (
            <p className="text-center text-xs text-gray-500 py-12">
              {loading ? "Loading products…" : error ? "Couldn't load products. Check your connection and refresh." : "No products yet."}
            </p>
          ) : (
            <HomeProductTabs products={products} />
          )}
        </div>
      </main>

      {/* FOOTER */}
      <Footer />

      {/* FIXED BOTTOM NAVIGATION */}
      <BottomNavigation />
    </div>
  );
}
