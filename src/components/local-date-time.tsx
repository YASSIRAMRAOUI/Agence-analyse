"use client";

import { useSyncExternalStore } from "react";
import { formatDateTime } from "@/lib/format";

const subscribe = () => () => {};

/**
 * A timestamp shown in the viewer's own time zone (their computer's clock).
 * The server and the browser can disagree on a zone's offset, so the time is
 * only formatted in the browser; the server renders the bare date meanwhile.
 */
export function LocalDateTime({ value, className }: { value: Date | string; className?: string }) {
  const iso = typeof value === "string" ? value : value.toISOString();
  const text = useSyncExternalStore(
    subscribe,
    () => formatDateTime(iso),
    () => iso.slice(0, 10).split("-").reverse().join("/"),
  );
  return (
    <time dateTime={iso} className={className}>
      {text}
    </time>
  );
}
