// ShopUg — the brand name: "Shop" in the Uganda flag colours (black, yellow, red, black, like the
// flag's stripes) and "Ug" in green. Yellow letters get a thin dark outline so they stay readable on white.

import React from "react";

const BLACK = "#000000";
const YELLOW = "#FCDC04";
const RED = "#D90000";
const GREEN = "#008751";

const LETTERS: [string, string][] = [
  ["S", BLACK],
  ["h", YELLOW],
  ["o", RED],
  ["p", BLACK],
  ["U", GREEN],
  ["g", GREEN],
];

export function BrandWordmark({ className = "" }: { className?: string }) {
  return (
    <span translate="no" aria-label="ShopUg" className={`font-extrabold tracking-tight leading-none whitespace-nowrap ${className}`}>
      {LETTERS.map(([ch, color], i) => (
        <span
          key={i}
          aria-hidden="true"
          style={{ color, textShadow: color === YELLOW ? "0 0 1px #000, 0 0 1px #000" : undefined }}
        >
          {ch}
        </span>
      ))}
    </span>
  );
}
