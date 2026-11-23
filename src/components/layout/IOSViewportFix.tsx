"use client";

// iPhones/iPads automatically zoom in when you tap a text box whose text is smaller than 16px,
// which makes the page bigger than the screen while typing. Adding maximum-scale=1 on iOS only
// stops that auto-zoom; iOS still lets people pinch-zoom, and other phones are not affected.

import { useEffect } from "react";

export function IOSViewportFix() {
  useEffect(() => {
    const ua = navigator.userAgent;
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    if (!isIOS) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) return;
    const parts = meta.content
      .split(",")
      .map((p) => p.trim())
      .filter((p) => p && !/^maximum-scale/i.test(p));
    parts.push("maximum-scale=1");
    meta.content = parts.join(", ");
  }, []);
  return null;
}
