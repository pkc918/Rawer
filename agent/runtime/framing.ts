import {
  changeOrientation,
  defaultGeometry,
  isCropSettings,
  orientCrop,
  orientedAspect,
  straightenAngle,
  type AgentPhotoSnapshot,
  type AgentParameterChanges,
} from "@rawer/shared";
import { resolveCropCommand } from "../schemas/crop.ts";
import type { FramingCommand } from "../schemas/framing.ts";

export function resolveFramingChanges(
  commands: FramingCommand[],
  photo: AgentPhotoSnapshot,
  sourceAspect: number,
): AgentParameterChanges {
  const cropEdit = commands.find((edit) => edit.type === "crop")?.command;
  const orientation = commands.find((edit) => edit.type === "orientation")?.command;
  let crop = photo.parameters.crop;
  let geometry = photo.geometry ?? defaultGeometry;

  // Apply a line measured on the original preview before remapping that crop for a turn or flip.
  if (cropEdit?.straighten) {
    const { start, end } = cropEdit.straighten;
    const frame = photo.renderedCrop ?? crop;
    const frameAspect = (orientedAspect(geometry, sourceAspect) * frame.width) / frame.height;
    crop = { ...crop, angle: crop.angle + straightenAngle(start, end, frameAspect) };
  }
  for (const action of orientation?.actions ?? []) {
    crop = orientCrop(crop, action);
    geometry = { ...geometry, orientation: changeOrientation(geometry.orientation, action) };
  }
  if (cropEdit) {
    const { straighten, ...edit } = cropEdit;
    crop = resolveCropCommand(
      straighten ? { ...edit, angle: crop.angle } : edit,
      crop,
      orientedAspect(geometry, sourceAspect),
    );
  }
  if ((cropEdit || orientation) && !isCropSettings(crop)) throw new Error("Invalid crop settings");

  return {
    ...(cropEdit || orientation ? { crop } : {}),
    ...(orientation ? { geometry } : {}),
  };
}
