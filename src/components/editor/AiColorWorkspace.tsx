import { uiMessage, useUiText } from "@/i18n/uiText";
import { i18n } from "@/i18n";
import type { AgentEditorChanges, PhotoEditSnapshot } from "@/features/editor/editor-parameters";
import type { AgentRemovalMarkControls } from "@/features/editor/use-agent-removal-marks";
import { createId } from "@/lib/id";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUp,
  Copy,
  Eraser,
  File,
  GraduationCap,
  Image,
  LoaderCircle,
  Paperclip,
  Pencil,
  Sparkles,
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
import { Switch } from "@/components/ui/switch";
import { AiModelSelect, automaticModel } from "@/components/editor/AiModelSelect";
import { AnswerMarkdown } from "@/components/editor/AnswerMarkdown";
import { EditorSidebar } from "@/components/editor/EditorSidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ProjectPhoto } from "@/features/projects/types";
import { sendAgentMessage } from "@/features/agent/send";
import type { AgentPhotoPreview } from "@/features/agent/photoSession";
import { cn } from "@/lib/utils";
import type { AgentReply } from "@rawer/shared";
import { AdjustmentSlider } from "./AdjustmentSlider";

type MessageResponse =
  | { status: "sending" }
  | { status: "streaming"; text: string }
  | { status: "completed"; reply: AgentReply }
  | { status: "failed"; error: string };

