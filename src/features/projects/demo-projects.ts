import canon5d from "@/assets/demo/canon-eos-5d.CR2?url";
import canonR6 from "@/assets/demo/canon-eos-r6.CR3?url";
import nikonD70 from "@/assets/demo/nikon-d70.NEF?url";
import sonyA7s from "@/assets/demo/sony-a7s.ARW?url";
import sonyA6400 from "@/assets/demo/sony-a6400.ARW?url";
import type { Project } from "./types";

// Keep the original demo IDs so existing libraries can migrate in place.
// These URLs point to untouched sensor originals, never image-preview sources.
export const demoDefinitions = [
  {
    projectId: "demo-alpine",
    legacyName: "山野之间",
    name: "Canon EOS 5D · CR2",
    photoId: "alpine",
    fileName: "canon-eos-5d.CR2",
    source: canon5d,
    createdAt: "2026-11-02T08:32:00+08:00",
    updatedAt: "2026-11-02T08:32:00+08:00",
  },
  {
    projectId: "demo-coast",
    legacyName: "日落之后",
    name: "Canon EOS R6 · CR3",
    photoId: "coast",
    fileName: "canon-eos-r6.CR3",
    source: canonR6,
    createdAt: "2026-10-30T17:46:00+08:00",
    updatedAt: "2026-11-03T08:12:00+08:00",
  },
  {
    projectId: "demo-tokyo",
    legacyName: "城市漫游",
    name: "Nikon D70 · NEF",
    photoId: "tokyo",
    fileName: "nikon-d70.NEF",
    source: nikonD70,
    createdAt: "2026-10-28T20:15:00+08:00",
    updatedAt: "2026-11-02T21:05:00+08:00",
  },
  {
    projectId: "demo-lake",
    legacyName: "湖畔的一天",
    name: "Sony α7S · ARW",
    photoId: "lake",
    fileName: "sony-a7s.ARW",
    source: sonyA7s,
    createdAt: "2026-10-24T09:08:00+08:00",
    updatedAt: "2026-11-01T14:20:00+08:00",
  },
  {
    projectId: "demo-sony-a6400",
    legacyName: undefined,
    name: "Sony α6400 · ARW",
    photoId: "sony-a6400",
    fileName: "sony-a6400.ARW",
    source: sonyA6400,
    createdAt: "2026-11-09T00:00:00+08:00",
    updatedAt: "2026-11-09T00:00:00+08:00",
  },
];

export const demoProjects: Project[] = demoDefinitions.map((demo) => ({
  id: demo.projectId,
  name: demo.name,
  createdAt: demo.createdAt,
  updatedAt: demo.updatedAt,
  photos: [{ id: demo.photoId, name: demo.fileName, isRaw: true }],
}));
