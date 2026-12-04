import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { sendAgentMessage } from "./send";
import { prepareAgentRequest } from "./request";
import { publishToAgent } from "./transport";
import { defaultCrop, defaultGeometry, defaultMaskAdjustments } from "@rawer/shared";
import type { AgentMaskChange, AgentReply, AgentSendRequest } from "@rawer/shared";
import { defaultLocale, i18n } from "@/i18n";
import { agentPhoto } from "../../../tests/fixtures/agentPhoto";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  isTauri: vi.fn(),
  Channel: class {
    onmessage = (_value: unknown) => {};
  },
}));

function draft() {
  return {
    requestId: crypto.randomUUID(),
    conversationId: "conversation-1",
    photoId: "photo-1",
    prompt: "原始 prompt",
    model: { providerId: "deepseek", accountId: "account-1", modelId: "model-a" },
    teachingMode: true,
    attachments: [] as { id: string; file: File }[],
  };
}

function completed(request: AgentSendRequest, messageCount = 1): AgentReply {
  return {
    type: "completed",
    requestId: request.requestId,
    conversationId: request.conversationId,
    messageCount,
    text: "先暖化白平衡，保留高光细节。\n然后降低饱和度，营造柔和的胶片感。",
    model: { providerId: "deepseek", accountId: "actual-account", modelId: "actual-model" },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isTauri).mockReturnValue(true);
  vi.mocked(invoke).mockImplementation(async (_command, args) => {
    const { request } = args as { request: Awaited<ReturnType<typeof prepareAgentRequest>> };
    return completed(request);
  });
});

