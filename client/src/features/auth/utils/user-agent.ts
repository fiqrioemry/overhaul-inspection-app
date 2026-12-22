// src/features/auth/utils/user-agent.ts
export type DeviceKind = "desktop" | "mobile" | "tablet";

export interface ParsedUserAgent {
  browser: string;
  os: string | null;
  device: DeviceKind;
  /** e.g. "Chrome on Windows"; just the browser when the OS is unknown. */
  label: string;
}

// Order matters: most browsers also announce "Chrome" and "Safari" in their user agent, so the
// more specific tokens (Edge, Opera, Firefox, Samsung) have to be checked first.
const BROWSERS: [RegExp, string][] = [
  [/Edg(?:e|A|iOS)?\//i, "Edge"],
  [/OPR\/|Opera/i, "Opera"],
  [/SamsungBrowser\//i, "Samsung Internet"],
  [/Firefox\/|FxiOS\//i, "Firefox"],
  [/Chrome\/|CriOS\//i, "Chrome"],
  [/Safari\//i, "Safari"],
];

// iOS user agents contain "like Mac OS X", so iPhone/iPad must be tested before macOS.
const SYSTEMS: [RegExp, string][] = [
  [/Windows/i, "Windows"],
  [/Android/i, "Android"],
  [/iPhone|iPad|iPod/i, "iOS"],
  [/Mac OS X|Macintosh/i, "macOS"],
  [/CrOS/i, "ChromeOS"],
  [/Linux/i, "Linux"],
];

export function parseUserAgent(ua: string | null | undefined): ParsedUserAgent {
  if (!ua) return { browser: "Unknown browser", os: null, device: "desktop", label: "Unknown device" };

  const browser = BROWSERS.find(([re]) => re.test(ua))?.[1] ?? "Browser";
  const os = SYSTEMS.find(([re]) => re.test(ua))?.[1] ?? null;
  const device: DeviceKind = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? "tablet" : /Mobi|iPhone|iPod|Android/i.test(ua) ? "mobile" : "desktop";

  return { browser, os, device, label: os ? `${browser} on ${os}` : browser };
}
