import { createLucideIcon } from "lucide-react";

export const BeforeAfterIcon = createLucideIcon("BeforeAfter", [
  ["rect", { x: 3, y: 5, width: 6, height: 14, rx: 0.5, key: "before" }],
  ["path", { d: "M12 2v20", key: "divider" }],
  [
    "rect",
    {
      x: 15,
      y: 5,
      width: 6,
      height: 14,
      rx: 0.5,
      fill: "currentColor",
      strokeWidth: 0,
      key: "after",
    },
  ],
]);
