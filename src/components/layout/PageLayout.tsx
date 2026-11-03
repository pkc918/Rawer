import type { ReactNode } from "react";

export function PageLayout({ children }: { children: ReactNode }) {
  return <div className="w-full min-w-0 p-5">{children}</div>;
}
