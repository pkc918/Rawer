import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { PhotoHistogram } from "./PhotoHistogram";

describe("editor capture information", () => {
  it("displays cached capture settings without treating them as editing values", () => {
    const markup = renderToString(
      <PhotoHistogram
        original={false}
        photo={{
          id: "photo",
          name: "photo.CR3",
          metadata: {
            iso: 640,
            aperture: 5.6,
            exposureTime: 1 / 125,
            focalLength: 50,
            make: "Canon",
            model: "EOS R5",
          },
          adjustments: { exposure: 0, contrast: 0, saturation: 0 },
        }}
      />,
    );
    expect(markup).toContain("ISO 640");
    expect(markup).toContain("f/5.6");
    expect(markup).toContain("1/125s");
    expect(markup).toContain("Canon EOS R5");
    expect(markup).toContain("原图信息 · 只读");
  });

  it("does not replace missing capture settings with sample ISO, aperture or shutter values", () => {
    const markup = renderToString(
      <PhotoHistogram original={false} photo={{ id: "photo", name: "photo.png", metadata: {} }} />,
    );
    expect(markup).toContain("—");
    expect(markup).not.toContain("ISO 100");
    expect(markup).not.toContain("f/2.8");
    expect(markup).not.toContain("1/250s");
  });
});
