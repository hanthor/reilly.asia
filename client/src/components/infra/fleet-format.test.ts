import { describe, expect, it } from "vitest";
import { sanitizeFacts } from "@shared/fleet";
import {
  applyState,
  formatMemory,
  formatModel,
  formatOs,
  formatUptime,
  isStale,
  shortCpu,
  summarizeFleet,
} from "./fleet-format";

const PUNJAB = {
  schema: 1,
  host: "punjab",
  updated: "2026-09-24T14:50:55Z",
  groups: ["server"],
  os: { name: "Ubuntu", version: "24.04", codename: "noble", kernel: "7.0.0-1013-aws" },
  hardware: {
    vendor: "Amazon EC2",
    model: "t3.large",
    form_factor: "Other",
    arch: "x86_64",
    cpu: "Intel(R) Xeon(R) Platinum 8259CL CPU @ 2.50GHz",
    cpu_threads: 2,
    gpus: [],
    memory_gb: 7.6,
  },
  virtualization: "kvm",
  uptime_days: 1.0,
  last_apply: { at: "2026-09-24T00:16:03Z", ok: false },
};

describe("formatting", () => {
  it("formats OS", () => {
    expect(formatOs(PUNJAB.os)).toBe("Ubuntu 24.04 · noble");
    expect(formatOs({ name: "postmarketOS", version: "v25.06", codename: null, kernel: null })).toBe("postmarketOS v25.06");
    expect(formatOs({ name: null, version: null, codename: "x", kernel: null })).toBeNull();
  });
  it("tidies vendor + model", () => {
    expect(formatModel(PUNJAB.hardware)).toBe("Amazon EC2 t3.large");
    expect(formatModel({ vendor: "Raspberry Pi", model: "Raspberry Pi 5 Model B Rev 1.0" })).toBe("Raspberry Pi 5 Model B");
    expect(formatModel({ vendor: "Framework", model: "Laptop 13 (AMD Ryzen 7040Series)" })).toBe("Framework Laptop 13 (AMD Ryzen 7040Series)");
    expect(formatModel({ vendor: "To Be Filled By O.E.M.", model: "B650M" })).toBe("B650M");
    expect(formatModel({ vendor: "Google", model: null })).toBe("Google");
    expect(formatModel({ vendor: null, model: null })).toBeNull();
  });
  it("shortens CPU names", () => {
    expect(shortCpu(PUNJAB.hardware.cpu)).toBe("Intel Xeon Platinum 8259CL");
    expect(shortCpu("11th Gen Intel(R) Core(TM) i7-1165G7 @ 2.80GHz")).toBe("11th Gen Intel Core i7-1165G7");
    expect(shortCpu("AMD Ryzen 9 5900X 12-Core Processor")).toBe("AMD Ryzen 9 5900X");
    expect(shortCpu("AMD Ryzen 7 7840U w/ Radeon 780M Graphics")).toBe("AMD Ryzen 7 7840U");
    expect(shortCpu("Cortex-A76")).toBe("Cortex-A76");
    expect(shortCpu(null)).toBeNull();
  });
  it("formats memory and uptime", () => {
    expect(formatMemory(7.6)).toBe("7.6 GB");
    expect(formatMemory(62.3)).toBe("62 GB");
    expect(formatMemory(null)).toBeNull();
    expect(formatUptime(0.2)).toBe("5 h");
    expect(formatUptime(1)).toBe("1 day");
    expect(formatUptime(3.44)).toBe("3.4 days");
    expect(formatUptime(41.7)).toBe("42 days");
  });
  it("flags stale reports and apply state", () => {
    const now = Date.parse("2026-09-24T15:00:00Z");
    expect(isStale("2026-09-24T14:50:55Z", now)).toBe(false);
    expect(isStale("2026-09-20T14:50:55Z", now)).toBe(true);
    expect(isStale(null, now)).toBe(true);
    expect(applyState({ at: null, ok: true })).toBe("ok");
    expect(applyState({ at: null, ok: false })).toBe("failed");
    expect(applyState(undefined)).toBe("unknown");
  });
  it("summarizes the reporting machines", () => {
    const p = sanitizeFacts(PUNJAB, "punjab")!;
    const g = sanitizeFacts({ os: { name: "Debian" }, hardware: { memory_gb: 8, cpu_threads: "4" } }, "goa")!;
    const s = summarizeFleet({ punjab: p, goa: g, dilli: null }, ["punjab", "goa", "dilli", "kanpur"]);
    expect(s).toEqual({ reporting: 2, total: 4, os: [["Debian", 1], ["Ubuntu", 1]], memoryGb: 15.6, threads: 6 });
  });
});
