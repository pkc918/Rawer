import alpine from "@/assets/demo/alpine.jpg";
import coast from "@/assets/demo/coast.jpg";
import tokyo from "@/assets/demo/tokyo.jpg";
import lake from "@/assets/demo/lake.jpg";
import type { Project } from "./types";

// UI fixtures. User imports are held separately in the current workspace session.
export const demoProjects: Project[] = [
  {
    id: "demo-alpine",
    name: "山野之间",
    createdAt: "2026-11-02T08:32:00+08:00",
    updatedAt: "2026-11-02T08:32:00+08:00",
    photos: [{ id: "alpine", name: "山间湖泊.jpg", previewUrl: alpine }],
  },
  {
    id: "demo-coast",
    name: "日落之后",
    createdAt: "2026-10-30T17:46:00+08:00",
    updatedAt: "2026-11-03T08:12:00+08:00",
    photos: [{ id: "coast", name: "海岸日落.jpg", previewUrl: coast }],
  },
  {
    id: "demo-tokyo",
    name: "城市漫游",
    createdAt: "2026-10-28T20:15:00+08:00",
    updatedAt: "2026-11-02T21:05:00+08:00",
    photos: [{ id: "tokyo", name: "东京街头.jpg", previewUrl: tokyo }],
  },
  {
    id: "demo-lake",
    name: "湖畔的一天",
    createdAt: "2026-10-24T09:08:00+08:00",
    updatedAt: "2026-11-01T14:20:00+08:00",
    photos: [{ id: "lake", name: "湖畔.jpg", previewUrl: lake }],
  },
];
