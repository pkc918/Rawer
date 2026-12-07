import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { appLanguages, defaultLocale } from "@/i18n";

const directorySettings = ["projectDirectory", "exportDirectory"] as const;

export type DirectoryKey = (typeof directorySettings)[number];

export type DirectoryValues = {
  projectDirectory: string;
  exportDirectory: string;
  projectRestartRequired: boolean;
};

const settingRow =
  "grid min-w-0 items-center gap-x-4 gap-y-1.5 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]";
const settingDescription = "mt-0.5 text-[10px] leading-3.5 text-muted-foreground";

export type DirectoryChange = { setting: DirectoryKey; error?: string };

function DirectorySetting({
  setting,
  value,
  busy,
  error,
  onChange,
}: {
  setting: DirectoryKey;
  value: string;
  busy: boolean;
  error?: string;
  onChange: () => void;
}) {
  const { t } = useTranslation();
  const label = t(`settings.general.${setting}.label`);

  return (
    <div className={settingRow}>
      <div>
        <p className="text-xs font-medium">{label}</p>
        <p className={settingDescription}>{t(`settings.general.${setting}.description`)}</p>
      </div>
      <div className="flex min-w-0 items-center justify-end gap-2">
        <span className="min-w-0 truncate text-xs text-muted-foreground" title={value}>
          {value}
        </span>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          aria-label={t("settings.general.changeDirectory", { label })}
          aria-haspopup="dialog"
          aria-disabled={busy}
          onClick={onChange}
        >
          {t("common.change")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-right text-xs text-destructive sm:col-span-2">
          {error}
        </p>
      )}
    </div>
  );
}

export function GeneralSettings({
  desktop,
  values,
  loadFailed,
  change,
  onChange,
}: {
  desktop: boolean;
  values?: DirectoryValues;
  loadFailed: boolean;
  change?: DirectoryChange;
  onChange: (setting: DirectoryKey) => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <>
      <header className="mb-5 pr-5">
        <h2
          id="settings-general-heading"
          tabIndex={-1}
          className="text-xl font-semibold tracking-tight outline-none"
        >
          {t("settings.general.title")}
        </h2>
        {!desktop && (
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {t("settings.general.desktopDirectories")}
          </p>
        )}
        {loadFailed && (
          <p role="alert" className="mt-1 text-xs leading-5 text-destructive">
            {t("settings.general.directoryLoadError")}
          </p>
        )}
        {values?.projectRestartRequired && (
          <p role="status" className="mt-1 text-xs leading-5 text-muted-foreground">
            {t("settings.general.projectRestartRequired")}
          </p>
        )}
      </header>
      <div className="divide-y divide-border/70 border-y border-border/70">
        {values &&
          directorySettings.map((setting) => (
            <DirectorySetting
              key={setting}
              setting={setting}
              value={values[setting]}
              busy={change !== undefined && change.error === undefined}
              error={change?.setting === setting ? change.error : undefined}
              onChange={() => onChange(setting)}
            />
          ))}
        <div className={settingRow}>
          <div>
            <label htmlFor="settings-language" className="text-xs font-medium">
              {t("settings.general.language")}
            </label>
            <p id="settings-language-description" className={settingDescription}>
              {t("settings.general.languageDescription")}
            </p>
          </div>
          <Select
            value={i18n.resolvedLanguage ?? defaultLocale}
            onValueChange={(language) => void i18n.changeLanguage(language)}
          >
            <SelectTrigger
              id="settings-language"
              aria-describedby="settings-language-description"
              size="sm"
              className="min-w-26 justify-self-end rounded-lg text-xs shadow-none"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" align="start">
              {appLanguages.map(({ value, label }) => (
                <SelectItem key={value} value={value} lang={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </>
  );
}
