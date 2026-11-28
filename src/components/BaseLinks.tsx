"use client";

import { BASE_LINKS, resolveBaseLinkUrl } from "@/data";
import { SETTING_KEYS } from "@/lib/db";
import type { BaseLink, BaseLinkKey } from "@/types/contracts";
import { useSetting } from "./hooks";
import { CopyButton, LinkButton } from "./ui";

/** Nút mở 1 quy trình Base.vn: có URL ⇒ mở tab mới; chưa có tiền tố ⇒ hiện slug + Sao chép. */
export function BaseLinkAction({ link, compact }: { link: BaseLink; compact?: boolean }) {
  const [prefix] = useSetting<string | null>(SETTING_KEYS.baseWorkflowUrlPrefix, null);
  const url = resolveBaseLinkUrl(link, prefix);
  if (url) {
    return (
      <LinkButton href={url} external icon="link" variant={compact ? "secondary" : "primary"}>
        Mở {link.label}
      </LinkButton>
    );
  }
  return <CopyButton text={link.slug} label={compact ? `Sao chép slug ${link.label}` : "Sao chép slug"} />;
}

export function BaseLinkList() {
  const [prefix] = useSetting<string | null>(SETTING_KEYS.baseWorkflowUrlPrefix, null);
  return (
    <ul className="flex flex-col divide-y divide-slate-100">
      {BASE_LINKS.map((link) => {
        const url = resolveBaseLinkUrl(link, prefix);
        return (
          <li key={link.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="font-medium text-slate-900">{link.label}</p>
              <p className="break-all font-mono text-sm text-slate-600">{link.slug}</p>
            </div>
            {url ? (
              <LinkButton href={url} external icon="link">
                Mở
              </LinkButton>
            ) : (
              <CopyButton text={link.slug} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function baseLinkByKey(key: BaseLinkKey): BaseLink {
  const link = BASE_LINKS.find((l) => l.key === key);
  if (!link) throw new Error(key);
  return link;
}
