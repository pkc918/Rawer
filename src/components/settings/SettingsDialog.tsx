import { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { Blocks, Info, Search, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  GeneralSettings,
  type DirectoryChange,
  type DirectoryKey,
  type DirectoryValues,
} from "./GeneralSettings";
import { ModelSettings } from "./ModelSettings";
import { AboutSettings } from "./AboutSettings";

const sections = [
  { id: "general", icon: Settings },
  { id: "providers", icon: Blocks },
] as const;
const aboutSection = { id: "about", icon: Info } as const;
const allSections = [...sections, aboutSection];
type SettingsSection = (typeof allSections)[number]["id"];
const AboutIcon = aboutSection.icon;

export function SettingsDialog() {
  const { t, i18n } = useTranslation();
  const [search, setSearch] = useState("");
  const [section, setSection] = useState<SettingsSection>("general");
  const desktop = isTauri();
  const [directories, setDirectories] = useState<DirectoryValues>();
  const [directoryLoadFailed, setDirectoryLoadFailed] = useState(false);
  const [directoryChange, setDirectoryChange] = useState<DirectoryChange>();
  useEffect(() => setSearch(""), [i18n.resolvedLanguage]);
  const query = search.trim().toLowerCase();
  const matches = allSections.filter(({ id }) => t(`settings.${id}.keywords`).includes(query));
  const pageMatches = matches.filter(({ id }) => id !== "about");
  const showsAbout = matches.some(({ id }) => id === "about");

  function loadDirectories() {
    setDirectoryLoadFailed(false);
    void invoke<DirectoryValues>("get_directory_settings").then(setDirectories, () =>
      setDirectoryLoadFailed(true),
    );
  }

  async function changeDirectory(setting: DirectoryKey) {
    if (directoryChange && directoryChange.error === undefined) return;
    setDirectoryChange({ setting });
    try {
      const saved = await invoke<DirectoryValues | null>("choose_directory_setting", { setting });
      if (saved) setDirectories(saved);
      setDirectoryChange(undefined);
    } catch (error) {
      setDirectoryChange({
        setting,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) {
          setSection("general");
          if (desktop && !directories) loadDirectories();
        } else {
          setSearch("");
        }
      }}
    >
      <IconTooltip label={t("settings.title")} side="right">
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="toolbar"
            size="icon"
            aria-label={t("settings.title")}
            className="size-9"
          >
            <Settings aria-hidden="true" className="size-4.5" />
          </Button>
        </DialogTrigger>
      </IconTooltip>
      <DialogContent
        className="h-[min(720px,calc(100dvh-3rem))] max-w-[calc(100%-2rem)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-2xl border-border/60 p-0 shadow-[0_24px_80px_rgb(0_0_0/0.18)] duration-250 ease-out data-[state=closed]:duration-150 motion-reduce:animate-none sm:max-w-[1120px] lg:grid-cols-[184px_minmax(0,1fr)] lg:grid-rows-1"
        closeLabel={t("common.close")}
        overlayClassName="bg-black/15 backdrop-blur-sm duration-250 data-[state=closed]:duration-150 motion-reduce:animate-none dark:bg-black/40"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          document.getElementById(`settings-${section}-heading`)?.focus();
        }}
      >
        <aside className="flex min-h-0 flex-col border-b bg-muted/35 px-3 py-4 lg:border-r lg:border-b-0 lg:py-5">
          <DialogTitle className="px-3 text-2xl font-semibold tracking-tight">
            {t("settings.title")}
          </DialogTitle>
          <DialogDescription className="sr-only">{t("settings.description")}</DialogDescription>
          <div className="relative mt-3.5">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label={t("settings.search")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("settings.search")}
              className="h-8 rounded-full bg-transparent pl-8 text-sm shadow-none"
            />
          </div>
          <nav
            aria-label={t("settings.categories")}
            className="mt-3.5 flex min-h-0 flex-1 flex-col"
          >
            <div>
              <p className="mb-1.5 px-3 text-sm text-muted-foreground">{t("settings.app")}</p>
              {pageMatches.length ? (
                <div className="flex flex-wrap gap-1 lg:flex-col">
                  {pageMatches.map(({ id, icon: Icon }) => (
                    <Button
                      key={id}
                      type="button"
                      variant={section === id ? "secondary" : "ghost"}
                      aria-current={section === id ? "page" : undefined}
                      aria-controls="settings-content"
                      className="h-8 justify-start gap-2 rounded-lg px-3 lg:w-full"
                      onClick={() => setSection(id)}
                    >
                      <Icon aria-hidden="true" className="size-4" strokeWidth={1.6} />
                      {t(`settings.${id}.title`)}
                    </Button>
                  ))}
                </div>
              ) : (
                !showsAbout && (
                  <p role="status" className="px-3 py-2 text-xs text-muted-foreground">
                    {t("settings.noMatches")}
                  </p>
                )
              )}
            </div>
            {showsAbout && (
              <div className="mt-auto border-t border-border/70 pt-3 lg:pt-4">
                <Button
                  type="button"
                  variant={section === aboutSection.id ? "secondary" : "ghost"}
                  aria-current={section === aboutSection.id ? "page" : undefined}
                  aria-controls="settings-content"
                  className="h-8 w-full justify-start gap-2 rounded-lg px-3"
                  onClick={() => setSection(aboutSection.id)}
                >
                  <AboutIcon aria-hidden="true" className="size-4" strokeWidth={1.6} />
                  {t("settings.about.title")}
                </Button>
              </div>
            )}
          </nav>
        </aside>
        <ScrollArea key={section} className="min-h-0 min-w-0" id="settings-content">
          <div className="px-5 py-5 sm:px-6 md:py-6">
            {section === "general" ? (
              <GeneralSettings
                desktop={desktop}
                values={directories}
                loadFailed={directoryLoadFailed}
                change={directoryChange}
                onChange={(setting) => void changeDirectory(setting)}
              />
            ) : section === "providers" ? (
              <ModelSettings />
            ) : (
              <AboutSettings desktop={desktop} />
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
