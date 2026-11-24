import MarkdownRender from "markstream-react";
import { useLocalStorageState } from "ahooks";

export function AnswerMarkdown({ content, final = true }: { content: string; final?: boolean }) {
  const [theme] = useLocalStorageState<"light" | "dark">("rawer-theme", {
    defaultValue: "light",
    listenStorageChange: true,
  });

  return (
    <div className="min-w-0 text-xs leading-relaxed wrap-anywhere [&_.markstream-react]:text-inherit [&_blockquote]:border-foreground/15 [&_blockquote]:font-normal [&_blockquote]:text-muted-foreground [&_blockquote]:not-italic [&_h1]:text-base [&_h2]:text-sm [&_h3]:text-xs [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-foreground/5 [&_pre]:p-3! [&_pre]:text-[11px]! [&_pre]:leading-relaxed! [&_pre_code]:text-[11px] [&_table]:text-[11px]">
      <MarkdownRender
        content={content}
        final={final}
        fade={false}
        isDark={theme === "dark"}
        batchRendering={false}
        renderCodeBlocksAsPre
      />
    </div>
  );
}
