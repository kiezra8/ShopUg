"use client";

// Full-screen chat frame that always fits the part of the screen you can actually see.
// When the phone keyboard opens, browsers (especially iPhone Safari) shrink the visible
// area and scroll the page, which pushes a normal header off the top. This frame is fixed
// to the visible area (window.visualViewport), so the header with the person's name and
// the typing bar stay in place while typing or scrolling — only the messages scroll.

import React, { useEffect, useState } from "react";

export function ChatScreen({ className = "", children }: { className?: string; children: React.ReactNode }) {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);

  useEffect(() => {
    const vv = window.visualViewport;
    const update = () => {
      if (vv) setBox({ top: vv.offsetTop, height: vv.height });
      else setBox({ top: 0, height: window.innerHeight });
      // Undo the page scroll some phones apply when the keyboard opens
      if (window.scrollY !== 0) window.scrollTo(0, 0);
    };
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);

    // The page behind the chat must never scroll
    const html = document.documentElement;
    const prevHtml = html.style.overflow;
    const prevBody = document.body.style.overflow;
    const prevOverscroll = document.body.style.overscrollBehavior;
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";

    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      html.style.overflow = prevHtml;
      document.body.style.overflow = prevBody;
      document.body.style.overscrollBehavior = prevOverscroll;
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
