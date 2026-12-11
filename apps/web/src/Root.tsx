import { App } from "./App";
import { useLanguage } from "./hooks/effects";

export function Root() {
  return <App key={useLanguage()} />;
}
