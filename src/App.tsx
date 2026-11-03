import { Workspace } from "@/components/projects/Workspace";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./App.css";

function App() {
  return (
    <TooltipProvider delayDuration={300}>
      <Workspace />
    </TooltipProvider>
  );
}

export default App;
