import {
  MAX_AGENT_ATTACHMENT_BYTES,
  type AgentModelSelection,
  type AgentSendRequest,
} from "../../../shared/agent-protocol";

export type AgentDraftAttachment = { id: string; file: File };

export async function prepareAgentRequest(input: {
  requestId: string;
  conversationId: string;
  photoId: string;
  prompt: string;
  model: AgentModelSelection | null;
  teachingMode: boolean;
  attachments: AgentDraftAttachment[];
}): Promise<AgentSendRequest> {
  // Capture all controls and File references synchronously, before reading attachment bytes.
  const files = [...input.attachments];
  const snapshot = { ...input, model: input.model ? { ...input.model } : null };
  if (
    files.reduce((bytes, attachment) => bytes + attachment.file.size, 0) >
    MAX_AGENT_ATTACHMENT_BYTES
  ) {
    throw new Error("附件总大小不能超过 32 MB");
  }
  const attachments = await Promise.all(
    files.map(async ({ id, file }) => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 8192) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
      }
      return {
        id,
        name: file.name,
        mimeType: file.type,
        byteLength: file.size,
        dataBase64: btoa(binary),
      };
    }),
  );
  return { ...snapshot, type: "send", attachments };
}
