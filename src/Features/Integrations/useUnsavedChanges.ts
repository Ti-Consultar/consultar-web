import { useContext, useEffect } from "react";
import { UNSAFE_NavigationContext } from "react-router-dom";

// BrowserRouter and HashRouter do not support useBlocker (data routers only).
// Keep the existing router and protect this form's navigation locally.
export function useUnsavedChanges(dirty: boolean, saving: boolean) {
  const { navigator } = useContext(UNSAFE_NavigationContext);
  useEffect(() => {
    if (!dirty && !saving) return;
    const allow = () => !saving && window.confirm("Descartar as alterações não salvas?");
    const push = navigator.push;
    const replace = navigator.replace;
    const go = navigator.go;
    let approvedGo = false;
    navigator.push = (...args) => { if (allow()) push.apply(navigator, args); };
    navigator.replace = (...args) => { if (allow()) replace.apply(navigator, args); };
    navigator.go = (...args) => { if (allow()) { approvedGo = true; go.apply(navigator, args); } };
    const index = window.history.state?.idx as number | undefined;
    let restoring = false;
    const pop = (event: PopStateEvent) => {
      if (approvedGo) { approvedGo = false; return; }
      if (restoring) { restoring = false; event.stopImmediatePropagation(); return; }
      if (allow()) return;
      const nextIndex = event.state?.idx as number | undefined;
      if (typeof index === "number" && typeof nextIndex === "number" && index !== nextIndex) {
        event.stopImmediatePropagation();
        restoring = true;
        window.history.go(index - nextIndex);
      }
    };
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("popstate", pop, true);
    window.addEventListener("beforeunload", unload);
    return () => {
      navigator.push = push; navigator.replace = replace; navigator.go = go;
      window.removeEventListener("popstate", pop, true);
      window.removeEventListener("beforeunload", unload);
    };
  }, [dirty, saving, navigator]);
}
