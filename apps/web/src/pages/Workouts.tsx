import { useState, type ChangeEvent } from "react";
import { api } from "../api/client";
import type { LeafStep, RouteSummary, StepType, TargetType, Workout, WorkoutStep } from "../api/types";
import { Loading, Page, WorkoutBars } from "../components/ui";
import { useResource } from "../hooks/effects";
import { demo } from "../lib/base";
import { parseDuration, short } from "../lib/format";
import { live, report } from "../lib/store";
import { startRide } from "./Routes";
import { t } from "../i18n";

type Row = { type: StepType; by: "time" | "distance"; amount: string; target: TargetType; value: string; end: string };
type Block = { repeat: string; rows: Row[] } | Row;

const newRow = (type: StepType, amount: string, value: string): Row => ({ type, by: "time", amount, target: "ftp_percent", value, end: "" });

function toRow(step: LeafStep): Row {
  const by = step.distance_meters ? "distance" : "time";
  return {
    type: step.step_type,
    by,
    amount: by === "time" ? short(step.duration_seconds ?? 0) : String(step.distance_meters),
    target: step.target_type,
    value: String(step.target_value ?? ""),
    end: String(step.target_value_end ?? ""),
  };
}

function toStep(row: Row): LeafStep {
  const seconds = row.by === "time" ? parseDuration(row.amount) : null;
  if (row.by === "time" && seconds === null) throw new Error(t.workouts.badDuration(row.amount));
  const optional = (text: string) => (row.target === "none" || text === "" ? null : Number(text.replace(",", ".")));
  return {
    step_type: row.type,
    duration_seconds: seconds,
    distance_meters: row.by === "distance" ? Number(row.amount) : null,
    target_type: row.target,
    target_value: optional(row.value),
    target_value_end: optional(row.end),
  };
}

