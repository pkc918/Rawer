import type { ReactNode } from "react";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";

type ProductLayoutProps = {
  children?: ReactNode;
};

export function ProductLayout({ children }: ProductLayoutProps) {
  return (
    <main
      aria-label="产品工作区"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl bg-background shadow-[-2px_-2px_24px_rgb(0_0_0/0.03)] dark:shadow-[-2px_-2px_24px_rgb(0_0_0/0.1)]"
    >
      <ScrollArea
        data-slot="product-content"
        className="min-h-0 min-w-0 flex-1 [&_[data-slot=scroll-area-viewport]]:overscroll-contain"
      >
        {children}
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </main>
  );
}
