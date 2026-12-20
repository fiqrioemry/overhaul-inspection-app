// Reads a browser User-Agent string into something a person can recognise. Order matters:
// Edge, Opera and Chrome on iOS all also say "Chrome" or "Safari" in their UA.

export interface DeviceInfo {
  browser: string;
  os: string;
  type: "Desktop" | "Mobile" | "Tablet";
}

function match(ua: string, rules: Array<[RegExp, string]>): string | null {
  for (const [re, name] of rules) {
    const m = ua.match(re);
    if (!m) continue;
    return m[1] ? `${name} ${m[1].split(".")[0]}` : name;
  }
  return null;
}

export function parseDevice(ua: string | null | undefined): DeviceInfo | null {
  if (!ua || ua === "unknown") return null;

  const browser =
    match(ua, [
      [/(?:Edg|EdgA|EdgiOS)\/([\d.]+)/, "Edge"],
      [/(?:OPR|Opera)\/([\d.]+)/, "Opera"],
      [/(?:Firefox|FxiOS)\/([\d.]+)/, "Firefox"],
      [/(?:Chrome|CriOS)\/([\d.]+)/, "Chrome"],
      [/Version\/([\d.]+).*Safari/, "Safari"],
      [/curl\/([\d.]+)/, "curl"],
      [/PostmanRuntime\/([\d.]+)/, "Postman"],
    ]) ?? "Unknown browser";

  const os =
    match(ua, [
      [/Windows NT 10/, "Windows"],
      [/Windows/, "Windows"],
      [/Android ([\d.]+)/, "Android"],
      [/(?:iPhone|iPad|iPod).*OS ([\d_]+)/, "iOS"],
      [/Mac OS X/, "macOS"],
      [/CrOS/, "ChromeOS"],
      [/Linux/, "Linux"],
    ]) ?? "Unknown OS";

  const type = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? "Tablet" : /Mobi|iPhone|Android/i.test(ua) ? "Mobile" : "Desktop";

  return { browser, os: os.replace(/_/g, "."), type };
}

export function describeDevice(ua: string | null | undefined): string {
  const device = parseDevice(ua);
  return device ? `${device.browser} on ${device.os} (${device.type})` : "Unknown device";
}
