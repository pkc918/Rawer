import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";

type ProductLayoutProps = {
  children?: ReactNode;
  scrollable?: boolean;
  viewKey?: string;
};

export function ProductLayout({
  children,
  scrollable = true,
  viewKey = "home",
}: ProductLayoutProps) {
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
      aria-label="产品工作区"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-background shadow-[-2px_-2px_24px_rgb(0_0_0/0.03)] dark:shadow-[-2px_-2px_24px_rgb(0_0_0/0.1)]"
    >
      {scrollable ? (
        <ScrollArea
          viewportRef={viewportRef}
          data-slot="product-content"
          className="min-h-0 min-w-0 flex-1 [&_[data-slot=scroll-area-viewport]]:overscroll-contain"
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
