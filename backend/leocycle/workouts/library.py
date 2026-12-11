from __future__ import annotations

from ..i18n import N_, tr
from .model import repeat, step

BUILTIN = (
    {
        "id": "builtin-recovery",
        "name": N_("Easy Recovery 30"),
        "description": N_("30 very easy minutes to spin your legs out."),
        "steps": [step("warmup", 300, target_value=40, target_value_end=55), step("steady", 1200, target_value=55), step("cooldown", 300, target_value=55, target_value_end=40)],
    },
    {
        "id": "builtin-endurance",
        "name": N_("Endurance 60"),
        "description": N_("One hour of zone 2 endurance."),
        "steps": [step("warmup", 600, target_value=45, target_value_end=65), step("steady", 2700, target_value=68), step("cooldown", 300, target_value=60, target_value_end=40)],
    },
    {
        "id": "builtin-sweetspot",
        "name": "Sweet Spot 3×12",
        "description": N_("Three blocks just below threshold."),
        "steps": [step("warmup", 600, target_value=45, target_value_end=75), repeat(3, [step("interval", 720, target_value=90), step("recovery", 300, target_value=55)]), step("cooldown", 420, target_value=60, target_value_end=40)],
    },
    {
        "id": "builtin-vo2max",
        "name": "VO2max 5×3",
        "description": N_("Five hard three-minute efforts."),
        "steps": [step("warmup", 720, target_value=45, target_value_end=75), repeat(5, [step("interval", 180, target_value=115), step("recovery", 180, target_value=50)]), step("cooldown", 480, target_value=55, target_value_end=40)],
    },
    {
        "id": "builtin-test-short",
        "name": N_("Hardware Check 5"),
        "description": N_("Short steps to check ERG control."),
        "steps": [step("warmup", 60, target_value=40, target_value_end=55), step("steady", 90, target_value=60), step("steady", 90, target_value=80), step("cooldown", 60, target_value=40)],
    },
)


def builtin_workouts() -> list[dict]:
    return [
        {
            **w,
            "name": tr(str(w["name"])),
            "description": tr(str(w["description"])),
            "source_format": "builtin",
            "created_at": None,
            "updated_at": None,
        }
        for w in BUILTIN
    ]