function StepRow({ row, onChange, onRemove }: { row: Row; onChange: (row: Row) => void; onRemove: () => void }) {
  const set = (key: keyof Row) => (e: { target: { value: string } }) => onChange({ ...row, [key]: e.target.value });
  return (
    <div className="row step-row">
      <select aria-label={t.workouts.stepType} value={row.type} onChange={set("type")}>
        {Object.entries(t.workouts.steps).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
      <select aria-label={t.workouts.basis} value={row.by} onChange={set("by")}>
        <option value="time">{t.workouts.time}</option>
        <option value="distance">{t.workouts.distance}</option>
      </select>
      <input aria-label={t.workouts.amount} value={row.amount} onChange={set("amount")} size={6} />
      <select aria-label={t.workouts.targetType} value={row.target} onChange={set("target")}>
        <option value="ftp_percent">% FTP</option>
        <option value="watts">{t.workouts.watts}</option>
        <option value="none">{t.workouts.noTarget}</option>
      </select>
      <input aria-label={t.workouts.target} value={row.value} onChange={set("value")} size={5} disabled={row.target === "none"} />
      <input aria-label={t.workouts.rampEnd} value={row.end} onChange={set("end")} size={5} placeholder={t.workouts.ramp} disabled={row.target === "none"} />
      <button onClick={onRemove} aria-label={t.workouts.removeStep}>✕</button>
    </div>
  );
}

function Editor({ workout, onClose }: { workout: Workout | null; onClose: () => void }) {
  const [name, setName] = useState(workout?.name ?? t.workouts.newName);
  const [description, setDescription] = useState(workout?.description ?? "");
  const [blocks, setBlocks] = useState<Block[]>(() =>
    workout
      ? workout.steps.map((s) => (s.step_type === "repeat" ? { repeat: String(s.repeat_count), rows: s.steps.map(toRow) } : toRow(s)))
      : [newRow("warmup", "10:00", "55"), newRow("steady", "20:00", "75"), newRow("cooldown", "5:00", "45")],
  );
  const replace = (index: number, block: Block | null) => setBlocks(blocks.flatMap((b, i) => (i !== index ? [b] : block ? [block] : [])));

  async function save() {
    try {
      const steps: WorkoutStep[] = blocks.map((b) =>
        "rows" in b ? { step_type: "repeat", repeat_count: Number(b.repeat), steps: b.rows.map(toStep) } : toStep(b),
      );
      await api(workout ? `/api/workouts/${workout.id}` : "/api/workouts", workout ? "PUT" : "POST", { name, description, steps });
      live.notify("info", t.workouts.saved);
      onClose();
    } catch (error) {
      report(error);
    }
  }

  return (
    <section className="card form-wide">
      <h2>{workout ? t.workouts.edit : t.workouts.newName}</h2>
      <label>{t.workouts.name}<input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label>{t.workouts.description}<input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
      {blocks.map((block, i) =>
        "rows" in block ? (
          <fieldset key={i}>
            <legend>
              {t.workouts.repeat}
              <input aria-label={t.workouts.repetitions} size={3} value={block.repeat} onChange={(e) => replace(i, { ...block, repeat: e.target.value })} />
              <button onClick={() => replace(i, null)}>{t.workouts.removeBlock}</button>
            </legend>
            {block.rows.map((row, j) => (
              <StepRow
                key={j}
                row={row}
                onChange={(next) => replace(i, { ...block, rows: block.rows.map((r, k) => (k === j ? next : r)) })}
                onRemove={() => replace(i, { ...block, rows: block.rows.filter((_, k) => k !== j) })}
              />
            ))}
          </fieldset>
        ) : (
          <StepRow key={i} row={block} onChange={(next) => replace(i, next)} onRemove={() => replace(i, null)} />
        ),
      )}
      <div className="row">
        <button onClick={() => setBlocks([...blocks, newRow("steady", "5:00", "70")])}>{t.workouts.addStep}</button>
        <button onClick={() => setBlocks([...blocks, { repeat: "4", rows: [newRow("interval", "2:00", "110"), newRow("recovery", "2:00", "50")] }])}>
          {t.workouts.addInterval}
        </button>
        <span className="grow" />
        <button onClick={onClose}>{t.cancel}</button>
        <button className="primary" onClick={save}>{t.save}</button>
      </div>
    </section>
  );
}

export function Workouts({ ftp, assumedFtp }: { ftp: number | null; assumedFtp: number | null }) {
  const { data, error, reload } = useResource("workouts", () => api<{ workouts: Workout[] }>("/api/workouts"));
  const routes = useResource("routes", () => api<{ routes: RouteSummary[] }>("/api/routes"));
  const [editing, setEditing] = useState<Workout | "new" | null>(null);
  const [route, setRoute] = useState("talrunde");
  const [erg, setErg] = useState(true);

  async function importFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    try {
      const made = await api<Workout>("/api/workouts/import", "POST", form);
      live.notify("info", t.workouts.imported(made.name));
      reload();
    } catch (problem) {
      report(problem);
    }
    input.value = "";
  }

  async function remove(workout: Workout) {
    if (!window.confirm(t.workouts.confirmDelete(workout.name))) return;
    await api(`/api/workouts/${workout.id}`, "DELETE").catch(report);
    reload();
  }

  if (editing)
    return (
      <Page title="Workouts">
        <Editor workout={editing === "new" ? null : editing} onClose={() => (setEditing(null), reload())} />
      </Page>
    );

  return (
    <Page
      title="Workouts"
      actions={
        <>
          {!demo && (
            <label className="button">
              {t.workouts.import}
              <input type="file" accept=".zwo,.erg,.mrc,.fit" onChange={importFile} hidden />
            </label>
          )}
          <button className="primary" onClick={() => setEditing("new")}>{t.workouts.create}</button>
        </>
      }
    >
      <div className="row card">
        <label>
          {t.workouts.route}
          <select value={route} onChange={(e) => setRoute(e.target.value)}>
            {routes.data?.routes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={erg} onChange={(e) => setErg(e.target.checked)} /> {t.workouts.erg}
        </label>
      </div>
      {demo && <p className="muted">{t.demo.workoutImport}</p>}
      {!data && <Loading error={error} />}
      <div className="grid">
        {ftp === null && assumedFtp !== null && (
          <p className="muted">{t.workouts.assumed(assumedFtp)}</p>
        )}
        {data?.workouts.map((w) => (
          <article key={w.id} className="card">
            <h2>{w.name}</h2>
            <p className="muted">
              {w.total_duration ? `${Math.round(w.total_duration / 60)} min` : t.workouts.distanceBased} · {t.workouts.stepCount(w.total_steps)} · {w.source_format}
            </p>
            <WorkoutBars segments={w.segments} ftp={ftp ?? assumedFtp ?? 150} />
            <p>{w.description}</p>
            <div className="row">
              <button className="primary" onClick={() => startRide({ route_id: route, workout_id: w.id, erg })}>{t.workouts.start}</button>
              {w.source_format !== "builtin" && (
                <>
                  <button onClick={() => setEditing(w)}>{t.workouts.editShort}</button>
                  <button onClick={() => remove(w)}>{t.delete}</button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
    </Page>
  );
}
