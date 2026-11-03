import { AppShell } from "@/components/layout/AppShell";
import { ProductLayout } from "@/components/layout/ProductLayout";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./App.css";

function App() {
  return (
    <TooltipProvider delayDuration={300}>
      <AppShell>
        <ProductLayout />
      </AppShell>
    </TooltipProvider>
  );
}

export default App;
