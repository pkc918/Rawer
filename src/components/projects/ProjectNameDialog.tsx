import { useUiText } from "@/i18n/uiText";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type ProjectNameDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (name: string) => void;
};

export function ProjectNameDialog({ open, onOpenChange, onSave }: ProjectNameDialogProps) {
  const translateUi = useUiText();
  const [name, setName] = useState("");
  const inputId = useId();
  const changeOpen = (next: boolean) => {
    onOpenChange(next);
    if (!next) setName("");
  };

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="rounded-2xl sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{translateUi("新建项目")}</DialogTitle>
          <DialogDescription>
            {translateUi("为这组照片起个名字，之后随时可以添加照片。")}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            onSave(name.trim());
            changeOpen(false);
          }}
        >
          <label htmlFor={inputId} className="mb-2 block text-xs font-medium">
            {translateUi("项目名称")}
          </label>
          <Input
            id={inputId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            maxLength={80}
            placeholder={translateUi("例如，山野之间")}
            className="rounded-[10px]"
          />
          <DialogFooter className="mt-6">
            <Button
              type="button"
              variant="ghost"
              onClick={() => changeOpen(false)}
              className="rounded-[10px]"
            >
              {translateUi("取消")}
            </Button>
            <Button type="submit" disabled={!name.trim()} className="rounded-[10px]">
              {translateUi("创建项目")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
