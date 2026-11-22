"use client";

// Full-screen chat frame that always fits the part of the screen you can actually see.
// When the phone keyboard opens, the visible area shrinks; this frame follows it
// (window.visualViewport), so the header with the person's name and the typing bar stay
// in place while typing or scrolling — only the messages scroll.
//
// It only *follows* the visible area. (An earlier version also forced the page back to the
// top on every movement, which fought the phone's own scrolling and made the chat jitter.)

import React, { useEffect, useState } from "react";
import { lockPageScroll } from "@/lib/utils/scrollLock";

export function ChatScreen({ className = "", children }: { className?: string; children: React.ReactNode }) {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);

  useEffect(() => {
    const vv = window.visualViewport;
    let frame = 0;

    const measure = () => {
      cancelAnimationFrame(frame);
      // Measure once per screen refresh, and only re-render when something really changed
      frame = requestAnimationFrame(() => {
        const next = vv
          ? { top: Math.round(vv.offsetTop), height: Math.round(vv.height) }
          : { top: 0, height: window.innerHeight };
        setBox((prev) => (prev && prev.top === next.top && prev.height === next.height ? prev : next));
      });
    };

    measure();
    vv?.addEventListener("resize", measure);
    vv?.addEventListener("scroll", measure);
    window.addEventListener("orientationchange", measure);
    const unlock = lockPageScroll(); // the page behind the chat never scrolls

    return () => {
      cancelAnimationFrame(frame);
      vv?.removeEventListener("resize", measure);
      vv?.removeEventListener("scroll", measure);
      window.removeEventListener("orientationchange", measure);
      unlock();
    };
  }, []);

  return (
    <div
      className={`fixed inset-x-0 flex flex-col overflow-hidden ${className}`}
      style={box ? { top: box.top, height: box.height } : { top: 0, height: "100dvh" }}
    >
      {children}
    </div>
  );
}
