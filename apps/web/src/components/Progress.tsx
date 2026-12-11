import type { Climb, Progress } from "../api/types";
import { date, distance, distanceUnit, number } from "../lib/format";
import { bestTime, levelFraction } from "../lib/progress";
import { t } from "../i18n";

export function LevelCard({ progress }: { progress: Progress }) {
  const next = progress.level_span - progress.level_xp;
  const rules = progress.rules;
  return (
    <section className="card" aria-label={t.progress.level}>
      <h2>{t.progress.levelNumber(progress.level)}</h2>
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress.level_span} aria-valuenow={progress.level_xp}>
        <span style={{ width: `${levelFraction(progress) * 100}%` }} />
      </div>
      <p>
        <strong>{number(progress.xp)} {t.progress.points}</strong> · {t.progress.toNext(number(next), progress.level + 1)}
      </p>
      <p className="muted">{t.progress.rules(rules.xp_per_km, rules.xp_per_climbed_metre, rules.xp_per_workout, rules.min_ride_m)}</p>
      <p className="muted">{t.progress.simulatedNote}</p>
    </section>
  );
}

export function AchievementsCard({ progress }: { progress: Progress }) {
  const earned = progress.achievements.filter((a) => a.earned_at !== null).length;
  return (
    <section className="card">
      <h2>
        {t.progress.achievements} <span className="muted">{earned}/{progress.achievements.length}</span>
      </h2>
      <div className="achievements">
        {progress.achievements.map((a) => (
          <div key={a.id} className={`achievement${a.earned_at === null ? " locked" : ""}`}>
            <strong>{a.name}</strong>
            <span className="muted">{a.description}</span>
            <span className="muted">{a.earned_at === null ? t.progress.locked : t.progress.earnedOn(date(a.earned_at))}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ClimbBests({ climbs }: { climbs: Climb[] }) {
  if (!climbs.length) return null;
  return (
    <div className="climbs">
      <h3>{t.progress.bests}</h3>
      {climbs.map((c) => (
        <p key={c.id} className="climb">
          <span>
            <strong>{c.name}</strong>
            <br />
            <span className="muted">{t.progress.segment(`${distance(c.start_m)} ${distanceUnit()}`, `${distance(c.end_m)} ${distanceUnit()}`)}</span>
          </span>
          <span className="num">
            {c.best_seconds === null ? <span className="muted">{t.progress.noBest}</span> : bestTime(c.best_seconds)}
            {c.achieved_at !== null && (
              <>
                <br />
                <span className="muted">{date(c.achieved_at)}</span>
              </>
            )}
          </span>
        </p>
      ))}
    </div>
  );
}
