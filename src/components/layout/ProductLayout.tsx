import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

type ProductLayoutProps = {
  children?: ReactNode;
  scrollable?: boolean;
  viewKey?: string;
  className?: string;
};

export function ProductLayout({
  children,
  scrollable = true,
  viewKey = "home",
  className,
}: ProductLayoutProps) {
  const { t } = useTranslation();
  const viewportRef = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!scrollable || !viewport) return;
    viewport.scrollTop = positions.current.get(viewKey) ?? 0;
    const savePosition = () => positions.current.set(viewKey, viewport.scrollTop);
    viewport.addEventListener("scroll", savePosition, { passive: true });
    return () => viewport.removeEventListener("scroll", savePosition);
  }, [scrollable, viewKey]);
  return (
    <main
      aria-label={t("navigation.workspace")}
      className={cn(
        "relative isolate flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-background shadow-[0_4px_20px_rgb(0_0_0/0.04)] ring-1 ring-black/5 dark:shadow-[0_4px_20px_rgb(0_0_0/0.16)] dark:ring-white/5",
        className,
      )}
    >
      {scrollable ? (
        <ScrollArea
          viewportRef={viewportRef}
          data-slot="product-content"
          className="min-h-0 min-w-0 flex-1 [&_[data-slot=scroll-area-viewport]]:overscroll-contain [&_[data-slot=scroll-area-viewport]>div]:!flex [&_[data-slot=scroll-area-viewport]>div]:min-h-full [&_[data-slot=scroll-area-viewport]>div]:flex-col"
        >
          {children}
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
      ) : (
        children
      )}
    </main>
  );
}
