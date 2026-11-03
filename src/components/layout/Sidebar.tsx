import { House, UserRound } from "lucide-react";

export function Sidebar() {
  return (
    <aside
      aria-label="应用侧栏"
      className="flex min-h-0 w-13 shrink-0 flex-col items-center justify-between overflow-hidden py-2"
    >
      <nav aria-label="主导航" className="flex flex-col items-center">
        <button
          type="button"
          aria-label="首页"
          aria-current="page"
          title="首页"
          className="flex size-9 items-center justify-center rounded-lg bg-zinc-200/70 text-zinc-900 transition-colors hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-500"
        >
          <House aria-hidden="true" size={18} strokeWidth={2} />
        </button>
      </nav>

      <div aria-label="用户区域" className="flex shrink-0 flex-col items-center">
        <button
          type="button"
          aria-label="用户"
          title="用户"
          className="flex size-7 items-center justify-center rounded-full bg-teal-600 text-white transition-colors hover:bg-teal-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <UserRound aria-hidden="true" size={16} strokeWidth={1.8} />
        </button>
      </div>
    </aside>
  );
}
