import { expect, it } from "vite-plus/test";
import { defaultExportName, exportFileName, exportMetadataFor } from "./export-options";

it("suggests a file name based on the source photo", () => {
  expect(defaultExportName("夏日旅程.DNG")).toBe("夏日旅程-edited");
  expect(defaultExportName("COM1.v2.RAW")).toBe("_COM1.v2-edited");
});

it("keeps directory separators and high-risk device names out of export names", () => {
  expect(exportFileName(" 夏日.v2.JPG ")).toBe("夏日.v2");
  expect(exportFileName("photo.PNG")).toBe("photo");
  expect(exportFileName("photo.jpeg")).toBe("photo");
  for (const invalid of ["", "..", "../test", "a\\b", "CON", "LPT².example"]) {
    expect(exportFileName(invalid)).toBeUndefined();
  }
});

it("keeps only non-empty copyright and contact metadata for export", () => {
  expect(
    exportMetadataFor({
      artist: " Jane ",
      copyright: "Copyright Jane",
      description: "   ",
      creatorContactInfo: {
        email: "jane@example.com",
        phone: " ",
      },
    }),
  ).toEqual({
    artist: "Jane",
    copyright: "Copyright Jane",
    creatorContactInfo: { email: "jane@example.com" },
  });
  expect(exportMetadataFor({ iso: 100 })).toBeUndefined();
});
