import { createRoot } from "react-dom/client";
import { mockIPC } from "@tauri-apps/api/mocks";
import { AiColorWorkspace } from "@/components/editor/AiColorWorkspace";
import { TooltipProvider } from "@/components/ui/tooltip";
import "@/App.css";

Object.defineProperty(globalThis, "isTauri", { value: true, configurable: true });

mockIPC((command) => {
  if (command !== "load_model_provider_statuses") throw new Error(`Unexpected IPC: ${command}`);
  return [
    {
      id: "test-account",
      providerId: "deepseek",
      accountName: "Test",
      configured: true,
      enabled: true,
      maskedKey: null,
      modelCatalog: {
        state: "ready",
        updatedAt: null,
        error: null,
        models: [{ id: "test-model", name: "Test model" }],
      },
    },
  ];
});

const photo = { id: "photo", name: "test.ARW" };
createRoot(document.getElementById("root")!).render(
  <TooltipProvider>
    <div className="relative h-[600px] w-[360px] [--editor-panel-size:22rem]">
      <AiColorWorkspace
        id="test-chat"
        open
        photo={photo}
        onAgentChanges={() => {}}
        getPhoto={(id) => (id === photo.id ? photo : undefined)}
        onPhotoPreview={() => {}}
        removalMarks={{
          available: false,
          active: false,
          strokes: [],
          size: 25,
          onToggle: () => {},
          onSizeChange: () => {},
          onClear: () => {},
          onApplied: () => {},
        }}
      />
    </div>
  </TooltipProvider>,
);

const tick = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
async function until<T>(read: () => T, message: string): Promise<NonNullable<T>> {
  for (let attempt = 0; attempt < 120; attempt++) {
    const value = read();
    if (value) return value;
    await tick();
  }
  throw new Error(message);
}
function check(value: unknown, message: string) {
  if (!value) throw new Error(message);
}

async function run() {
  const trigger = await until(
    () => document.querySelector<HTMLButtonElement>('[aria-label="选择模型"]'),
    "Missing model selector",
  );
  const teaching = document.querySelector<HTMLButtonElement>(
    '[role="switch"][aria-label="教学模式"]',
  )!;
  const label = teaching.closest("label")!;
  let teachingFocus = 0;
  label.addEventListener("focusin", () => teachingFocus++);
  const unwantedTips: string[] = [];
  const observer = new MutationObserver(() => {
    for (const tip of document.querySelectorAll('[role="tooltip"]')) {
      if (tip.textContent?.includes("教学模式")) unwantedTips.push(tip.textContent);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  try {
    for (const modelName of ["Test model", "自动选择"]) {
      trigger.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }),
      );
      const option = await until(
        () =>
          [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
            (node) => node.textContent === modelName,
          ),
        "Missing model option",
      );
      option.click();
      await until(() => trigger.getAttribute("aria-expanded") === "false", "Selector stayed open");
      await tick();
      check(trigger.textContent?.includes(modelName), "Model did not change");
    }
    check(teachingFocus === 0, "Model selection focused the teaching control");
    check(unwantedTips.length === 0, "Model selection flashed the teaching tooltip");
    check(
      teaching.getAttribute("aria-checked") === "false",
      "Model selection changed teaching mode",
    );
    const addon = trigger.closest<HTMLElement>('[data-slot="input-group-addon"]')!;
    addon.click();
    check(
      document.activeElement?.getAttribute("aria-label") === "调色想法",
      "Addon did not focus the textarea",
    );
    check(teachingFocus === 0, "Addon focused a hidden switch input");
    observer.disconnect();
    teaching.focus();
    await until(
      () => document.querySelector('[role="tooltip"]')?.textContent?.includes("教学模式"),
      "Keyboard focus lost the teaching tooltip",
    );
    teaching.click();
    await until(
      () => teaching.getAttribute("aria-checked") === "true",
      "Teaching switch stopped working",
    );
    document.querySelector<HTMLTextAreaElement>('[aria-label="调色想法"]')!.focus();
    document.getElementById("result")!.textContent = JSON.stringify({
      passed: true,
      modelSelections: 2,
      unintendedTeachingFocus: teachingFocus - 1,
      unwantedTooltips: unwantedTips.length,
    });
  } finally {
    observer.disconnect();
  }
}
void run().catch((error) => {
  document.getElementById("result")!.textContent = `FAIL: ${String(error)}`;
});
