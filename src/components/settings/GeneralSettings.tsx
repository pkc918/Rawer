import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { appLanguages, defaultLocale } from "@/i18n";

const directorySettings = ["projectDirectory", "exportDirectory"] as const;

export type GeneralSettingsValues = {
  projectDirectory: string;
  exportDirectory: string;
};

const settingRow =
  "grid min-w-0 items-center gap-x-4 gap-y-2 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]";

function DirectorySetting({
  setting,
  value,
  onChange,
}: {
  setting: (typeof directorySettings)[number];
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string>();
  const changeButton = useRef<HTMLButtonElement>(null);
  const label = t(`settings.general.${setting}.label`);
  const labelId = `${setting}-label`;
  const descriptionId = `${setting}-description`;
  const formId = `${setting}-edit`;

  function closeEditor() {
    setDraft(undefined);
    changeButton.current?.focus();
  }

  return (
    <div className={settingRow}>
      <div>
        <p id={labelId} className="text-sm font-medium">
          {label}
        </p>
        <p id={descriptionId} className="mt-0.5 text-xs leading-5 text-muted-foreground">
          {t(`settings.general.${setting}.description`)}
        </p>
      </div>
      <div className="flex min-w-0 max-w-full items-center justify-end gap-3 sm:justify-self-end">
        <span className="min-w-0 truncate text-sm text-muted-foreground" title={value || undefined}>
          {value || t("settings.general.notSet")}
        </span>
        <Button
          ref={changeButton}
          type="button"
          variant="secondary"
          size="sm"
          className="rounded-lg"
          aria-label={t("settings.general.changeDirectory", { label })}
          aria-expanded={draft !== undefined}
          aria-controls={draft !== undefined ? formId : undefined}
          onClick={() => setDraft(draft === undefined ? value : undefined)}
        >
          {t("common.change")}
        </Button>
      </div>
      {draft !== undefined && (
        <form
          id={formId}
          className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:col-span-2"
          onSubmit={(event) => {
            event.preventDefault();
            onChange(draft);
            closeEditor();
          }}
        >
          <Input
            aria-labelledby={labelId}
            aria-describedby={descriptionId}
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t("settings.general.folderPlaceholder")}
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            className="flex-auto basis-full text-sm sm:basis-48"
          />
          <Button type="button" variant="ghost" size="sm" onClick={closeEditor}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" size="sm">
            {t("common.confirm")}
          </Button>
        </form>
      )}
    </div>
  );
}

export function GeneralSettings({
  values,
  onChange,
}: {
  values: GeneralSettingsValues;
  onChange: (values: GeneralSettingsValues) => void;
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
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          {t("settings.general.directoryPreview")}
        </p>
      </header>
      <div className="divide-y divide-border/70 border-y border-border/70">
        {directorySettings.map((setting) => (
          <DirectorySetting
            key={setting}
            setting={setting}
            value={values[setting]}
            onChange={(value) => onChange({ ...values, [setting]: value })}
          />
        ))}
        <div className={settingRow}>
          <div>
            <label htmlFor="settings-language" className="text-sm font-medium">
              {t("settings.general.language")}
            </label>
            <p
              id="settings-language-description"
              className="mt-0.5 text-xs leading-5 text-muted-foreground"
            >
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
              className="min-w-26 justify-self-end rounded-lg shadow-none"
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
