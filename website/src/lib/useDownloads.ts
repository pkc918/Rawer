import { useEffect, useState } from "react";
import {
  detectDevice,
  fetchLatestRelease,
  findPrimaryDownload,
  refineDeviceArchitecture,
} from "@/lib/downloads";
import type { DeviceInfo, LatestRelease } from "@/lib/downloads";

export function useDownloads() {
  const [device, setDevice] = useState<DeviceInfo>(() => detectDevice());
  const [release, setRelease] = useState<LatestRelease | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    void refineDeviceArchitecture().then((arch) => {
      if (active && arch) {
        setDevice((current) => ({ ...current, arch }));
      }
    });

    void fetchLatestRelease(controller.signal)
      .then((latest) => {
        if (active) {
          setRelease(latest);
          setLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (active && !(error instanceof DOMException && error.name === "AbortError")) {
          setFailed(true);
          setLoading(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  return {
    device,
    release,
    primary: release ? findPrimaryDownload(device, release.options) : null,
    loading,
    failed,
  };
}
