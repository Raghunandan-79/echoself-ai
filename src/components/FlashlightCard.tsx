"use client";

import { useEffect } from "react";

/**
 * Document-level pointer flashlight tracker (MengTo gradient-border-flashlight).
 * Reads bounding rects in one batch per animation frame so adjoining card
 * borders illuminate smoothly across gutters without layout thrashing.
 */
export function FlashlightTracker() {
  useEffect(() => {
    const capable = window.matchMedia(
      "(hover: hover) and (pointer: fine) and (forced-colors: none)",
    );
    const radius = 260;
    document.documentElement.style.setProperty("--radius", `${radius}px`);

    const visible = new Set<HTMLElement>();
    let point: { x: number; y: number } | null = null;
    let frame = 0;

    const paint = () => {
      frame = 0;
      const cards = Array.from(visible);
      const readings = cards.map((el) => [el, el.getBoundingClientRect()] as const);
      for (const [card, r] of readings) {
        const x = point ? point.x - r.left : 0;
        const y = point ? point.y - r.top : 0;
        const dx = Math.max(0, -x, x - r.width);
        const dy = Math.max(0, -y, y - r.height);
        const near = Boolean(point) && capable.matches && Math.hypot(dx, dy) < radius;
        if (near) {
          card.style.setProperty("--x", `${x}px`);
          card.style.setProperty("--y", `${y}px`);
        }
        card.classList.toggle("near", near);
      }
    };

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(paint);
    };

    const clear = () => {
      point = null;
      schedule();
    };

    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        if (entry.isIntersecting) {
          visible.add(el);
        } else {
          visible.delete(el);
          el.classList.remove("near");
        }
      }
      schedule();
    });

    const ro = new ResizeObserver(schedule);

    const scanCards = () => {
      const els = document.querySelectorAll<HTMLElement>("[data-flashlight]");
      els.forEach((el) => {
        if (el.dataset.flashlightObserved !== "1") {
          el.dataset.flashlightObserved = "1";
          io.observe(el);
          ro.observe(el);
        }
      });
    };

    scanCards();
    const mo = new MutationObserver(scanCards);
    mo.observe(document.body, { childList: true, subtree: true });

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || !capable.matches) {
        if (point) clear();
        return;
      }
      point = { x: e.clientX, y: e.clientY };
      schedule();
    };

    const onVisibility = () => {
      if (document.hidden) clear();
    };

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("scroll", schedule, { capture: true, passive: true });
    document.documentElement.addEventListener("pointerleave", clear);
    document.addEventListener("pointercancel", clear);
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", onVisibility);
    capable.addEventListener("change", clear);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      io.disconnect();
      ro.disconnect();
      mo.disconnect();
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("scroll", schedule, { capture: true });
      document.documentElement.removeEventListener("pointerleave", clear);
      document.removeEventListener("pointercancel", clear);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", onVisibility);
      capable.removeEventListener("change", clear);
    };
  }, []);

  return null;
}

export function GlassCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div data-flashlight className={`glass-card rounded-3xl ${className}`}>
      <span className="flashlight-lamp" aria-hidden="true" />
      {children}
    </div>
  );
}
