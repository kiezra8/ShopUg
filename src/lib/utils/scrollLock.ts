// Shared page-scroll lock.
// Several screens need to stop the page behind them from scrolling (loading screen, full-screen
// chat, photo viewer). If each one saves/restores `overflow` on its own, they undo each other
// (e.g. the loading screen unlocking the page while the chat is still open). This keeps a count:
// the page is locked while at least one screen needs it, and unlocked only when the last one is done.

let locks = 0;
let saved: { html: string; body: string; overscroll: string } | null = null;

export function lockPageScroll(): () => void {
  if (typeof document === "undefined") return () => {};
  if (locks === 0) {
    const html = document.documentElement;
    saved = { html: html.style.overflow, body: document.body.style.overflow, overscroll: document.body.style.overscrollBehavior };
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
  }
  locks++;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks = Math.max(0, locks - 1);
    if (locks === 0 && saved) {
      document.documentElement.style.overflow = saved.html;
      document.body.style.overflow = saved.body;
      document.body.style.overscrollBehavior = saved.overscroll;
      saved = null;
    }
  };
}
