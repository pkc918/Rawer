import type { AppLocale } from "./appLocale.ts";
import type { LightParameters } from "./lightParameters.ts";
import type { ColorChanges } from "./colorParameters.ts";
import type { EffectsChanges } from "./effectsParameters.ts";
import type { CurveChanges } from "./curveParameters.ts";
import type { MixerChanges } from "./mixerParameters.ts";

import type { GradingChanges } from "./gradingParameters.ts";

import type { DetailChanges } from "./detailsParameters.ts";

import type { OpticsChanges } from "./opticsParameters.ts";

import type { LensBlurChanges } from "./lensBlurParameters.ts";

import type { CalibrationChanges } from "./calibrationParameters.ts";
import type { CropSettings } from "./cropParameters.ts";
import type { GeometrySettings } from "./geometryParameters.ts";
import type { AgentRemovalChanges } from "./removalParameters.ts";
import type { AgentMaskChange } from "./maskParameters.ts";
import type { AgentPhotoSnapshot } from "./agentPhoto.ts";

export type AgentParameterChanges = {
  grading?: GradingChanges;
  details?: DetailChanges;
  optics?: OpticsChanges;
  lensBlur?: LensBlurChanges;
  calibration?: CalibrationChanges;
  light?: Partial<LightParameters>;
  color?: ColorChanges;
  effects?: EffectsChanges;
  curves?: CurveChanges;
  mixer?: MixerChanges;
  crop?: CropSettings;
  geometry?: GeometrySettings;
  removal?: AgentRemovalChanges;
  maskOperations?: AgentMaskChange[];
};

export type AgentPreviewChanges = AgentParameterChanges & { resolveUpright?: true };

export const MAX_AGENT_ATTACHMENT_BYTES = 32 * 1024 * 1024;

export type AgentModelSelection = {
  providerId: string;
  accountId: string;
  modelId: string;
};

export type AgentAttachment = {
  id: string;
  name: string;
  mimeType: string;
  byteLength: number;
  dataBase64: string;
};

export type AgentSendRequest = {
  type: "send";
  requestId: string;
  conversationId: string;
  photoId: string;
  prompt: string;
  model: AgentModelSelection | null;
  teachingMode: boolean;
  locale?: AppLocale;
  attachments: AgentAttachment[];
  photo?: AgentPhotoSnapshot;
};

export type AgentPreviewRequest = {
  type: "preview";
  requestId: string;
  conversationId: string;
  photoId: string;
  previewId: string;
  changes: AgentPreviewChanges;
};
export type AgentPreviewResult = {
  type: "preview_result";
  requestId: string;
  conversationId: string;
  photoId: string;
  previewId: string;
} & (
  | { snapshot: AgentPhotoSnapshot; error?: never }
  | { error: "Preview unavailable"; snapshot?: never }
);

export type AgentDelta = {
  type: "delta";
  requestId: string;
  conversationId: string;
  text: string;
};

export type AgentReply = {
  type: "completed";
  requestId: string;
  conversationId: string;
  messageCount: number;
  text: string;
  model: AgentModelSelection;
  gradingChanges?: GradingChanges;
  detailChanges?: DetailChanges;
  opticsChanges?: OpticsChanges;
  lensBlurChanges?: LensBlurChanges;
  calibrationChanges?: CalibrationChanges;
  lightChanges?: Partial<LightParameters>;
  colorChanges?: ColorChanges;
  effectsChanges?: EffectsChanges;
  curveChanges?: CurveChanges;
  mixerChanges?: MixerChanges;
  cropChanges?: CropSettings;
  geometryChanges?: GeometrySettings;
  removalChanges?: AgentRemovalChanges;
  maskChanges?: AgentMaskChange[];
};

/** Native-to-Node only. Never returned to the WebView or retained in conversation history. */
export type AgentConnection = {
  apiKey: string;
  baseURL: string;
  protocol?: "openai-chat" | "openai-responses" | "anthropic" | "gemini";
};

/** Native-to-Node envelope. Connection details never enter the conversation request. */
export type AgentGenerateRequest = {
  type: "generate";
  request: AgentSendRequest & { model: AgentModelSelection };
  connection: AgentConnection;
};

export type AgentError = { type: "error"; requestId: string | null; message: string };
export type AgentResponse = AgentDelta | AgentReply | AgentError | AgentPreviewRequest;
