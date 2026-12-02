import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { PhotoHistogram, PhotoInfo } from "./PhotoHistogram";

describe("editor capture information", () => {
  it("distinguishes loading from an unsupported editing state", () => {
    const markup = renderToString(<PhotoHistogram metadata={{}} disabled loading />);
    expect(markup).toContain("正在加载原尺寸图像");
    expect(markup).not.toContain("当前照片暂不可调");
  });

  it("displays capture settings in the histogram and camera details in photo information", () => {
    const metadata = {
      iso: 640,
      aperture: 5.6,
      exposureTime: 1 / 125,
      focalLength: 50,
      make: "Canon",
      model: "EOS R5",
    };
    const histogram = renderToString(<PhotoHistogram metadata={metadata} />);
    expect(histogram).toContain("ISO 640");
    expect(histogram).toContain("f/5.6");
    expect(histogram).toContain("1/125s");
    expect(histogram).not.toContain("照片信息");
    const info = renderToString(<PhotoInfo metadata={metadata} />);
    expect(info).toContain("Canon EOS R5");
    expect(info).toContain("照片信息");
  });

  it("does not replace missing capture settings with sample ISO, aperture or shutter values", () => {
    const markup = renderToString(<PhotoHistogram metadata={{}} />);
    expect(markup).toContain("—");
    expect(markup).not.toContain("ISO 100");
    expect(markup).not.toContain("f/2.8");
    expect(markup).not.toContain("1/250s");
  });
});
