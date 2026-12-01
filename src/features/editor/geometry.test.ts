import { describe, expect, it } from "vite-plus/test";
import {
  changeOrientation,
  defaultGeometry,
  geometryMatrix,
  invertGeometry,
  manualGeometryKeys,
  orientedAspect,
  projectGeometry,
  type GeometryGuide,
} from "./geometry";
import { constrainGeometryCrop, defaultCrop, orientCrop, rotateCropPoint } from "./crop";
import { uprightCorrection } from "./upright";
import { applyPhotoParameterEdit, createPhotoEditorState } from "./editor-parameters";
import { createPhotoEditDocument, readPhotoEditDocument } from "./photo-edit-document";

describe("photo geometry", () => {
  it("composes all manual transforms and maps edited canvas coordinates back to source", () => {
    const point = { x: 0.21, y: 0.31 };
    expect(geometryMatrix(defaultGeometry, 1.5)).toBeUndefined();
    for (const key of manualGeometryKeys) {
      const matrix = geometryMatrix({ ...defaultGeometry, [key]: defaultGeometry[key] + 5 }, 1.5)!;
      const output = projectGeometry(matrix, point);
      expect(output).not.toEqual(point);
      const source = projectGeometry(invertGeometry(matrix)!, output);
      expect(source.x).toBeCloseTo(point.x, 8);
      expect(source.y).toBeCloseTo(point.y, 8);
    }
  });

  it("rotates the crop and flips in the current viewing direction", () => {
    const base = {
      ...defaultCrop,
      x: 0.1,
      y: 0.2,
      width: 0.4,
      height: 0.5,
      angle: 8,
      aspect: 1.2,
      locked: true,
    };
    const turned = orientCrop(base, "right");
    expect(turned.x).toBeCloseTo(0.3);
    expect(turned.y).toBeCloseTo(0.1);
    expect(turned.aspect).toBeCloseTo(1 / 1.2);
    expect(turned.angle).toBe(8);
    const flipped = orientCrop(turned, "flipX");
    expect(flipped.x).toBeCloseTo(0.2);
    expect(flipped.angle).toBe(-8);

    const orientation = changeOrientation(changeOrientation(undefined, "right"), "flipX");
    const geometry = { ...defaultGeometry, orientation };
    expect(orientedAspect(geometry, 1.5)).toBeCloseTo(2 / 3);
    const matrix = geometryMatrix(geometry, 1.5)!;
    const point = projectGeometry(matrix, { x: 0.1, y: 0.3 });
    expect(point.x).toBeCloseTo(0.3);
    expect(point.y).toBeCloseTo(0.1);
    const next = changeOrientation(orientation, "left");
    expect(next).toEqual({ turns: 0, flipX: false, flipY: true });
  });

  it("preserves the crop ratio while excluding projective blank edges", () => {
    const geometry = { ...defaultGeometry, scale: 75, offsetX: 15, vertical: 25 };
    const sourceAspect = 1.5;
    const inverse = invertGeometry(geometryMatrix(geometry, sourceAspect)!)!;
    const target = { ...defaultCrop, angle: 0 };
    const fitted = constrainGeometryCrop(target, inverse, sourceAspect);
    expect(fitted.width / fitted.height).toBeCloseTo(target.width / target.height);
    expect(fitted.width).toBeGreaterThan(0.45);
    expect(fitted.width).toBeLessThan(1);
    for (const x of [fitted.x, fitted.x + fitted.width]) {
      for (const y of [fitted.y, fitted.y + fitted.height]) {
        const point = projectGeometry(
          inverse,
          rotateCropPoint({ x, y }, -fitted.angle, sourceAspect),
        );
        expect(point.x).toBeGreaterThanOrEqual(0);
        expect(point.x).toBeLessThanOrEqual(1);
        expect(point.y).toBeGreaterThanOrEqual(0);
        expect(point.y).toBeLessThanOrEqual(1);
      }
    }
    expect(constrainGeometryCrop(fitted, inverse, sourceAspect)).toEqual(fitted);
  });

  it("makes converging guided verticals parallel on a non-square photo", () => {
    const guides: GeometryGuide[] = [
      { start: { x: 0.28, y: 0.2 }, end: { x: 0.18, y: 0.85 } },
      { start: { x: 0.72, y: 0.2 }, end: { x: 0.82, y: 0.85 } },
    ];
    expect(uprightCorrection("guided", 1.5, undefined, guides.slice(0, 1))).toBeUndefined();
    const correction = uprightCorrection("guided", 1.5, undefined, guides)!;
    const matrix = geometryMatrix({ ...defaultGeometry, upright: "guided", correction }, 1.5)!;
    for (const { start, end } of guides) {
      expect(projectGeometry(matrix, start).x).toBeCloseTo(projectGeometry(matrix, end).x, 8);
    }
  });

  it("levels a sloped edge estimated from photo pixels", () => {
    const width = 180,
      height = 100;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const offset = (y * width + x) * 4;
        data.fill(y > 24 + 0.2 * x ? 230 : 20, offset, offset + 3);
        data[offset + 3] = 255;
      }
    }
    const aspect = width / height;
    const correction = uprightCorrection("level", aspect, { width, height, data } as ImageData)!;
    const matrix = geometryMatrix({ ...defaultGeometry, upright: "level", correction }, aspect)!;
    expect(projectGeometry(matrix, { x: 0.1, y: 0.276 }).y).toBeCloseTo(
      projectGeometry(matrix, { x: 0.9, y: 0.564 }).y,
      1,
    );
  });

  it("round-trips geometry independently of crop and restores it on redo", () => {
    const photo = { id: "1", name: "photo.jpg" };
    const state = createPhotoEditorState(photo);
    const geometry = {
      ...defaultGeometry,
      vertical: 24,
      scale: 110,
      constrainCrop: true,
      orientation: changeOrientation(undefined, "left"),
    };
    const edited = applyPhotoParameterEdit(photo, undefined, {
      type: "parameters",
      state: { ...state, geometry },
    })!;
    const document = createPhotoEditDocument(edited.photo);
    const reopened = readPhotoEditDocument(photo, JSON.parse(JSON.stringify(document)));
    expect(reopened.geometry).toEqual(geometry);
    expect(reopened.values).not.toHaveProperty("geometry");
    expect(reopened.values.crop).toEqual(state.values.crop);
    const undone = applyPhotoParameterEdit(edited.photo, edited.history, { type: "undo" })!;
    expect(undone.photo.adjustments.geometry).toBeUndefined();
    expect(
      applyPhotoParameterEdit(undone.photo, undone.history, { type: "redo" })!.photo.adjustments
        .geometry,
    ).toEqual(geometry);
  });
});
