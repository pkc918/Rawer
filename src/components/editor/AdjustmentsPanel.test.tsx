import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { TooltipProvider } from "@/components/ui/tooltip";
import { analyzePixels } from "@/features/editor/photo-analysis";
import { AdjustmentsPanel } from "./AdjustmentsPanel";

describe("editor adjustment panels", () => {
  it("keeps all adjustment sections visible for RAW and ordinary photos", () => {
    for (const isRaw of [true, false]) {
      const markup = renderToString(
        <TooltipProvider>
          <AdjustmentsPanel
            id="adjustments"
            open
            photo={{ id: "photo", name: "photo.CR3", isRaw }}
            original={false}
            onToggleOriginal={() => {}}
            onAdjustmentsChange={() => {}}
          />
        </TooltipProvider>,
      );
      for (const title of [
        "亮",
        "颜色",
        "效果",
        "曲线",
        "混色器",
        "颜色分级",
        "细节",
        "光学",
        "镜头模糊",
        "校准",
      ]) {
        expect(markup).toContain(`>${title}</span>`);
      }
      expect(markup).not.toContain('aria-expanded="true"');
      expect(markup.match(/aria-expanded="false"/g)).toHaveLength(10);
    }
  });
  it("keeps preview implementation details out of the photo information", () => {
    for (const previewKind of ["embedded", "developed"] as const) {
      const markup = renderToString(
        <TooltipProvider>
          <AdjustmentsPanel
            id="adjustments"
            open
            photo={{
              id: "raw",
              name: "photo.CR3",
              isRaw: true,
              previewKind,
              metadataStatus: "unavailable",
              metadata: {},
            }}
            original={false}
            onToggleOriginal={() => {}}
            onAdjustmentsChange={() => {}}
          />
        </TooltipProvider>,
      );
      expect(markup).toContain('aria-label="照片信息"');
      expect(markup).not.toContain("RAW 显影预览");
      expect(markup).not.toContain("当前显示相机内嵌预览");
      expect(markup).not.toContain("这张照片的部分信息暂时无法读取");
    }
  });
  it("shows three unfilled RGB lines above crop even in RAW editing", () => {
    const pixels = {
      width: 1,
      height: 1,
      data: new Uint8ClampedArray([0, 128, 255, 255]),
    } as ImageData;
    const crop = renderToString(
      <TooltipProvider>
        <AdjustmentsPanel
          tool="crop"
          id="adjustments"
          open
          photo={{ id: "photo", name: "photo.ARW", isRaw: true }}
          histogram={{ analysis: analyzePixels(pixels) }}
          original={false}
          onToggleOriginal={() => {}}
          onAdjustmentsChange={() => {}}
        />
      </TooltipProvider>,
    );
    for (const color of ["#f87171", "#4ade80", "#60a5fa"]) {
      expect(crop).toMatch(new RegExp('<path[^>]*fill="none"[^>]*stroke="' + color + '"'));
    }
    expect(crop).toContain("暗部溢出警告");
    expect(crop).toContain("高光溢出警告");
    expect(crop).toContain("拍摄参数");
    expect(crop).toContain('aria-label="裁剪宽高比"');
    expect(crop).toContain(">原始比例<");
    for (const ratio of ["1:1", "4:3", "16:9"]) {
      expect(crop).toContain(`aria-label="${ratio}" aria-pressed="false"`);
    }
    expect(crop).toContain('aria-label="裁剪角度数值"');
    expect(crop).not.toContain('aria-label="矫正"');
    expect(crop).toContain("限制裁切");
    expect(crop.indexOf('aria-label="旋转和翻转"')).toBeLessThan(crop.indexOf('aria-label="几何"'));
    for (const label of [
      "顺时针旋转 90°",
      "逆时针旋转 90°",
      "水平翻转",
      "垂直翻转",
      "关闭",
      "自动",
      "水平校正",
      "垂直校正",
      "完全校正",
      "引导式",
      "预览几何效果",
      "垂直数值",
      "水平数值",
      "旋转数值",
      "长宽比数值",
      "缩放数值",
      "横向补正数值",
      "纵向补正数值",
    ]) {
      expect(crop).toContain(`aria-label="${label}"`);
    }
  });

  it("replaces the legacy toolbar icons with two retouch sections", () => {
    const markup = renderToString(
      <TooltipProvider>
        <AdjustmentsPanel
          tool="remove"
          id="adjustments"
          open
          photo={{ id: "photo", name: "photo.jpg" }}
          original={false}
          onToggleOriginal={() => {}}
          onAdjustmentsChange={() => {}}
        />
      </TooltipProvider>,
    );
    expect(markup.match(/role="tab"/g)).toHaveLength(4);
    for (const label of ["调整", "裁剪", "移去", "蒙版", "原图对比", "修复", "仿制", "去除瑕疵"]) {
      expect(markup).toContain(`aria-label="${label}"`);
    }
    for (const label of ["反射", "人物", "污点"]) expect(markup).toContain(`>${label}<`);
  });

  it("keeps original comparison available when a RAW preview has no URL", () => {
    const markup = renderToString(
      <TooltipProvider>
        <AdjustmentsPanel
          id="adjustments"
          open
          photo={{ id: "photo", name: "photo.CR3", isRaw: true }}
          original={false}
          onToggleOriginal={() => {}}
          onAdjustmentsChange={() => {}}
        />
      </TooltipProvider>,
    );
    const button = markup.match(/<button[^>]*aria-label="原图对比"[^>]*>/)?.[0];
    expect(button).toBeDefined();
    expect(button).not.toContain(' disabled=""');
  });
});
