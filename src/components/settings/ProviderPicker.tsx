import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
  ProviderCategory,
  type ModelProvider,
  type ProviderId,
} from "@/features/settings/model-providers";
import { ProviderIcon } from "./ProviderIcon";

export function ProviderPicker({
  providers,
  onSelect,
}: {
  providers: readonly ModelProvider[];
  onSelect: (id: ProviderId) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      aria-label={t("settings.providers.available")}
      className="space-y-4 rounded-xl border bg-card p-3"
    >
      {Object.values(ProviderCategory).map((category) => {
        const items = providers.filter((provider) => provider.category === category);
        if (!items.length) return null;
        const label = t(`settings.providers.categories.${category}`);
        return (
          <section key={category} aria-label={label}>
            <h3 className="mb-1.5 px-2 text-sm font-medium text-muted-foreground">{label}</h3>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1 sm:grid-cols-3">
              {items.map((provider) => (
                <Button
                  key={provider.id}
                  type="button"
                  variant="ghost"
                  aria-label={t("settings.providers.select", { provider: provider.name })}
                  onClick={() => onSelect(provider.id)}
                  className="h-9 min-w-0 justify-start gap-2.5 rounded-lg px-2 font-normal"
                >
                  <ProviderIcon provider={provider} className="size-4.5" />
                  <span className="truncate">{provider.name}</span>
                </Button>
              ))}
            </div>
          </section>
        );
      })}
      {!providers.length && (
        <p className="px-2 py-3 text-xs text-muted-foreground">
          {t("settings.providers.allAdded")}
        </p>
      )}
    </div>
  );
}
