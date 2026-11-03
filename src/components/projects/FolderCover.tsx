import { useId } from "react";
import { cn } from "@/lib/utils";

const folderPath =
  "M18 22h65c6 0 9 2 13 7l10 12h116a12 12 0 0 1 12 12v102a12 12 0 0 1-12 12H18a12 12 0 0 1-12-12V34a12 12 0 0 1 12-12Z";

export function FolderCover({
  coverUrl,
  className,
  crop = false,
}: {
  coverUrl?: string;
  className?: string;
  crop?: boolean;
}) {
  const id = useId();
  const clipId = `${id}-folder`;
  const blurId = `${id}-blur`;

  return (
    <svg
      aria-hidden="true"
      viewBox={crop ? "6 22 228 145" : "0 0 240 184"}
      fill="none"
      className={cn("w-full overflow-visible", className)}
    >
      <defs>
        <clipPath id={clipId}>
          <path d={folderPath} />
        </clipPath>
        <filter id={blurId} x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <path d={folderPath} className="fill-zinc-200 dark:fill-zinc-700" />
      <g clipPath={`url(#${clipId})`}>
        {coverUrl && (
          <image
            href={coverUrl}
            x="-12"
            y="8"
            width="264"
            height="175"
            preserveAspectRatio="xMidYMid slice"
            filter={`url(#${blurId})`}
            opacity="0.9"
          />
        )}
        <path d={folderPath} className="fill-white/15 dark:fill-black/10" />
        <path
          d="M6 60c43-7 72-7 114-2s76 6 114-1v110H6Z"
          className="fill-white/25 stroke-white/45 dark:fill-zinc-900/15 dark:stroke-white/15"
        />
        <path
          d="M22 80h48"
          className="stroke-white/55 dark:stroke-white/30"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>
      <path d={folderPath} className="stroke-black/5 dark:stroke-white/10" />
    </svg>
  );
}
