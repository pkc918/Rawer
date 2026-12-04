import { useUiText } from "@/i18n/uiText";
import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProviderIcon } from "@/components/settings/ProviderIcon";
import { availableModelGroups, loadProviderStatuses } from "@/features/settings/model-providers";
import type { AgentModelSelection } from "@rawer/shared";

export type ChatModelSelection = {
  value: string;
  label: string;
  model: AgentModelSelection | null;
};
export const automaticModel: ChatModelSelection = { value: "auto", label: "自动选择", model: null };

export function AiModelSelect({
  active,
  value,
  onValueChange,
}: {
  active: boolean;
  value: ChatModelSelection;
  onValueChange: (selection: ChatModelSelection) => void;
}) {
  const translateUi = useUiText();
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<ReturnType<typeof availableModelGroups>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!active || !open) return;
    let current = true;
    setLoading(true);
    setError(false);
    void loadProviderStatuses().then(
      (statuses) => {
        if (!current) return;
        setGroups(availableModelGroups(statuses));
        setLoading(false);
      },
      () => {
        if (!current) return;
        setError(true);
        setLoading(false);
      },
    );
    return () => {
      current = false;
    };
  }, [active, open]);

  useEffect(() => {
    if (loading || error || value.value === "auto") return;
    if (!groups.some((group) => group.models.some((model) => model.value === value.value))) {
      onValueChange(automaticModel);
    }
  }, [groups, loading, error, value, onValueChange]);

  return (
    <Select
      open={active && open}
      onOpenChange={setOpen}
      value={value.value}
      onValueChange={(selected) => {
        const group = groups.find((group) => group.models.some((item) => item.value === selected));
        const model = group?.models.find((item) => item.value === selected);
        onValueChange(
          model && group
            ? {
                value: model.value,
                label: model.name,
                model: {
                  providerId: group.provider.id,
                  accountId: model.accountId,
                  modelId: model.id,
                },
              }
            : automaticModel,
        );
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={translateUi("选择模型")}
        title={value.model ? value.label : translateUi(value.label)}
        className="w-fit min-w-0 max-w-full justify-start gap-1 rounded-lg border-0 bg-transparent px-1.5 text-[11px] font-normal shadow-none hover:bg-transparent data-[size=sm]:h-7 dark:bg-transparent dark:hover:bg-transparent [&_[data-slot=select-value]]:min-w-0"
      >
        <SelectValue>
          <span className="truncate">{value.model ? value.label : translateUi(value.label)}</span>
        </SelectValue>
      </SelectTrigger>
      <SelectContent
        position="popper"
        side="top"
        align="start"
        className="max-h-80 w-72 rounded-xl"
      >
        <SelectItem value="auto" className="rounded-lg text-xs">
          {translateUi("自动选择")}
        </SelectItem>
        <SelectSeparator />
        {loading || error ? (
          <p
            role="status"
            className="flex items-center gap-2 px-2 py-3 text-xs text-muted-foreground"
          >
            {loading && <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin" />}
            {loading
              ? translateUi("正在读取模型…")
              : translateUi("无法读取模型列表，请重新打开重试")}
          </p>
        ) : groups.length ? (
          groups.map(({ provider, models, multipleAccounts }) => (
            <SelectGroup key={provider.id}>
              <SelectLabel className="flex items-center gap-2 pt-2">
                <ProviderIcon provider={provider} className="size-4" />
                {provider.name}
              </SelectLabel>
              {models.map((model) => (
                <SelectItem
                  key={model.value}
                  value={model.value}
                  textValue={model.name}
                  className="rounded-lg text-xs"
                >
                  <span className="flex min-w-0 flex-col items-start gap-0.5">
                    <span className="max-w-56 truncate" title={model.name}>
                      {model.name}
                    </span>
                    {multipleAccounts && (
                      <span className="max-w-56 truncate text-[10px] text-muted-foreground">
                        {model.accountName}
                      </span>
                    )}
                  </span>
                </SelectItem>
              ))}
            </SelectGroup>
          ))
        ) : (
          <p role="status" className="px-2 py-3 text-xs leading-5 text-muted-foreground">
            {translateUi("暂无可用模型，请在设置中添加并启用供应商、获取模型列表。")}
          </p>
        )}
      </SelectContent>
    </Select>
  );
}
