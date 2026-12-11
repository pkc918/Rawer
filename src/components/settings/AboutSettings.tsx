import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { useLocalStorageState } from "ahooks";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  defaultUpdatePreferences,
  isUpdateInterval,
  parseUpdatePreferences,
  updateIntervals,
  updatePreferencesStorageKey,
  type UpdatePreferences,
} from "@/features/settings/updatePreferences";

const settingRow =
  "grid min-w-0 items-center gap-x-4 gap-y-1.5 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]";
const settingDescription = "mt-0.5 text-[10px] leading-3.5 text-muted-foreground";

export function AboutSettings({ desktop }: { desktop: boolean }) {
  const { t } = useTranslation();
  const [version, setVersion] = useState(__APP_VERSION__);
  const [preferences, setPreferences] = useLocalStorageState<UpdatePreferences>(
    updatePreferencesStorageKey,
    {
      defaultValue: defaultUpdatePreferences,
      deserializer: parseUpdatePreferences,
    },
  );

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void getVersion().then(
      (current) => {
        if (active) setVersion(current);
      },
      () => {
        // Keep the build version when the native API is unavailable.
      },
    );
    return () => {
      active = false;
    };
  }, [desktop]);

  return (
    <>
      <header className="mb-5 pr-5">
        <h2
          id="settings-about-heading"
          tabIndex={-1}
          className="text-xl font-semibold tracking-tight outline-none"
        >
          {t("settings.about.title")}
        </h2>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          {t("settings.about.description")}
        </p>
      </header>
      <div className="divide-y divide-border/70 border-y border-border/70">
        <div className={settingRow}>
          <div>
            <p className="text-xs font-medium">{t("settings.about.version")}</p>
            <p className={settingDescription}>{t("settings.about.versionDescription")}</p>
          </div>
          <span className="justify-self-end font-mono text-xs tabular-nums text-muted-foreground">
            v{version}
          </span>
        </div>
        <div className={settingRow}>
          <div>
            <label htmlFor="settings-auto-update" className="text-xs font-medium">
              {t("settings.about.autoUpdate")}
            </label>
            <p id="settings-auto-update-description" className={settingDescription}>
              {t("settings.about.autoUpdateDescription")}
            </p>
          </div>
          <Switch
            id="settings-auto-update"
            aria-describedby="settings-auto-update-description"
            checked={preferences.autoUpdate}
            onCheckedChange={(autoUpdate) => setPreferences({ ...preferences, autoUpdate })}
            className="justify-self-end"
          />
        </div>
        <div className={settingRow}>
          <div>
            <span id="settings-update-interval-label" className="text-xs font-medium">
              {t("settings.about.checkInterval")}
            </span>
            <p id="settings-update-interval-description" className={settingDescription}>
              {preferences.autoUpdate
                ? t("settings.about.checkIntervalDescription")
                : t("settings.about.checkIntervalDisabled")}
            </p>
          </div>
          <Tabs
            value={preferences.interval}
            onValueChange={(interval) => {
              if (isUpdateInterval(interval)) setPreferences({ ...preferences, interval });
            }}
            className="w-full max-w-60 justify-self-end gap-0"
          >
            <TabsList
              aria-labelledby="settings-update-interval-label"
              aria-describedby="settings-update-interval-description"
              className="grid h-9 w-full grid-cols-4 rounded-full bg-muted/70 p-1"
            >
              {updateIntervals.map((interval) => (
                <TabsTrigger
                  key={interval}
                  value={interval}
                  disabled={!preferences.autoUpdate}
                  className="rounded-full px-2 text-xs data-[state=active]:shadow-sm"
                >
                  {t(`settings.about.intervals.${interval}`)}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      </div>
    </>
  );
}
