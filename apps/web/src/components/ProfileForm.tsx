import { Fragment, useState, type FormEvent } from "react";
import { api } from "../api/client";
import type { Profile } from "../api/types";
import { FtpHistory } from "./FtpEstimate";
import { live, report } from "../lib/store";
import { t } from "../i18n";
import { demo } from "../lib/base";

type Draft = Record<Exclude<keyof Profile, "gamification" | "updated_at">, string>;

type Field = { key: "weight_kg" | "bike_weight_kg" | "ftp_watts" | "max_hr"; label: string; required: boolean; min: number; max: number };
type Choice = { key: "units" | "preferred_camera" | "rolling_profile" | "aero_profile" | "graphics_quality"; label: string; options: [string, string][] };

const fields = (): Field[] => [
  { key: "weight_kg", label: t.profile.weight, required: true, min: 30, max: 250 },
  { key: "bike_weight_kg", label: t.profile.bikeWeight, required: true, min: 4, max: 40 },
  { key: "ftp_watts", label: t.profile.ftp, required: false, min: 50, max: 600 },
  { key: "max_hr", label: t.profile.maxHr, required: false, min: 100, max: 230 },
];

const choices = (): Choice[] => [
  { key: "units", label: t.profile.units, options: [["metric", t.profile.metric], ["imperial", t.profile.imperial]] },
  { key: "preferred_camera", label: t.profile.camera, options: [["third", t.camera.third], ["first", t.camera.first]] },
  { key: "rolling_profile", label: t.profile.rolling, options: [["asphalt", t.profile.asphalt], ["rough_asphalt", t.profile.roughAsphalt], ["gravel", t.profile.gravel]] },
  { key: "aero_profile", label: t.profile.position, options: [["hoods", t.profile.hoods], ["drops", t.profile.drops], ["upright", t.profile.upright]] },
  { key: "graphics_quality", label: t.profile.graphics, options: [["auto", t.profile.auto], ["balanced", t.profile.balanced], ["low", t.profile.low], ["high", t.profile.high]] },
];

export function ProfileForm({ profile, onSaved }: { profile: Profile | null; onSaved: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => ({
    weight_kg: String(profile?.weight_kg ?? (demo ? 75 : "")),
    bike_weight_kg: String(profile?.bike_weight_kg ?? (demo ? 7 : "")),
    ftp_watts: String(profile?.ftp_watts ?? ""),
    max_hr: String(profile?.max_hr ?? ""),
    max_speed_kmh: String(profile?.max_speed_kmh ?? 80),
    preferred_camera: profile?.preferred_camera ?? "third",
    rolling_profile: profile?.rolling_profile ?? "asphalt",
    aero_profile: profile?.aero_profile ?? "hoods",
    graphics_quality: profile?.graphics_quality ?? "auto",
    units: profile?.units ?? "metric",
  }));
  const [gamification, setGamification] = useState(profile?.gamification ?? false);
  const change = (key: keyof Draft) => (event: { target: { value: string } }) => setDraft({ ...draft, [key]: event.target.value });

  async function save(event: FormEvent) {
    event.preventDefault();
    const numeric = (text: string) => Number(text.replace(",", "."));
    try {
      await api("/api/profile", "PUT", {
        ...draft,
        weight_kg: numeric(draft.weight_kg),
        bike_weight_kg: numeric(draft.bike_weight_kg),
        ftp_watts: draft.ftp_watts ? Math.round(numeric(draft.ftp_watts)) : null,
        max_hr: draft.max_hr ? Math.round(numeric(draft.max_hr)) : null,
        max_speed_kmh: numeric(draft.max_speed_kmh),
        gamification,
      });
      live.notify("info", t.profile.saved);
      onSaved();
    } catch (error) {
      report(error);
    }
  }

  return (
    <form className="card form" onSubmit={save}>
      {fields().map((field) => (
        <Fragment key={field.key}>
          <label>
            {field.label}
            <input type="number" step="0.1" name={field.key} min={field.min} max={field.max} required={field.required} value={draft[field.key]} onChange={change(field.key)} />
          </label>
          {field.key === "ftp_watts" && profile && <FtpHistory profile={profile} />}
        </Fragment>
      ))}
      <label>
        {t.profile.maxSpeed}
        <input type="number" min={30} max={120} required value={draft.max_speed_kmh} onChange={change("max_speed_kmh")} />
      </label>
      {choices().map((choice) => (
        <label key={choice.key}>
          {choice.label}
          <select value={draft[choice.key]} onChange={change(choice.key)}>
            {choice.options.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
      ))}
      <label className="check">
        <input type="checkbox" checked={gamification} onChange={(event) => setGamification(event.target.checked)} />
        {t.profile.gamification}
      </label>
      <p className="muted">{t.profile.gamificationHint}</p>
      <button className="primary" type="submit">
        {t.save}
      </button>
    </form>
  );
}
