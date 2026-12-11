import { api } from "../api/client";
import { i18n, t, type Language } from "../i18n";
import { report } from "../lib/store";

export function LanguagePicker() {
  function choose(language: Language) {
    api("/api/language", "PUT", { language }).then(() => i18n.set(language), report);
  }
  return (
    <label className="language">
      {t.language}
      <select value={i18n.language()} onChange={(e) => choose(e.target.value as Language)}>
        <option value="en">English</option>
        <option value="de">Deutsch</option>
      </select>
    </label>
  );
}
