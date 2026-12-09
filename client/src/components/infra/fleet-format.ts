// Display helpers for the /infra page. Pure functions over the payload types in
// shared/fleet.ts; the Worker does not import this module.

import type { FleetFacts } from "@shared/fleet";

/** "Ubuntu 24.04 · noble" */
export function formatOs(os: FleetFacts["os"]): string | null {
  const main = [os.name, os.version].filter(Boolean).join(" ");
  if (!main) return null;
  return os.codename && !main.toLowerCase().includes(os.codename.toLowerCase()) ? `${main} · ${os.codename}` : main;
}

// DMI placeholders that say nothing about the machine.
const PLACEHOLDER = /^(to be filled by o\.?e\.?m\.?|default string|system (manufacturer|product name)|not specified|none|unknown|n\/a|na|other|o\.e\.m\.?)$/i;

/** "Amazon EC2 t3.large", "Raspberry Pi 5 Model B" — vendor + model without repetition or noise. */
export function formatModel(hw: Pick<FleetFacts["hardware"], "vendor" | "model">): string | null {
  const vendor = hw.vendor && !PLACEHOLDER.test(hw.vendor) ? hw.vendor : null;
  let model = hw.model && !PLACEHOLDER.test(hw.model) ? hw.model : null;
  if (model) model = model.replace(/\s+Rev(ision)?\s+[\w.]+$/i, "").trim();
  if (!model) return vendor;
  if (!vendor) return model;
  const vFirst = vendor.split(/\s+/)[0].toLowerCase();
  if (model.toLowerCase().startsWith(vendor.toLowerCase()) || model.toLowerCase().startsWith(vFirst)) return model;
  return `${vendor} ${model}`;
}

/** "Intel(R) Xeon(R) Platinum 8259CL CPU @ 2.50GHz" → "Intel Xeon Platinum 8259CL". */
export function shortCpu(cpu: string | null | undefined): string | null {
  if (!cpu) return null;
  const s = cpu
    .replace(/\((R|TM|C)\)|[®™]/gi, "")
    .replace(/\s+w\/\s.*$/i, "")
    .replace(/\s+with\s+Radeon.*$/i, "")
    .replace(/\s*(CPU\s*)?@\s*[\d.]+\s*[GM]Hz/i, "")
    .replace(/\s+\d+-Core(\s+Processor)?/i, "")
    .replace(/\s+(CPU|Processor)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return s || null;
}

/** "7.6 GB", "62 GB" */
export function formatMemory(gb: number | null | undefined): string | null {
  if (gb == null || !Number.isFinite(gb) || gb <= 0) return null;
  return `${gb >= 10 ? Math.round(gb) : Math.round(gb * 10) / 10} GB`;
}

/** "5 h", "1 day", "3.4 days" */
export function formatUptime(days: number | null | undefined): string | null {
  if (days == null || !Number.isFinite(days) || days < 0) return null;
  if (days < 1) return `${Math.max(1, Math.round(days * 24))} h`;
  const d = days >= 10 ? Math.round(days) : Math.round(days * 10) / 10;
  return d === 1 ? "1 day" : `${d} days`;
}

export const STALE_AFTER_MS = 3 * 86_400_000;

export function isStale(updated: string | null, nowMs: number): boolean {
  if (!updated) return true;
  const t = Date.parse(updated);
  return !Number.isFinite(t) || nowMs - t > STALE_AFTER_MS;
}

export type ApplyState = "ok" | "failed" | "unknown";

export function applyState(a: FleetFacts["last_apply"] | undefined): ApplyState {
  if (a?.ok === true) return "ok";
  if (a?.ok === false) return "failed";
  return "unknown";
}

export interface FleetSummary {
  reporting: number;
  total: number;
  /** [label, count], most common first. */
  os: [string, number][];
  memoryGb: number;
  threads: number;
}

export function summarizeFleet(hosts: Record<string, FleetFacts | null | undefined>, names: readonly string[]): FleetSummary {
  const osCount = new Map<string, number>();
  let reporting = 0;
  let memoryGb = 0;
  let threads = 0;
  for (const name of names) {
    const f = hosts[name];
    if (!f) continue;
    reporting++;
    const os = f.os.name ?? "Unknown OS";
    osCount.set(os, (osCount.get(os) ?? 0) + 1);
    memoryGb += f.hardware.memory_gb ?? 0;
    threads += f.hardware.cpu_threads ?? 0;
  }
  const os = Array.from(osCount.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return { reporting, total: names.length, os, memoryGb: Math.round(memoryGb * 10) / 10, threads };
}
