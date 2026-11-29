"use client";

import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Thanh điều hướng dạng segmented — một hàng, vuốt ngang trên điện thoại.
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
  return (
    <nav aria-label={ariaLabel} className={className}>
      <div className="hp-segment" role={onSelect ? "tablist" : undefined}>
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
    </nav>
  );
}
