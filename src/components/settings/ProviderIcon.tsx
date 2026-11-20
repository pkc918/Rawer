import type { ModelProvider } from "@/features/settings/model-providers";
import { cn } from "@/lib/utils";

export function ProviderIcon({
  provider,
  className,
}: {
  provider: ModelProvider;
  className?: string;
}) {
  return (
    <img
      src={provider.icon}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={cn(
        "size-7 shrink-0 object-contain",
        provider.monochrome && "dark:invert",
        className,
      )}
    />
  );
}
