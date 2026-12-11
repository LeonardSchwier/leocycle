from __future__ import annotations

from .model import repeat, step

BUILTIN = (
    {
        "id": "builtin-recovery",
        "name": "Lockere Erholung 30",
        "description": "30 Minuten sehr leicht, zum Ausfahren.",
        "steps": [step("warmup", 300, target_value=40, target_value_end=55), step("steady", 1200, target_value=55), step("cooldown", 300, target_value=55, target_value_end=40)],
    },
    {
        "id": "builtin-endurance",
        "name": "Grundlage 60",
        "description": "Eine Stunde Grundlagenausdauer in Zone 2.",
        "steps": [step("warmup", 600, target_value=45, target_value_end=65), step("steady", 2700, target_value=68), step("cooldown", 300, target_value=60, target_value_end=40)],
    },
    {
        "id": "builtin-sweetspot",
        "name": "Sweet Spot 3×12",
        "description": "Drei Blöcke knapp unter der Schwelle.",
        "steps": [step("warmup", 600, target_value=45, target_value_end=75), repeat(3, [step("interval", 720, target_value=90), step("recovery", 300, target_value=55)]), step("cooldown", 420, target_value=60, target_value_end=40)],
    },
    {
        "id": "builtin-vo2max",
        "name": "VO2max 5×3",
        "description": "Fünf harte Dreiminüter.",
        "steps": [step("warmup", 720, target_value=45, target_value_end=75), repeat(5, [step("interval", 180, target_value=115), step("recovery", 180, target_value=50)]), step("cooldown", 480, target_value=55, target_value_end=40)],
    },
    {
        "id": "builtin-test-short",
        "name": "Hardware-Check 5",
        "description": "Kurze Stufen, um die ERG-Regelung zu prüfen.",
        "steps": [step("warmup", 60, target_value=40, target_value_end=55), step("steady", 90, target_value=60), step("steady", 90, target_value=80), step("cooldown", 60, target_value=40)],
    },
)


def builtin_workouts() -> list[dict]:
    return [{**w, "source_format": "builtin", "created_at": None, "updated_at": None} for w in BUILTIN]
