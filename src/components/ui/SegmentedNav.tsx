"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Thanh điều hướng dạng segmented — một hàng, vuốt ngang trên điện thoại,
 * tự cuộn tab đang chọn vào khung nhìn và làm mờ mép khi còn tab ẩn.
 * Dùng `items[].href` cho điều hướng trang (Link) hoặc `onSelect` cho tab trong trang (button).
 */
export interface SegmentedItem<T extends string = string> {
  id: T;
  label: string;
  /** Nhãn ngắn hiển thị trên điện thoại (mặc định = label) */
  shortLabel?: string;
  href?: string;
  icon?: ReactNode;
}

interface SegmentedNavProps<T extends string> {
  ariaLabel: string;
  items: readonly SegmentedItem<T>[];
  activeId: T | null;
  onSelect?: (id: T) => void;
  idPrefix?: string;
  className?: string;
}

export function SegmentedNav<T extends string>({
  ariaLabel,
  items,
  activeId,
  onSelect,
  idPrefix,
  className = "",
}: SegmentedNavProps<T>) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);
  const [fadeLeft, setFadeLeft] = useState(false);
  const [fadeRight, setFadeRight] = useState(false);

  const updateFades = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setFadeLeft(el.scrollLeft > 4);
    setFadeRight(maxScroll > 4 && el.scrollLeft < maxScroll - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateFades();
    el.addEventListener("scroll", updateFades, { passive: true });
    window.addEventListener("resize", updateFades);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(updateFades);
      ro.observe(el);
    }
    return () => {
      el.removeEventListener("scroll", updateFades);
      window.removeEventListener("resize", updateFades);
      ro?.disconnect();
    };
  }, [updateFades, items.length]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !activeId) return;
    const activeEl = el.querySelector<HTMLElement>('[aria-selected="true"], [aria-current="page"]');
    if (activeEl && typeof activeEl.scrollIntoView === "function") {
      activeEl.scrollIntoView({
        behavior: mountedRef.current ? "smooth" : "auto",
        inline: "center",
        block: "nearest",
      });
    }
    mountedRef.current = true;
    const id = window.requestAnimationFrame(updateFades);
    return () => window.cancelAnimationFrame(id);
  }, [activeId, items.length, updateFades]);

  return (
    <nav aria-label={ariaLabel} className={className}>
      <div className="hp-segment-wrap relative overflow-hidden rounded-[var(--hp-radius)]">
        <div ref={scrollerRef} className="hp-segment" role={onSelect ? "tablist" : undefined}>
          {items.map((item) => {
            const active = item.id === activeId;
            const content = (
              <>
                {item.icon ? <span aria-hidden="true" className="shrink-0">{item.icon}</span> : null}
                <span className="sm:hidden">{item.shortLabel ?? item.label}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </>
            );
            if (item.href) {
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  id={idPrefix ? `${idPrefix}-${item.id}` : undefined}
                  aria-current={active ? "page" : undefined}
                  className="hp-segment-item"
                >
                  {content}
                </Link>
              );
            }
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={idPrefix ? `${idPrefix}-${item.id}` : undefined}
                aria-selected={active}
                onClick={() => onSelect?.(item.id)}
                className="hp-segment-item"
              >
                {content}
              </button>
            );
          })}
        </div>
        {fadeLeft ? <div aria-hidden="true" className="hp-segment-fade-left" /> : null}
        {fadeRight ? <div aria-hidden="true" className="hp-segment-fade-right" /> : null}
      </div>
    </nav>
  );
}
