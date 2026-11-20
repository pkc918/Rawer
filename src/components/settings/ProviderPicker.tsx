import { Button } from "@/components/ui/button";
import {
  ProviderCategory,
  providerCategoryLabels,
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
  return (
    <div aria-label="可添加的供应商" className="space-y-4 rounded-xl border bg-card p-3">
      {Object.values(ProviderCategory).map((category) => {
        const items = providers.filter((provider) => provider.category === category);
        if (!items.length) return null;
        return (
          <section key={category} aria-label={providerCategoryLabels[category]}>
            <h3 className="mb-1.5 px-2 text-[11px] text-muted-foreground">
              {providerCategoryLabels[category]}
            </h3>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1 sm:grid-cols-3">
              {items.map((provider) => (
                <Button
                  key={provider.id}
                  type="button"
                  variant="ghost"
                  aria-label={`选择 ${provider.name}`}
                  onClick={() => onSelect(provider.id)}
                  className="h-9 min-w-0 justify-start gap-2.5 rounded-lg px-2 text-xs font-normal"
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
        <p className="px-2 py-3 text-xs text-muted-foreground">所有供应商均已添加</p>
      )}
    </div>
  );
}
