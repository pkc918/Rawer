import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUp,
  File,
  GraduationCap,
  Image,
  LoaderCircle,
  Paperclip,
  Sparkles,
  SquarePen,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AiModelSelect, automaticModel } from "@/components/editor/AiModelSelect";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ProjectPhoto } from "@/features/projects/types";
import { sendAgentMessage } from "@/features/agent/send";
import { cn } from "@/lib/utils";
import type { AgentReply } from "../../../shared/agent-protocol";

type MessageResponse =
  | { status: "generating" }
  | { status: "completed"; reply: AgentReply }
  | { status: "failed"; error: string };

type Conversation = {
  id: string;
  photoId: string;
  title: string;
  messages: {
    id: string;
    text: string;
    attachments: Attachment[];
    modelLabel: string;
    teaching: boolean;
    response: MessageResponse;
  }[];
};

type Attachment = { id: string; file: File };
type ChatDraft = { text: string; attachments: Attachment[] };
const emptyDraft: ChatDraft = { text: "", attachments: [] };
const suggestions = ["温暖的胶片感", "清透自然", "电影感冷色调"];

function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

export function AiColorWorkspace({
  id,
  open,
  sidebarOpen,
  filmstripOpen,
  photo,
}: {
  id: string;
  open: boolean;
  sidebarOpen: boolean;
  filmstripOpen: boolean;
  photo: ProjectPhoto;
}) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, string | undefined>>({});
  const [drafts, setDrafts] = useState<Record<string, ChatDraft>>({});
  const [model, setModel] = useState(automaticModel);
  const [teaching, setTeaching] = useState(false);
  const [placement, setPlacement] = useState({
    open,
    sidebarOpen,
    filmstripOpen,
    animate: false,
  });
  // Keep the exit anchored in place; only animate layout changes within AI mode.
  if (placement.open !== open) {
    setPlacement({
      open,
      sidebarOpen: open ? sidebarOpen : placement.sidebarOpen,
      filmstripOpen: open ? filmstripOpen : placement.filmstripOpen,
      animate: false,
    });
  } else if (
    open &&
    (placement.sidebarOpen !== sidebarOpen || placement.filmstripOpen !== filmstripOpen)
  ) {
    setPlacement({ open, sidebarOpen, filmstripOpen, animate: true });
  }
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const messagesViewport = useRef<HTMLDivElement>(null);
  const conversation = conversations.find((item) => item.id === selectedIds[photo.id]);
  const draftKey = conversation?.id ?? `new:${photo.id}`;
  const draft = drafts[draftKey] ?? emptyDraft;
  const canSend = Boolean(draft.text.trim() || draft.attachments.length);

  useEffect(() => {
    if (!open) return;
    const viewport = messagesViewport.current;
    if (viewport) viewport.scrollTop = viewport.scrollHeight;
  }, [open, conversation?.id, conversation?.messages]);

  function updateDraft(update: Partial<ChatDraft>) {
    setDrafts((current) => ({
      ...current,
      [draftKey]: { ...(current[draftKey] ?? emptyDraft), ...update },
    }));
  }

  function newConversation() {
    setSelectedIds((current) => ({ ...current, [photo.id]: undefined }));
    setDrafts((current) => ({ ...current, [`new:${photo.id}`]: emptyDraft }));
    if (fileInput.current) fileInput.current.value = "";
    textarea.current?.focus();
  }

  function send(event?: FormEvent) {
    event?.preventDefault();
    const text = draft.text.trim();
    if (!canSend) return;
    const requestId = crypto.randomUUID();
    const conversationId = conversation?.id ?? crypto.randomUUID();
    const delivery = sendAgentMessage({
      requestId,
      conversationId,
      photoId: photo.id,
      prompt: text,
      model: model.model,
      teachingMode: teaching,
      attachments: draft.attachments,
    });
    const message: Conversation["messages"][number] = {
      id: requestId,
      text,
      attachments: draft.attachments,
      modelLabel: model.label,
      teaching,
      response: { status: "generating" },
    };
    setConversations((current) => {
      const existing = current.find((item) => item.id === conversationId);
      const next: Conversation = existing
        ? { ...existing, messages: [...existing.messages, message] }
        : {
            id: conversationId,
            photoId: photo.id,
            title: text || draft.attachments[0].file.name,
            messages: [message],
          };
      return [next, ...current.filter((item) => item.id !== conversationId)];
    });
    setSelectedIds((current) => ({ ...current, [photo.id]: conversationId }));
    setDrafts((current) => ({ ...current, [draftKey]: emptyDraft, [conversationId]: emptyDraft }));
    textarea.current?.focus();
    function updateResponse(response: MessageResponse) {
      setConversations((current) =>
        current.map((item) =>
          item.id === conversationId
            ? {
                ...item,
                messages: item.messages.map((message) =>
                  message.id === requestId ? { ...message, response } : message,
                ),
              }
            : item,
        ),
      );
    }
    void delivery.then(
      (reply) => updateResponse({ status: "completed", reply }),
      (error: unknown) =>
        updateResponse({
          status: "failed",
          error:
            typeof error === "string"
              ? error
              : error instanceof Error
                ? error.message
                : "未知错误，请重试",
        }),
    );
  }

  return (
    <>
      <section
        aria-label="AI 调色聊天区"
        aria-hidden={!open}
        inert={!open}
        className={cn(
          "pointer-events-none absolute left-4 z-20 flex min-h-0 justify-center motion-safe:duration-300 motion-safe:ease-in-out",
          placement.animate ? "motion-safe:transition-[bottom,right]" : "transition-none",
          placement.sidebarOpen ? "right-[calc(var(--editor-panel-size)+1rem)]" : "right-4",
          placement.filmstripOpen
            ? "bottom-[calc(var(--editor-filmstrip-size)+0.75rem)] max-h-[calc(100%-var(--editor-filmstrip-size)-1.5rem)]"
            : "bottom-17 max-h-[calc(100%-5rem)]",
        )}
      >
        <div
          className={cn(
            "island flex max-h-full w-full max-w-2xl min-w-0 origin-center flex-col rounded-3xl motion-safe:transition-[scale,opacity] motion-safe:duration-300 motion-safe:ease-in-out",
            open ? "pointer-events-auto scale-100 opacity-100" : "scale-95 opacity-0",
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3.5 pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Sparkles aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
              AI 调色
            </div>
            <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
              <Image aria-hidden="true" className="size-3 shrink-0" />
              <span className="max-w-36 truncate">{photo.name}</span>
            </div>
          </div>

          {conversation ? (
            <ScrollArea
              viewportRef={messagesViewport}
              className="min-h-0 max-h-52 flex-1 [&_[data-slot=scroll-area-viewport]]:max-h-52"
            >
              <div
                role="log"
                aria-label="当前对话消息"
                aria-live="polite"
                className="space-y-3 px-4 pb-4"
              >
                {conversation.messages.map((message) => (
                  <div key={message.id} className="space-y-3">
                    <div className="flex justify-end">
                      <div className="max-w-[90%] space-y-2 rounded-2xl rounded-br-md bg-foreground/[0.07] px-3.5 py-2.5 text-xs leading-relaxed wrap-anywhere">
                        <span className="sr-only">你：</span>
                        {message.text && <p className="whitespace-pre-wrap">{message.text}</p>}
                        {message.attachments.map((attachment) => (
                          <div
                            key={attachment.id}
                            className="flex min-w-0 items-center gap-2 rounded-lg bg-background/35 px-2.5 py-2"
                          >
                            <File
                              aria-hidden="true"
                              className="size-3.5 shrink-0 text-muted-foreground"
                            />
                            <span className="min-w-0 flex-1 truncate">{attachment.file.name}</span>
                            <span className="shrink-0 text-[10px] text-muted-foreground">
                              {fileSize(attachment.file.size)}
                            </span>
                          </div>
                        ))}
                        <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                          {message.modelLabel}
                          {message.teaching && (
                            <span className="flex items-center gap-1">
                              <GraduationCap aria-hidden="true" className="size-3" />
                              教学模式
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-start gap-2 text-xs leading-relaxed wrap-anywhere">
                      <Sparkles
                        aria-hidden="true"
                        className="mt-2.5 size-3.5 shrink-0 text-muted-foreground"
                      />
                      <div className="min-w-0 max-w-[90%] space-y-2 rounded-2xl rounded-bl-md bg-background/35 px-3.5 py-2.5">
                        <span className="sr-only">AI：</span>
                        {message.response.status === "completed" ? (
                          <>
                            <p className="whitespace-pre-wrap">{message.response.reply.text}</p>
                            <p aria-label="回答模型" className="text-[10px] text-muted-foreground">
                              {message.response.reply.model.providerId} ·{" "}
                              {message.response.reply.model.modelId}
                            </p>
                          </>
                        ) : message.response.status === "failed" ? (
                          <p role="alert" className="text-destructive">
                            回答失败：{message.response.error}
                          </p>
                        ) : (
                          <p
                            role="status"
                            className="flex items-center gap-2 text-muted-foreground"
                          >
                            <LoaderCircle
                              aria-hidden="true"
                              className="size-3 animate-spin motion-reduce:animate-none"
                            />
                            正在生成回答…
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          ) : (
            <div className="min-h-0 overflow-y-auto px-4 pb-3.5">
              <p className="text-sm font-medium tracking-tight">你想让这张照片，呈现什么感觉？</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                从光线、色彩或氛围开始，聊聊你的想法。
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {suggestions.map((suggestion) => (
                  <Button
                    key={suggestion}
                    type="button"
                    variant="outline"
                    size="xs"
                    className="h-7 rounded-full border-foreground/10 bg-transparent px-2.5 text-[11px] font-normal shadow-none"
                    onClick={() => {
                      updateDraft({ text: suggestion });
                      textarea.current?.focus();
                    }}
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <form onSubmit={send} className="shrink-0 border-t border-foreground/[0.07] p-3">
            <InputGroup className="rounded-2xl border-foreground/10 bg-background/25 shadow-none dark:bg-background/10">
              {draft.attachments.length > 0 && (
                <InputGroupAddon
                  align="block-start"
                  aria-label="待发送附件"
                  className="max-h-24 flex-wrap overflow-y-auto px-3 pt-3"
                >
                  {draft.attachments.map((attachment) => (
                    <div
                      key={attachment.id}
                      className="flex max-w-full items-center gap-2 rounded-xl border border-foreground/10 bg-background/40 py-1 pr-1 pl-2.5"
                    >
                      <File aria-hidden="true" className="size-3.5 shrink-0" />
                      <span
                        className="max-w-36 truncate text-[11px] font-normal"
                        title={attachment.file.name}
                      >
                        {attachment.file.name}
                      </span>
                      <span className="shrink-0 text-[10px] font-normal text-muted-foreground/70">
                        {fileSize(attachment.file.size)}
                      </span>
                      <InputGroupButton
                        size="icon-xs"
                        aria-label={`移除附件：${attachment.file.name}`}
                        onClick={() =>
                          updateDraft({
                            attachments: draft.attachments.filter(
                              (item) => item.id !== attachment.id,
                            ),
                          })
                        }
                        className="rounded-full"
                      >
                        <X aria-hidden="true" className="size-3" />
                      </InputGroupButton>
                    </div>
                  ))}
                </InputGroupAddon>
              )}
              <InputGroupTextarea
                ref={textarea}
                aria-label="调色想法"
                placeholder="描述你想要的调色效果…"
                value={draft.text}
                onChange={(event) => updateDraft({ text: event.target.value })}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing &&
                    event.keyCode !== 229
                  ) {
                    event.preventDefault();
                    send();
                  }
                }}
                rows={2}
                className="max-h-28 min-h-20 px-3.5 py-3 text-xs md:text-xs"
              />
              <InputGroupAddon align="block-end" className="flex-wrap gap-1.5 px-2 pb-2">
                <IconTooltip label="上传文件" side="top">
                  <InputGroupButton
                    size="icon-sm"
                    aria-label="上传文件"
                    onClick={() => fileInput.current?.click()}
                    className="rounded-full"
                  >
                    <Paperclip aria-hidden="true" className="size-4" strokeWidth={1.8} />
                  </InputGroupButton>
                </IconTooltip>
                <IconTooltip label="新建对话" side="top">
                  <InputGroupButton
                    size="icon-sm"
                    aria-label="新建对话"
                    onClick={newConversation}
                    className="rounded-full"
                  >
                    <SquarePen aria-hidden="true" className="size-4" strokeWidth={1.8} />
                  </InputGroupButton>
                </IconTooltip>
                <span aria-hidden="true" className="mx-0.5 h-3 w-px bg-foreground/10" />
                <AiModelSelect active={open} value={model} onValueChange={setModel} />
                <div
                  role="group"
                  aria-label="教学模式"
                  className="flex h-8 items-center gap-1 px-1"
                >
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <InputGroupButton
                        size="icon-xs"
                        aria-label="教学模式说明"
                        className="rounded-full"
                      >
                        <GraduationCap aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
                      </InputGroupButton>
                    </TooltipTrigger>
                    <TooltipContent
                      side="top"
                      sideOffset={8}
                      className="max-w-64 rounded-xl p-3 text-left leading-relaxed"
                    >
                      <p className="mb-1 font-medium">教学模式</p>
                      <p className="text-background/80">
                        开启后，AI
                        会解释每一步为什么这样调、如何影响画面，以及能带来哪些改善，帮你理解并掌握调色思路。
                      </p>
                    </TooltipContent>
                  </Tooltip>
                  <Switch
                    aria-label="教学模式"
                    checked={teaching}
                    onCheckedChange={setTeaching}
                    size="sm"
                  />
                </div>
                <div className="ml-auto flex items-center">
                  <IconTooltip label="发送消息" side="top">
                    <InputGroupButton
                      type="submit"
                      variant="default"
                      size="icon-sm"
                      aria-label="发送消息"
                      disabled={!canSend}
                      className="rounded-full"
                    >
                      <ArrowUp aria-hidden="true" className="size-4" strokeWidth={2} />
                    </InputGroupButton>
                  </IconTooltip>
                </div>
              </InputGroupAddon>
            </InputGroup>
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              aria-label="选择附件"
              onChange={(event) => {
                const attachments = Array.from(event.target.files ?? [], (file) => ({
                  id: crypto.randomUUID(),
                  file,
                }));
                if (attachments.length)
                  updateDraft({ attachments: [...draft.attachments, ...attachments] });
                event.target.value = "";
              }}
            />
          </form>
        </div>
      </section>

      <aside
        id={id}
        aria-label="AI 侧栏"
        aria-hidden={!sidebarOpen}
        inert={!sidebarOpen}
        className={cn(
          "island absolute inset-y-1 right-1 z-20 flex w-(--editor-panel-size) min-w-0 flex-col overflow-hidden motion-safe:transition-[translate,opacity] motion-safe:duration-300 motion-safe:ease-in-out",
          sidebarOpen
            ? "translate-x-0 opacity-100"
            : "pointer-events-none translate-x-[calc(100%+0.5rem)] opacity-0",
        )}
      />
    </>
  );
}
