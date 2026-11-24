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
  attachments: AgentAttachment[];
};

export type AgentReceipt = {
  type: "received";
  requestId: string;
  conversationId: string;
  messageCount: number;
  modelCalls: 0;
};

export type AgentReply = {
  type: "completed";
  requestId: string;
  conversationId: string;
  messageCount: number;
  text: string;
  model: AgentModelSelection;
};

/** Native-to-Node only. Never returned to the WebView or retained in conversation history. */
export type AgentConnection = {
  apiKey: string;
  baseURL: string;
};

/** Native-to-Node envelope. Connection details never enter the conversation request. */
export type AgentGenerateRequest = {
  type: "generate";
  request: AgentSendRequest;
  connection: AgentConnection;
};

export type AgentCommand = AgentSendRequest | AgentGenerateRequest;

export type AgentError = { type: "error"; requestId: string | null; message: string };
export type AgentDelivery = AgentReceipt | AgentReply;
export type AgentResponse = AgentDelivery | AgentError;
