"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSiteContent } from "@/context/SiteContentContext";
import { SafeImage } from "@/components/ui/SafeImage";

export const HeroCarousel: React.FC = () => {
  // Slides are managed by the admin (Admin → Carousel & Images)
  const { heroSlides: HERO_SLIDES, loading } = useSiteContent();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const count = HERO_SLIDES.length;
  const nextSlide = useCallback(() => {
    setCurrentSlide((prev) => (count ? (prev + 1) % count : 0));
  }, [count]);

  const prevSlide = useCallback(() => {
    setCurrentSlide((prev) => (count ? (prev - 1 + count) % count : 0));
  }, [count]);

  // Keep the index valid when the admin removes slides
  useEffect(() => {
    if (currentSlide >= count) setCurrentSlide(0);
  }, [count, currentSlide]);

  useEffect(() => {
    if (!isPaused && count > 1) {
      timerRef.current = setInterval(nextSlide, 4500);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isPaused, nextSlide, count]);

  const handleTouchStart = (e: React.TouchEvent) => setTouchStartX(e.targetTouches[0].clientX);
  const handleTouchMove = (e: React.TouchEvent) => setTouchEndX(e.targetTouches[0].clientX);
  const handleTouchEnd = () => {
    if (!touchStartX || !touchEndX) return;
    const dist = touchStartX - touchEndX;
    if (dist > 50) nextSlide();
    else if (dist < -50) prevSlide();
    setTouchStartX(null);
    setTouchEndX(null);
  };

  if (!count) {
    // Nothing set up yet: keep the space while loading, otherwise show no carousel
    return loading ? <div className="w-full bg-gray-100 animate-pulse" style={{ height: "clamp(220px, 55vw, 560px)" }} /> : null;
  }

  return (
    <div
      className="relative w-full overflow-hidden bg-black"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      aria-roledescription="carousel"
      aria-label="UG Made Promotional Slides"
    >
      {/* Slides */}
      <div
        className="flex transition-transform duration-700 ease-in-out"
        style={{ transform: `translateX(-${currentSlide * 100}%)` }}
      >
        {HERO_SLIDES.map((slide, index) => (
          <div
            key={slide.id}
            className="w-full shrink-0 relative flex items-end"
            style={{ height: "clamp(220px, 55vw, 560px)" }}
            aria-hidden={currentSlide !== index}
          >
            {/* Background image */}
            <div className="absolute inset-0">
              <SafeImage
                src={slide.image_url}
                alt={slide.title || "UG Made"}
                fill
                priority={index === 0}
                className="object-cover object-center"
                sizes="100vw"
              />
              {/* Soft shade in the bottom-left corner behind the words */}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
              <div className="absolute inset-0 bg-gradient-to-r from-black/50 via-transparent to-transparent" />
            </div>

            {/* Tap anywhere on the slide to follow its link */}
            {slide.link_url && (
              <Link href={slide.link_url} className="absolute inset-0 z-10" aria-label={slide.title || "Open"} tabIndex={currentSlide === index ? 0 : -1} />
            )}

            {/* Words: bottom-left, Uganda flag accent + "Buy Uganda, Build Uganda" campaign line */}
            <div className="relative z-[5] w-[85%] sm:w-full sm:max-w-xl pl-5 pr-3 sm:pl-10 md:pl-16 pb-9 sm:pb-12 text-left pointer-events-none">
              {/* Uganda flag stripe */}
              <div className="flex h-1 w-14 sm:w-16 rounded-full overflow-hidden mb-2 sm:mb-3 shadow-sm" aria-hidden="true">
                <span className="flex-1 bg-black" />
                <span className="flex-1 bg-yellow-400" />
                <span className="flex-1 bg-red-600" />
              </div>

              {/* Campaign line (hidden when the title already says it) */}
              {!/build uganda/i.test(slide.title) && (
                <p className="text-[10px] sm:text-xs font-bold uppercase tracking-[0.2em] text-white/85 mb-1 drop-shadow">
                  Buy Uganda · Build Uganda
                </p>
              )}

              {/* Title */}
              {slide.title && (
                <h1 className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-black text-white leading-[1.1] tracking-tight drop-shadow-lg">
                  {slide.title}
                </h1>
              )}

              {/* Subtitle with a thin yellow rule on its left */}
              {slide.subtitle && (
                <p className="mt-2 sm:mt-3 border-l-2 border-yellow-400 pl-2.5 text-white/90 text-xs sm:text-sm md:text-base font-medium leading-snug max-w-md drop-shadow">
                  {slide.subtitle}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Prev / Next arrows */}
      <button
        onClick={prevSlide}
        className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-sm transition border border-white/20 hidden sm:flex"
        aria-label="Previous slide"
      >
        <ChevronLeft size={20} />
      </button>
      <button
        onClick={nextSlide}
        className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/40 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-sm transition border border-white/20 hidden sm:flex"
        aria-label="Next slide"
      >
        <ChevronRight size={20} />
      </button>

      {/* Dot indicators */}
      <div className="absolute bottom-3 left-0 right-0 z-20 flex items-center justify-center gap-1.5">
        {HERO_SLIDES.map((_, idx) => (
          <button
            key={idx}
            onClick={() => setCurrentSlide(idx)}
            className={`transition-all duration-300 rounded-full ${
              currentSlide === idx
                ? "w-6 h-2 bg-white"
                : "w-2 h-2 bg-white/40 hover:bg-white/70"
            }`}
            aria-label={`Go to slide ${idx + 1}`}
          />
        ))}
      </div>
    </div>
  );
};
