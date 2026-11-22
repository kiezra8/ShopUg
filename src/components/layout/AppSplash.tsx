"use client";

// UG Made — Loading screen shown while the app first opens.
// It covers the page (it is part of the server HTML, so it appears instantly) until the
// products, carousel and category pictures have loaded and the first carousel photo is
// ready — then fades out. Visitors never see empty boxes popping in.

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useProducts } from "@/context/ProductsContext";
import { useSiteContent } from "@/context/SiteContentContext";
import { lockPageScroll } from "@/lib/utils/scrollLock";

const MAX_WAIT_MS = 6000; // never keep people waiting longer than this

// Screens that don't show products/carousel open straight away (chat, admin, rider, tracking, account…)
const NO_SPLASH = /^\/(chat|admin|rider|track|signin|settings|account)/;

export function AppSplash() {
  const skip = NO_SPLASH.test(usePathname() || "");
  const { loading: productsLoading } = useProducts();
  const { loading: siteLoading, heroSlides } = useSiteContent();
  const [heroReady, setHeroReady] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [phase, setPhase] = useState<"show" | "fade" | "gone">("show");

  // Safety net: hide after MAX_WAIT_MS even on a very slow connection
  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), MAX_WAIT_MS);
    return () => clearTimeout(t);
  }, []);

  // Wait for the first carousel photo to download, so the banner appears complete
  const firstHero = heroSlides[0]?.image_url;
  useEffect(() => {
    if (siteLoading) return;
    if (!firstHero) {
      setHeroReady(true);
      return;
    }
    const img = new window.Image();
    const done = () => setHeroReady(true);
    img.onload = done;
    img.onerror = done;
    img.src = firstHero;
    if (img.complete) done();
  }, [siteLoading, firstHero]);

  const ready = skip || (!productsLoading && !siteLoading && heroReady) || timedOut;

  // Start fading once ready…
  useEffect(() => {
    if (ready && phase === "show") setPhase("fade");
  }, [ready, phase]);

  // …and remove the loading screen completely when the fade has finished.
  // (Kept separate: before, changing to "fade" cancelled this timer, so the invisible
  // loading screen stayed on the page and kept the page from scrolling.)
  useEffect(() => {
    if (phase !== "fade") return;
    const t = setTimeout(() => setPhase("gone"), 450);
    return () => clearTimeout(t);
  }, [phase]);

  // No scrolling the page behind the loading screen (shared lock, so it never unlocks the chat)
  const covering = phase !== "gone";
  useEffect(() => {
    if (!covering) return;
    return lockPageScroll();
  }, [covering]);

  if (phase === "gone" || skip) return null;

  return (
    <div
      className={`fixed inset-0 z-[200] bg-white flex flex-col items-center justify-center transition-opacity duration-[450ms] ${
        phase === "fade" ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
      aria-busy="true"
      aria-label="Loading UG Made"
      translate="no"
    >
      <Image src="/logo.png" alt="UG Made" width={112} height={112} priority className="w-24 h-24 sm:w-28 sm:h-28 object-contain animate-[splashPulse_1.6s_ease-in-out_infinite]" />
      <span className="mt-3 text-2xl font-extrabold tracking-tight text-gray-900">
        UG<span className="text-emerald-700"> Made</span>
      </span>
      {/* Uganda-flag loading bar */}
      <div className="mt-5 h-1 w-28 rounded-full bg-gray-100 overflow-hidden">
        <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-black via-yellow-400 to-red-600 animate-[splashBar_1.1s_ease-in-out_infinite]" />
      </div>
    </div>
  );
}
