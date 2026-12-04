import { Workspace } from "@/components/projects/Workspace";
import { TooltipProvider } from "@/components/ui/tooltip";
import { StartupTransition } from "@/components/startup/StartupTransition";
import "@/i18n";
import "./App.css";

function App() {
  return (
    <TooltipProvider delayDuration={300}>
      <StartupTransition>
        <Workspace />
      </StartupTransition>
    </TooltipProvider>
  );
}

export default App;
