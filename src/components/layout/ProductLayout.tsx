import type { ReactNode } from "react";

type ProductLayoutProps = {
  children?: ReactNode;
};

export function ProductLayout({ children }: ProductLayoutProps) {
  return (
    <main
      aria-label="产品工作区"
      className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-zinc-200/80 bg-white"
    >
      <div
        data-slot="product-content"
        className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain"
      >
        {children}
      </div>
    </main>
  );
}