type Conversation = {
  id: string;
  photoId: string;
  title: string;
  messages: {
    id: string;
    text: string;
    createdAt: number;
    attachments: Attachment[];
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
  photo,
  onAgentChanges,
  getPhoto,
  onPhotoPreview,
  removalMarks,
  disabled = false,
}: {
  id: string;
  open: boolean;
  photo: ProjectPhoto;
  onAgentChanges: (
    photoId: string,
    changes: AgentEditorChanges,
    baseValues?: PhotoEditSnapshot,
  ) => void;
  getPhoto: (photoId: string) => ProjectPhoto | undefined;
  onPhotoPreview: (event: AgentPhotoPreview) => void;
  removalMarks: AgentRemovalMarkControls;
  disabled?: boolean;
}) {
  const translateUi = useUiText();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, string | undefined>>({});
  const [drafts, setDrafts] = useState<Record<string, ChatDraft>>({});
  const [model, setModel] = useState(automaticModel);
  const [teaching, setTeaching] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimer = useRef<number | undefined>(undefined);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const messagesViewport = useRef<HTMLDivElement>(null);
  const conversation = conversations.find((item) => item.id === selectedIds[photo.id]);
  const draftKey = conversation?.id ?? `new:${photo.id}`;
  const draft = drafts[draftKey] ?? emptyDraft;
  const markCount = removalMarks.strokes.length;
  const canSend = !disabled && Boolean(draft.text.trim() || draft.attachments.length || markCount);

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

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

  function send(event?: FormEvent) {
    event?.preventDefault();
    const text =
      draft.text.trim() ||
      (markCount && !draft.attachments.length ? translateUi("移去标记区域") : "");
    if (!canSend) return;
    const requestId = createId();
    const conversationId = conversation?.id ?? createId();
    const message: Conversation["messages"][number] = {
      id: requestId,
      text,
      createdAt: Date.now(),
      attachments: draft.attachments,
      response: { status: "sending" },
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
    let textSoFar = "";
    const delivery = sendAgentMessage(
      {
        requestId,
        conversationId,
        photoId: photo.id,
        prompt: text,
        model: model.model,
        teachingMode: teaching,
        attachments: draft.attachments,
      },
      (chunk) => {
        textSoFar += chunk;
        updateResponse({ status: "streaming", text: textSoFar });
      },
      {
        photo,
        getPhoto,
        removalMarks: removalMarks.strokes,
        onRemovalApplied: removalMarks.onApplied,
        onPreview: onPhotoPreview,
        onCommit: (changes, baseValues) => onAgentChanges(photo.id, changes, baseValues),
      },
    );
    void delivery
      .then((reply) => {
        updateResponse({ status: "completed", reply });
      })
      .catch((error: unknown) =>
        updateResponse({
          status: "failed",
          error:
            typeof error === "string"
              ? error
              : error instanceof Error
                ? error.message
                : translateUi("未知错误，请重试"),
        }),
      );
  }

  return (
    <EditorSidebar id={id} label={translateUi("AI 侧栏")} open={open}>
      <div className="shrink-0 border-b border-foreground/[0.07] px-4 pt-3 pb-3">
        <div className="flex h-9 items-center gap-2 pr-12">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <Sparkles aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
            {translateUi("AI 调色")}
          </div>
        </div>
        <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
          <Image aria-hidden="true" className="size-3 shrink-0" />
          <span className="truncate" title={photo.name}>
            {photo.name}
          </span>
        </div>
      </div>

      {conversation ? (
        <ScrollArea viewportRef={messagesViewport} className="min-h-0 flex-1">
          <div
            role="log"
            aria-label={translateUi("当前对话消息")}
            aria-live="polite"
            className="space-y-8 px-4 pt-4 pb-5"
          >
            {conversation.messages.map((message) => (
              <div key={message.id} className="space-y-2">
                <div className="group/user flex flex-col items-end gap-1">
                  <div className="max-w-[92%] space-y-2 rounded-3xl bg-blue-100/60 px-4 py-2.5 text-[13px] leading-6 text-blue-950 wrap-anywhere dark:bg-blue-400/10 dark:text-blue-100">
                    <span className="sr-only">{translateUi("你：")}</span>
                    {message.text && <p className="whitespace-pre-wrap">{message.text}</p>}
                    {message.attachments.map((attachment) => (
                      <div
                        key={attachment.id}
                        className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground"
                      >
                        <File aria-hidden="true" className="size-3.5 shrink-0" />
                        <span className="min-w-0 truncate">{attachment.file.name}</span>
                        <span className="shrink-0 text-[10px]">
                          {fileSize(attachment.file.size)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="flex h-6 items-center gap-0.5 pr-1 text-muted-foreground/60 opacity-0 transition-opacity duration-150 group-focus-within/user:opacity-100 group-hover/user:opacity-100 [@media(hover:none)]:opacity-100">
                    <time
                      dateTime={new Date(message.createdAt).toISOString()}
                      className="mr-1.5 text-[10px] leading-none tabular-nums"
                    >
                      {new Date(message.createdAt).toLocaleTimeString(i18n.resolvedLanguage, {
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      })}
                    </time>
                    <IconTooltip
                      label={copiedId === message.id ? translateUi("已复制") : translateUi("复制")}
                    >
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        className="rounded-full text-muted-foreground/75 transition-colors duration-150 hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/15 dark:hover:bg-foreground/8"
                        aria-label={translateUi("复制消息")}
                        disabled={!message.text}
                        onClick={() => {
                          void navigator.clipboard.writeText(message.text).then(() => {
                            window.clearTimeout(copyTimer.current);
                            setCopiedId(message.id);
                            copyTimer.current = window.setTimeout(() => setCopiedId(null), 1500);
                          });
                        }}
                      >
                        <Copy aria-hidden="true" className="size-3" strokeWidth={1.75} />
                      </Button>
                    </IconTooltip>
                    <IconTooltip label={translateUi("编辑")}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        className="rounded-full text-muted-foreground/75 transition-colors duration-150 hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-foreground/15 dark:hover:bg-foreground/8"
                        aria-label={translateUi("编辑消息")}
                        onClick={() => {
                          updateDraft({
                            text: message.text,
                            attachments: [...message.attachments],
                          });
                          textarea.current?.focus();
                        }}
                      >
                        <Pencil aria-hidden="true" className="size-3" strokeWidth={1.75} />
                      </Button>
                    </IconTooltip>
                  </div>
                </div>
                <div className="min-w-0 space-y-3 text-[13px] leading-7 wrap-anywhere">
                  <span className="sr-only">{translateUi("AI：")}</span>
                  {message.response.status === "streaming" ? (
                    <AnswerMarkdown content={message.response.text} final={false} />
                  ) : message.response.status === "completed" ? (
                    <AnswerMarkdown content={message.response.reply.text} />
                  ) : message.response.status === "failed" ? (
                    <p role="alert" className="text-destructive">
                      {translateUi("发送失败：{{v1}}", [uiMessage(message.response.error)])}
                    </p>
                  ) : (
                    <p
                      role="status"
                      className="flex items-center gap-2 text-xs text-muted-foreground"
                    >
                      <LoaderCircle
                        aria-hidden="true"
                        className="size-3 animate-spin motion-reduce:animate-none"
                      />
                      {translateUi("正在发送…")}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6">
          <p className="text-sm font-medium tracking-tight">
            {translateUi("你想让这张照片，呈现什么感觉？")}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {translateUi("从光线、色彩或氛围开始，聊聊你的想法。")}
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
                  updateDraft({ text: translateUi(suggestion) });
                  textarea.current?.focus();
                }}
              >
                {translateUi(suggestion)}
              </Button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={send} className="shrink-0 border-t border-foreground/[0.07] p-3">
        <div className="mb-2 flex items-center gap-1">
          <Button
            type="button"
            variant={removalMarks.active ? "secondary" : "ghost"}
            size="xs"
            disabled={!removalMarks.available}
            aria-pressed={removalMarks.active}
            onClick={removalMarks.onToggle}
          >
            <Eraser aria-hidden="true" />
            {translateUi("标记移去区域")}
          </Button>
          {markCount > 0 && (
            <>
              <span className="text-xs text-muted-foreground">
                {translateUi("{{v1}} 笔", [markCount])}
              </span>
              <Button type="button" variant="ghost" size="xs" onClick={removalMarks.onClear}>
                {translateUi("清除标记")}
              </Button>
            </>
          )}
        </div>
        {removalMarks.active && (
          <div className="mb-2 px-1 text-xs text-muted-foreground">
            <p>{translateUi("涂抹要移去的小区域，然后发送。")}</p>
            <AdjustmentSlider
              label={translateUi("笔刷大小")}
              min={1}
              value={removalMarks.size}
              onChange={removalMarks.onSizeChange}
            />
          </div>
        )}
        <InputGroup className="rounded-2xl border-foreground/10 bg-background/25 shadow-none dark:bg-background/10">
          {draft.attachments.length > 0 && (
            <InputGroupAddon
              align="block-start"
              aria-label={translateUi("待发送附件")}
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
                    aria-label={translateUi("移除附件：{{v1}}", [attachment.file.name])}
                    onClick={() =>
                      updateDraft({
                        attachments: draft.attachments.filter((item) => item.id !== attachment.id),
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
            aria-label={translateUi("调色想法")}
            placeholder={
              markCount ? translateUi("移去标记区域") : translateUi("描述你想调整的效果…")
            }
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
            className="max-h-36 min-h-16 px-3 py-3 text-xs leading-5 md:text-xs"
          />
          <InputGroupAddon align="block-end" className="flex-nowrap gap-1 px-2 pt-0 pb-2">
            <IconTooltip label={translateUi("上传文件")} side="top">
              <InputGroupButton
                size="icon-sm"
                aria-label={translateUi("上传文件")}
                onClick={() => fileInput.current?.click()}
                className="size-7 shrink-0 rounded-lg"
              >
                <Paperclip aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
              </InputGroupButton>
            </IconTooltip>
            <div className="min-w-0 flex-1">
              <AiModelSelect active={open} value={model} onValueChange={setModel} />
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <label className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 px-1 text-[11px] font-normal">
                  <span className={cn("flex items-center gap-1", teaching && "text-foreground")}>
                    <GraduationCap aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
                    {translateUi("教学")}
                  </span>
                  <Switch
                    size="sm"
                    aria-label={translateUi("教学模式")}
                    checked={teaching}
                    onCheckedChange={setTeaching}
                  />
                </label>
              </TooltipTrigger>
              <TooltipContent
                side="top"
                sideOffset={8}
                className="max-w-64 rounded-xl p-3 text-left leading-relaxed"
              >
                <p className="mb-1 font-medium">
                  {translateUi("教学模式")}
                  {teaching ? translateUi("已开启") : translateUi("已关闭")}
                </p>
                <p className="text-background/80">
                  {translateUi("开启后，AI 会解释每一步调色的原因和参数对画面的影响。")}
                </p>
              </TooltipContent>
            </Tooltip>
            <IconTooltip label={translateUi("发送消息")} side="top">
              <InputGroupButton
                type="submit"
                variant="default"
                size="icon-sm"
                aria-label={translateUi("发送消息")}
                disabled={!canSend}
                className="ml-1 shrink-0 rounded-full"
              >
                <ArrowUp aria-hidden="true" className="size-4" strokeWidth={2} />
              </InputGroupButton>
            </IconTooltip>
          </InputGroupAddon>
        </InputGroup>
        <p className="mt-2 px-1 text-[10px] leading-relaxed text-muted-foreground">
          {translateUi("自动发送当前效果预览，请选择支持图片和工具调用的模型。")}
        </p>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          aria-label={translateUi("选择附件")}
          onChange={(event) => {
            const attachments = Array.from(event.target.files ?? [], (file) => ({
              id: createId(),
              file,
            }));
            if (attachments.length)
              updateDraft({ attachments: [...draft.attachments, ...attachments] });
            event.target.value = "";
          }}
        />
      </form>
    </EditorSidebar>
  );
}