describe("Agent send snapshots", () => {
  it("forwards correlated preview events, waits for the real renderer and submits the result", async () => {
    const request = await prepareAgentRequest(draft());
    request.photo = agentPhoto();
    const preview = vi.fn(async () => agentPhoto());
    const done = deferred<AgentReply>();
    vi.mocked(invoke).mockImplementation(async (command, args) => {
      if (command === "submit_agent_preview") {
        expect(args).toMatchObject({
          response: {
            type: "preview_result",
            requestId: request.requestId,
            previewId: "preview-1",
            snapshot: agentPhoto(),
          },
        });
        done.resolve(completed(request));
        return undefined;
      }
      const { onEvent } = args as { onEvent: { onmessage: (value: unknown) => void } };
      const event = {
        type: "preview",
        requestId: request.requestId,
        conversationId: request.conversationId,
        photoId: request.photoId,
        previewId: "preview-1",
        changes: { light: { exposure: 1 } },
      };
      onEvent.onmessage({ ...event, requestId: "other" });
      onEvent.onmessage(event);
      onEvent.onmessage(event);
      return done.promise;
    });
    expect(await publishToAgent(request, undefined, preview)).toEqual(completed(request));
    expect(preview).toHaveBeenCalledExactlyOnceWith({ light: { exposure: 1 } });
    expect(invoke).toHaveBeenCalledTimes(2);
  });
  it("reports renderer failure without submitting private error text", async () => {
    const request = await prepareAgentRequest(draft());
    const done = deferred<AgentReply>();
    vi.mocked(invoke).mockImplementation(async (command, args) => {
      if (command === "submit_agent_preview") {
        expect(args).toEqual({
          response: {
            type: "preview_result",
            requestId: request.requestId,
            conversationId: request.conversationId,
            photoId: request.photoId,
            previewId: "preview-1",
            error: "Preview unavailable",
          },
        });
        done.resolve(completed(request));
        return undefined;
      }
      const { onEvent } = args as { onEvent: { onmessage: (value: unknown) => void } };
      onEvent.onmessage({
        type: "preview",
        requestId: request.requestId,
        conversationId: request.conversationId,
        photoId: request.photoId,
        previewId: "preview-1",
        changes: { light: { exposure: 1 } },
      });
      return done.promise;
    });
    await expect(
      publishToAgent(request, undefined, async () => {
        throw new Error("照片已被修改");
      }),
    ).rejects.toThrow("照片已被修改");
  });
  it("forwards mask previews and rejects unvalidated completed mask operations", async () => {
    const request = await prepareAgentRequest(draft());
    const masks: AgentMaskChange[] = [{ kind: "sky", adjustments: { highlights: -15 } }];
    const result = { ...completed(request), maskChanges: masks };
    const snapshot = agentPhoto();
    snapshot.masks = {
      items: [
        {
          id: "sky",
          name: "天空",
          source: "sky",
          enabled: true,
          inverted: false,
          adjustments: { ...defaultMaskAdjustments, highlights: -15 },
        },
      ],
      creation: [{ kind: "sky", status: "created", id: "sky" }],
    };
    const preview = vi.fn(async () => snapshot);
    const done = deferred<AgentReply>();
    vi.mocked(invoke).mockImplementation(async (command, args) => {
      if (command === "submit_agent_preview") {
        expect(args).toMatchObject({ response: { snapshot, previewId: "sky-preview" } });
        done.resolve(result);
        return undefined;
      }
      const { onEvent } = args as { onEvent: { onmessage: (value: unknown) => void } };
      const { requestId, conversationId, photoId } = request;
      const event = {
        type: "preview",
        requestId,
        conversationId,
        photoId,
        previewId: "sky-preview",
      };
      onEvent.onmessage({
        ...event,
        changes: { maskOperations: [{ kind: "sky", adjustments: { highlights: -101 } }] },
      });
      onEvent.onmessage({ ...event, changes: { maskOperations: masks } });
      return done.promise;
    });
    await expect(publishToAgent(request, undefined, preview)).resolves.toEqual(result);
    expect(preview).toHaveBeenCalledExactlyOnceWith({ maskOperations: masks });
    vi.mocked(invoke).mockResolvedValueOnce({
      ...result,
      maskChanges: [{ kind: "sky", adjustments: {}, field: {} }],
    });
    await expect(publishToAgent(request)).rejects.toThrow("Agent 返回了无效的蒙版操作");
  });
  it("returns validated calibration changes", async () => {
    const request = await prepareAgentRequest(draft());
    const reply = {
      ...completed(request),
      calibrationChanges: { shadowTint: 0, redSaturation: -20, blueSaturation: 10 },
    };
    vi.mocked(invoke).mockResolvedValueOnce(reply);
    expect(await publishToAgent(request)).toEqual(reply);
  });
  it("accepts complete crop changes and rejects a crop outside the image", async () => {
    const request = await prepareAgentRequest(draft());
    const crop = { ...defaultCrop, x: 0.1, width: 0.8 };
    const reply = { ...completed(request), cropChanges: crop };
    vi.mocked(invoke).mockResolvedValueOnce(reply);
    await expect(publishToAgent(request)).resolves.toEqual(reply);
    vi.mocked(invoke).mockResolvedValueOnce({ ...reply, cropChanges: { ...crop, x: 0.5 } });
    await expect(publishToAgent(request)).rejects.toThrow("Agent 返回了无效的裁剪参数");
  });
  it("accepts geometry changes and rejects out-of-range orientation", async () => {
    const request = await prepareAgentRequest(draft());
    const geometry = { ...defaultGeometry, orientation: { turns: 1, flipX: true, flipY: false } };
    const reply = { ...completed(request), geometryChanges: geometry };
    vi.mocked(invoke).mockResolvedValueOnce(reply);
    await expect(publishToAgent(request)).resolves.toEqual(reply);
    vi.mocked(invoke).mockResolvedValueOnce({
      ...reply,
      geometryChanges: { ...geometry, orientation: { ...geometry.orientation, turns: 4 } },
    });
    await expect(publishToAgent(request)).rejects.toThrow("Agent 返回了无效的几何参数");
  });
  it.each([
    null,
    [],
    {},
    { enabled: null },
    { enabled: 1 },
    { shadowTint: -101 },
    { redHue: 101 },
    { redSaturation: "20" },
    { greenHue: -101 },
    { greenSaturation: 101 },
    { blueHue: -101 },
    { blueSaturation: 101 },
    { exposure: 1 },
  ])("rejects invalid calibration responses: %j", async (changes) => {
    const request = await prepareAgentRequest(draft());
    vi.mocked(invoke).mockResolvedValueOnce({ ...completed(request), calibrationChanges: changes });
    await expect(publishToAgent(request)).rejects.toThrow("无效的校准参数");
  });
  it("returns validated lensBlur changes", async () => {
    const request = await prepareAgentRequest(draft());
    const reply = {
      ...completed(request),
      lensBlurChanges: { amount: 40, shape: "pentagon", focusNear: 10, focusFar: 60 },
    };
    vi.mocked(invoke).mockResolvedValueOnce(reply);
    expect(await publishToAgent(request)).toEqual(reply);
  });
  it.each([
    null,
    [],
    {},
    { enabled: null },
    { amount: 101 },
    { angle: 181 },
    { shape: "square" },
    { source: "other" },
    { source: "map" },
    { focusNear: 10 },
    { focusFar: 60 },
    { focusNear: 60, focusFar: 10 },
    { depthMap: { width: 2, height: 2, values: [0] } },
    { strokes: [{ mode: "focus", size: 0, feather: 50, points: [{ x: 0, y: 0 }] }] },
    { exposure: 1 },
  ])("rejects invalid lensBlur responses: %j", async (changes) => {
    const request = await prepareAgentRequest(draft());
    vi.mocked(invoke).mockResolvedValueOnce({ ...completed(request), lensBlurChanges: changes });
    await expect(publishToAgent(request)).rejects.toThrow("无效的镜头模糊参数");
  });
  it("returns validated optics changes", async () => {
    const request = await prepareAgentRequest(draft());
    const reply = {
      ...completed(request),
      opticsChanges: { distortion: -10, removeAberration: true, profileEnabled: false },
    };
    vi.mocked(invoke).mockResolvedValueOnce(reply);
    expect(await publishToAgent(request)).toEqual(reply);
  });
  it.each([
    null,
    [],
    {},
    { enabled: null },
    { enabled: 1 },
    { profileEnabled: true },
    { distortion: 101 },
    { distortionAmount: 201 },
    { purpleHue: 179 },
    { greenRange: 9 },
    { profile: {} },
    { exposure: 1 },
  ])("rejects invalid optics responses: %j", async (changes) => {
    const request = await prepareAgentRequest(draft());
    vi.mocked(invoke).mockResolvedValueOnce({ ...completed(request), opticsChanges: changes });
    await expect(publishToAgent(request)).rejects.toThrow("无效的光学参数");
  });
  it("returns validated details changes", async () => {
    const request = await prepareAgentRequest(draft());
    const reply = {
      ...completed(request),
      detailChanges: { sharpening: 35, radius: 1.5, noiseEnabled: false, masking: 0 },
    };
    vi.mocked(invoke).mockResolvedValueOnce(reply);
    expect(await publishToAgent(request)).toEqual(reply);
  });
  it.each([
    null,
    [],
    {},
    { enabled: null },
    { noiseEnabled: 1 },
    { sharpening: 151 },
    { radius: 0.49 },
    { radius: 3.01 },
    { detail: 101 },
    { luminanceNoise: -1 },
    { colorNoise: "20" },
    { exposure: 1 },
  ])("rejects invalid details responses: %j", async (changes) => {
    const request = await prepareAgentRequest(draft());
    vi.mocked(invoke).mockResolvedValueOnce({ ...completed(request), detailChanges: changes });
    await expect(publishToAgent(request)).rejects.toThrow("无效的细节参数");
  });
  it("returns validated grading changes", async () => {
    const request = await prepareAgentRequest(draft());
    const reply = {
      ...completed(request),
      gradingChanges: { enabled: false, shadows: { saturation: 0 }, balance: -20 },
    };
    vi.mocked(invoke).mockResolvedValueOnce(reply);
    expect(await publishToAgent(request)).toEqual(reply);
  });
  it.each([
    null,
    [],
    {},
    { enabled: null },
    { enabled: 1 },
    { shadows: {} },
    { shadows: { hue: 360 } },
    { shadows: { saturation: -1 } },
    { global: { luminance: 101 } },
    { amount: 101 },
    { blending: -1 },
    { balance: -101 },
    { exposure: 1 },
    { midtones: { extra: 1 } },
  ])("rejects invalid grading responses: %j", async (changes) => {
    const request = await prepareAgentRequest(draft());
    vi.mocked(invoke).mockResolvedValueOnce({ ...completed(request), gradingChanges: changes });
    await expect(publishToAgent(request)).rejects.toThrow("无效的颜色分级参数");
  });
  it("returns validated mixer changes including a disabled state and zero values", async () => {
    const request = await prepareAgentRequest(draft());
    const reply = {
      ...completed(request),
      mixerChanges: { enabled: false, red: { hue: 0, saturation: -100 }, aqua: { luminance: 100 } },
    };
    vi.mocked(invoke).mockResolvedValueOnce(reply);
    expect(await publishToAgent(request)).toEqual(reply);
  });

  it.each([
    null,
    [],
    {},
    { enabled: undefined },
    { enabled: "false" },
    { red: {} },
    { red: null },
    { red: [] },
    { red: { hue: null } },
    { blue: { saturation: NaN } },
    { green: { luminance: Infinity } },
    { red: { hue: undefined } },
    { aqua: { hue: 101 } },
    { purple: { luminance: -101 } },
    { yellow: { saturation: "20" } },
    { cyan: { hue: 10 } },
    { magenta: { extra: 1 } },
  ])("rejects malformed mixer changes from native IPC: %j", async (mixerChanges) => {
    const request = await prepareAgentRequest(draft());
    vi.mocked(invoke).mockResolvedValueOnce({ ...completed(request), mixerChanges });
    await expect(publishToAgent(request)).rejects.toThrow("无效的混色器参数");
  });

  it("returns validated curve channels and partial parametric changes", async () => {
    const request = await prepareAgentRequest(draft());
    const reply = {
      ...completed(request),
      curveChanges: {
        red: [
          { x: 0, y: 10 },
          { x: 255, y: 245 },
        ],
        parametric: { shadows: -20, splits: [32, 128, 224] as [number, number, number] },
        refineSaturation: 0,
      },
    };
    vi.mocked(invoke).mockResolvedValueOnce(reply);
    expect(await publishToAgent(request)).toEqual(reply);
  });

  it.each([
    null,
    [],
    {},
    { parametric: {} },
    { parametric: null },
    { rgb: null },
    { rgb: [] },
    {
      red: [
        { x: 0, y: 0 },
        { x: 0, y: 255 },
      ],
    },
    {
      blue: [
        { x: 0, y: 0 },
        { x: 255, y: Infinity },
      ],
    },
    {
      green: [
        { x: 0, y: NaN },
        { x: 255, y: 255 },
      ],
    },
    {
      rgb: [
        { x: 0, y: 0 },
        { x: 255.5, y: 255 },
      ],
    },
    { parametric: { splits: [32, 32, 224] } },
    { parametric: { shadows: -101 } },
    { parametric: { lights: undefined } },
    { parametric: { exposure: 1 } },
    { refineSaturation: 101 },
    { refineSaturation: undefined },
    { exposure: 1 },
  ])("rejects malformed curve changes from native IPC: %j", async (curveChanges) => {
    const request = await prepareAgentRequest(draft());
    vi.mocked(invoke).mockResolvedValueOnce({ ...completed(request), curveChanges });
    await expect(publishToAgent(request)).rejects.toThrow("无效的曲线参数");
  });

  it("returns validated effects changes alongside light and color changes", async () => {
    const request = await prepareAgentRequest(draft());
    const reply = {
      ...completed(request),
      lightChanges: { exposure: 0.3 },
      colorChanges: { saturation: -10 },
      effectsChanges: {
        texture: -100,
        clarity: 100,
        dehaze: 15,
        vignette: -20,
        grain: 0,
        grainSize: 100,
        grainRoughness: 0,
      },
    };
    vi.mocked(invoke).mockResolvedValueOnce(reply);
    expect(await publishToAgent(request)).toEqual(reply);
  });

  it.each([
    null,
    [],
    {},
    { texture: null },
    { grain: "20" },
    { clarity: NaN },
    { dehaze: Infinity },
    { texture: -101 },
    { clarity: 101 },
    { dehaze: -101 },
    { vignette: 101 },
    { grain: -1 },
    { grainSize: -1 },
    { grainRoughness: 101 },
    { exposure: 1 },
  ])("rejects malformed effects changes from native IPC: %j", async (effectsChanges) => {
    const request = await prepareAgentRequest(draft());
    vi.mocked(invoke).mockResolvedValueOnce({ ...completed(request), effectsChanges });
    await expect(publishToAgent(request)).rejects.toThrow("无效的效果参数");
  });

  it("returns validated color changes alongside light changes", async () => {
    const request = await prepareAgentRequest(draft());
    const reply = {
      ...completed(request),
      lightChanges: { exposure: 0.3 },
      colorChanges: { temperatureKelvin: 5300, tintAbsolute: -10, saturation: 0 },
    };
    vi.mocked(invoke).mockResolvedValueOnce(reply);
    expect(await publishToAgent(request)).toEqual(reply);
  });

  it.each([
    null,
    [],
    {},
    { saturation: null },
    { saturation: "20" },
    { saturation: NaN },
    { vibrance: Infinity },
    { temperatureKelvin: 50001 },
    { temperature: -101 },
    { tintAbsolute: 101 },
    { exposure: 1 },
    { resetWhiteBalance: false },
    { temperature: 20, tintAbsolute: 5 },
  ])("rejects malformed color changes from native IPC: %j", async (colorChanges) => {
    const request = await prepareAgentRequest(draft());
    vi.mocked(invoke).mockResolvedValueOnce({ ...completed(request), colorChanges });
    await expect(publishToAgent(request)).rejects.toThrow("无效的颜色参数");
  });

  it("captures language, model, prompt, teaching mode, and files before asynchronous attachment reading", async () => {
    const input = draft();
    let release!: (buffer: ArrayBuffer) => void;
    const file = {
      name: "reference.txt",
      type: "text/plain",
      size: 5,
      arrayBuffer: () =>
        new Promise<ArrayBuffer>((resolve) => {
          release = resolve;
        }),
    } as File;
    input.attachments.push({ id: "file-1", file });
    await i18n.changeLanguage("en");
    const pending = prepareAgentRequest(input);
    await i18n.changeLanguage("ja");
    input.prompt = "下一次输入";
    input.model.modelId = "model-b";
    input.teachingMode = false;
    input.attachments.length = 0;
    release(new TextEncoder().encode("hello").buffer);
    const snapshot = await pending;
    await i18n.changeLanguage(defaultLocale);
    expect(snapshot).toMatchObject({
      locale: "en",
      prompt: "原始 prompt",
      model: { modelId: "model-a" },
      teachingMode: true,
    });
    expect(snapshot.attachments).toEqual([
      {
        id: "file-1",
        name: "reference.txt",
        mimeType: "text/plain",
        byteLength: 5,
        dataBase64: "aGVsbG8=",
      },
    ]);
  });

  it("waits for generation and returns the full correlated reply and actual automatic model", async () => {
    const request = await prepareAgentRequest({ ...draft(), model: null });
    const generation = deferred<AgentReply>();
    vi.mocked(invoke).mockReturnValueOnce(generation.promise);
    const settled = vi.fn();
    const pending = publishToAgent(request).then((reply) => {
      settled();
      return reply;
    });
    await Promise.resolve();
    expect(settled).not.toHaveBeenCalled();
    expect(invoke).toHaveBeenCalledWith("send_to_agent", { request, onEvent: expect.anything() });
    generation.resolve(completed(request));
    expect(await pending).toEqual(completed(request));
    expect(settled).toHaveBeenCalledOnce();
  });

  it("forwards only chunks belonging to the request", async () => {
    const request = await prepareAgentRequest(draft());
    const chunks: string[] = [];
    vi.mocked(invoke).mockImplementationOnce(async (_command, args) => {
      const { onEvent } = args as { onEvent: { onmessage: (value: unknown) => void } };
      onEvent.onmessage({
        type: "delta",
        requestId: request.requestId,
        conversationId: request.conversationId,
        text: "a",
      });
      onEvent.onmessage({
        type: "delta",
        requestId: "other",
        conversationId: request.conversationId,
        text: "wrong",
      });
      onEvent.onmessage({
        type: "delta",
        requestId: request.requestId,
        conversationId: request.conversationId,
        text: "b",
      });
      return completed(request);
    });
    await publishToAgent(request, (text) => chunks.push(text));
    expect(chunks).toEqual(["a", "b"]);
  });

  it.each<[string, unknown]>([
    ["null", null],
    ["missing reply", undefined],
    ["unknown response type", { type: "unknown" }],
    ["different request", { requestId: "another-message" }],
    ["different conversation", { conversationId: "another-conversation" }],
    ["missing text", { text: undefined }],
    ["non-string text", { text: 42 }],
    ["empty text", { text: "" }],
    ["blank text", { text: " \n\t" }],
    ["missing message count", { messageCount: undefined }],
    ["zero message count", { messageCount: 0 }],
    ["negative message count", { messageCount: -1 }],
    ["fractional message count", { messageCount: 1.5 }],
    ["non-numeric message count", { messageCount: "1" }],
    ["missing model", { model: null }],
    ["incomplete model", { model: { modelId: "actual-model" } }],
    ["empty provider", { model: { providerId: " ", accountId: "a", modelId: "m" } }],
    ["invalid account", { model: { providerId: "p", accountId: 42, modelId: "m" } }],
    ["empty model", { model: { providerId: "p", accountId: "a", modelId: "" } }],
    ["invalid removal command", { removalChanges: { marked: true, points: [] } }],
  ])("rejects an invalid completed response: %s", async (_label, override) => {
    const request = await prepareAgentRequest(draft());
    vi.mocked(invoke).mockResolvedValueOnce(
      override && typeof override === "object" ? { ...completed(request), ...override } : override,
    );
    await expect(publishToAgent(request)).rejects.toThrow("无效");
  });

  it("surfaces generation/transport failures and rejects browser-only sends", async () => {
    const request = await prepareAgentRequest(draft());
    vi.mocked(invoke).mockRejectedValueOnce("Agent 进程已退出");
    await expect(publishToAgent(request)).rejects.toBe("Agent 进程已退出");
    vi.mocked(isTauri).mockReturnValue(false);
    await expect(publishToAgent(request)).rejects.toThrow("桌面端");
  });

  it("delivers subsequent sends in order even if the first attachment is still being read", async () => {
    const first = draft();
    let release!: (buffer: ArrayBuffer) => void;
    first.attachments = [
      {
        id: "empty-file",
        file: {
          name: "empty",
          type: "",
          size: 0,
          arrayBuffer: () =>
            new Promise<ArrayBuffer>((resolve) => {
              release = resolve;
            }),
        } as File,
      },
    ];
    const one = sendAgentMessage(first);
    const second = draft();
    const two = sendAgentMessage(second);
    await Promise.resolve();
    expect(invoke).not.toHaveBeenCalled();
    release(new ArrayBuffer(0));
    expect(await Promise.all([one, two])).toMatchObject([
      { type: "completed", requestId: first.requestId },
      { type: "completed", requestId: second.requestId },
    ]);
    const ids = vi
      .mocked(invoke)
      .mock.calls.map(([, args]) => (args as { request: { requestId: string } }).request.requestId);
    expect(ids).toEqual([first.requestId, second.requestId]);
  });

  it("waits for the previous reply while capturing new settings at each Send", async () => {
    const generation = deferred<AgentReply>();
    vi.mocked(invoke).mockReturnValueOnce(generation.promise);
    const first = draft();
    const one = sendAgentMessage(first);
    await vi.waitFor(() => expect(invoke).toHaveBeenCalledOnce());
    const firstRequest = vi.mocked(invoke).mock.calls[0][1] as { request: AgentSendRequest };

    const second = draft();
    second.prompt = "使用新的设置";
    second.model.modelId = "model-b";
    second.teachingMode = false;
    const two = sendAgentMessage(second);
    second.prompt = "未发送的草稿";
    second.model.modelId = "model-c";
    second.teachingMode = true;
    await Promise.resolve();
    expect(invoke).toHaveBeenCalledOnce();

    generation.resolve(completed(firstRequest.request));
    expect(await one).toEqual(completed(firstRequest.request));
    expect(await two).toMatchObject({ type: "completed", requestId: second.requestId });
    expect(invoke).toHaveBeenNthCalledWith(2, "send_to_agent", {
      onEvent: expect.anything(),
      request: expect.objectContaining({
        prompt: "使用新的设置",
        model: { ...second.model, modelId: "model-b" },
        teachingMode: false,
      }),
    });
  });

  it("lets other conversations complete while one conversation is generating", async () => {
    const generation = deferred<AgentReply>();
    vi.mocked(invoke).mockReturnValueOnce(generation.promise);
    const one = sendAgentMessage(draft());
    await vi.waitFor(() => expect(invoke).toHaveBeenCalledOnce());
    const { request } = vi.mocked(invoke).mock.calls[0][1] as { request: AgentSendRequest };
    const other = { ...draft(), conversationId: "conversation-2" };
    const two = sendAgentMessage(other);
    expect(await two).toMatchObject({ type: "completed", conversationId: "conversation-2" });
    generation.resolve(completed(request));
    await one;
  });

  it("continues delivering already queued messages after a failed generation", async () => {
    vi.mocked(invoke).mockRejectedValueOnce("连接失败");
    const one = sendAgentMessage(draft());
    const two = sendAgentMessage(draft());
    await Promise.all([
      expect(one).rejects.toBe("连接失败"),
      expect(two).resolves.toMatchObject({ type: "completed" }),
    ]);
  });

  it("continues delivering queued messages after attachment preparation fails", async () => {
    const first = draft();
    first.attachments = [
      {
        id: "unreadable-file",
        file: {
          name: "reference.txt",
          type: "text/plain",
          size: 1,
          arrayBuffer: async (): Promise<ArrayBuffer> => {
            throw new Error("无法读取附件");
          },
        } as File,
      },
    ];
    const one = sendAgentMessage(first);
    const second = draft();
    const two = sendAgentMessage(second);
    await Promise.all([
      expect(one).rejects.toThrow("无法读取附件"),
      expect(two).resolves.toMatchObject({ type: "completed", requestId: second.requestId }),
    ]);
    expect(invoke).toHaveBeenCalledOnce();
  });
});
