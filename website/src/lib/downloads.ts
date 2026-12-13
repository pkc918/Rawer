export type DevicePlatform = "macos" | "windows" | "linux" | "unknown";
export type DeviceArch = "arm64" | "x64" | "unknown";

export type DownloadKey =
  | "macosArm64"
  | "macosX64"
  | "windowsExe"
  | "windowsMsi"
  | "linuxAppImage"
  | "linuxDeb"
  | "linuxRpm";

export type DownloadOption = {
  key: DownloadKey;
  fileName: string;
  url: string;
  size: number;
};

export type DeviceInfo = {
  platform: DevicePlatform;
  arch: DeviceArch;
  mobile: boolean;
};

export type LatestRelease = {
  version: string;
  releaseUrl: string;
  options: DownloadOption[];
};

type NavigatorUADataLike = {
  platform?: string;
  mobile?: boolean;
  getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string; bitness?: string }>;
};

type NavigatorWithUAData = Navigator & {
  userAgentData?: NavigatorUADataLike;
};

const releaseApiUrl = "https://api.github.com/repos/pkc918/Rawer/releases/latest";

const assetMatchers: Array<{ key: DownloadKey; matches: (name: string) => boolean }> = [
  {
    key: "macosArm64",
    matches: (name) => name.endsWith(".dmg") && name.includes("aarch64"),
  },
  {
    key: "macosX64",
    matches: (name) => name.endsWith(".dmg") && name.includes("x64"),
  },
  {
    key: "windowsExe",
    matches: (name) => name.endsWith("-setup.exe"),
  },
  {
    key: "windowsMsi",
    matches: (name) => name.endsWith(".msi"),
  },
  {
    key: "linuxAppImage",
    matches: (name) => name.endsWith(".AppImage"),
  },
  {
    key: "linuxDeb",
    matches: (name) => name.endsWith(".deb"),
  },
  {
    key: "linuxRpm",
    matches: (name) => name.endsWith(".rpm"),
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function detectDevice(userAgent = navigator.userAgent): DeviceInfo {
  const uaData = (navigator as NavigatorWithUAData).userAgentData;
  const platformHint = (uaData?.platform ?? navigator.platform ?? "").toLowerCase();
  const mobile = uaData?.mobile === true || /android|iphone|ipad|ipod|mobile/i.test(userAgent);

  if (mobile) {
    return { platform: "unknown", arch: "unknown", mobile: true };
  }

  const ua = userAgent.toLowerCase();
  let platform: DevicePlatform = "unknown";

  if (/mac|macintosh|mac os x/.test(platformHint) || /macintosh|mac os x/.test(ua)) {
    platform = "macos";
  } else if (/win/.test(platformHint) || /windows/.test(ua)) {
    platform = "windows";
  } else if (/linux|x11/.test(platformHint) || /linux x86_64|x11; linux/.test(ua)) {
    platform = "linux";
  }

  let arch: DeviceArch = "unknown";
  if (/arm64|aarch64/.test(ua)) {
    arch = "arm64";
  } else if (/x86_64|x64|amd64|win64|wow64/.test(ua)) {
    arch = "x64";
  } else if (platform === "macos") {
    arch = "arm64";
  } else if (platform === "windows" || platform === "linux") {
    arch = "x64";
  }

  return { platform, arch, mobile: false };
}

export async function refineDeviceArchitecture(): Promise<DeviceArch | null> {
  const uaData = (navigator as NavigatorWithUAData).userAgentData;
  if (!uaData?.getHighEntropyValues) {
    return null;
  }

  try {
    const values = await uaData.getHighEntropyValues(["architecture", "bitness"]);
    if (values.bitness !== "64") {
      return null;
    }
    if (values.architecture === "arm") {
      return "arm64";
    }
    if (values.architecture === "x86") {
      return "x64";
    }
  } catch {
    return null;
  }

  return null;
}

export function parseLatestRelease(value: unknown): LatestRelease | null {
  if (!isRecord(value) || !Array.isArray(value.assets)) {
    return null;
  }

  const rawAssets = value.assets.flatMap((asset): DownloadOption[] => {
    if (!isRecord(asset)) {
      return [];
    }

    const name = asset.name;
    const url = asset.browser_download_url;
    if (typeof name !== "string" || typeof url !== "string") {
      return [];
    }

    const matcher = assetMatchers.find(({ matches }) => matches(name));
    if (!matcher) {
      return [];
    }

    return [
      {
        key: matcher.key,
        fileName: name,
        url,
        size: typeof asset.size === "number" ? asset.size : 0,
      },
    ];
  });

  if (!rawAssets.length) {
    return null;
  }

  const order = new Map(assetMatchers.map(({ key }, index) => [key, index]));
  rawAssets.sort((left, right) => (order.get(left.key) ?? 0) - (order.get(right.key) ?? 0));

  return {
    version: typeof value.tag_name === "string" ? value.tag_name : "",
    releaseUrl:
      typeof value.html_url === "string"
        ? value.html_url
        : "https://github.com/pkc918/Rawer/releases/latest",
    options: rawAssets,
  };
}

export async function fetchLatestRelease(signal?: AbortSignal): Promise<LatestRelease> {
  const response = await fetch(releaseApiUrl, {
    headers: { Accept: "application/vnd.github+json" },
    signal,
  });

  if (!response.ok) {
    throw new Error(`GitHub release request failed with ${response.status}`);
  }

  const release = parseLatestRelease(await response.json());
  if (!release) {
    throw new Error("The latest GitHub release has no supported assets");
  }

  return release;
}

export function primaryDownloadKey(device: DeviceInfo): DownloadKey | null {
  if (device.platform === "macos") {
    return device.arch === "x64" ? "macosX64" : "macosArm64";
  }
  if (device.platform === "windows") {
    return "windowsExe";
  }
  if (device.platform === "linux") {
    return "linuxAppImage";
  }
  return null;
}

export function findPrimaryDownload(
  device: DeviceInfo,
  options: DownloadOption[],
): DownloadOption | null {
  const preferredKey = primaryDownloadKey(device);
  if (!preferredKey) {
    return null;
  }

  const preferred = options.find((option) => option.key === preferredKey);
  if (preferred) {
    return preferred;
  }

  const fallbacks: Partial<Record<DevicePlatform, DownloadKey[]>> = {
    windows: ["windowsMsi"],
    linux: ["linuxDeb", "linuxRpm"],
  };

  for (const key of fallbacks[device.platform] ?? []) {
    const fallback = options.find((option) => option.key === key);
    if (fallback) {
      return fallback;
    }
  }

  return null;
}

export function formatDownloadSize(bytes: number): string {
  if (bytes <= 0) {
    return "";
  }

  return `${Math.round(bytes / 1024 / 1024)} MB`;
}
