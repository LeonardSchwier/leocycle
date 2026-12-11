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
        "id": "builtin-endurance-90",
        "name": N_("Endurance 90"),
        "description": N_("Ninety minutes of steady zone 2 riding for aerobic base."),
        "steps": [step("warmup", 600, target_value=45, target_value_end=65), step("steady", 4500, target_value=68), step("cooldown", 300, target_value=60, target_value_end=40)],
    },
    {
        "id": "builtin-tempo",
        "name": N_("Tempo 3×15"),
        "description": N_("Three fifteen-minute blocks at a firm, steady tempo pace."),
        "steps": [step("warmup", 600, target_value=45, target_value_end=75), repeat(3, [step("interval", 900, target_value=82), step("recovery", 300, target_value=55)]), step("cooldown", 420, target_value=60, target_value_end=40)],
    },
    {
        "id": "builtin-sweetspot-2x20",
        "name": N_("Sweet Spot 2×20"),
        "description": N_("Two long twenty-minute blocks just below threshold."),
        "steps": [step("warmup", 600, target_value=45, target_value_end=75), repeat(2, [step("interval", 1200, target_value=90), step("recovery", 300, target_value=55)]), step("cooldown", 420, target_value=60, target_value_end=40)],
    },
    {
        "id": "builtin-sweetspot-surges",
        "name": N_("Sweet Spot Surges 3×15"),
        "description": N_("Three sweet spot blocks, each broken up by three short surges."),
        "steps": [
            step("warmup", 600, target_value=45, target_value_end=75),
            repeat(
                3,
                [
                    step("interval", 280, target_value=90),
                    step("interval", 20, target_value=115),
                    step("interval", 280, target_value=90),
                    step("interval", 20, target_value=115),
                    step("interval", 280, target_value=90),
                    step("interval", 20, target_value=115),
                    step("recovery", 300, target_value=55),
                ],
            ),
            step("cooldown", 420, target_value=60, target_value_end=40),
        ],
    },
    {
        "id": "builtin-threshold",
        "name": N_("Threshold 4×8"),
        "description": N_("Four eight-minute efforts at threshold power."),
        "steps": [step("warmup", 720, target_value=45, target_value_end=75), repeat(4, [step("interval", 480, target_value=100), step("recovery", 240, target_value=55)]), step("cooldown", 420, target_value=60, target_value_end=40)],
    },
    {
        "id": "builtin-over-unders",
        "name": N_("Over-Unders 3×6"),
        "description": N_("Three sets of alternating minutes just above and just below threshold."),
        "steps": [
            step("warmup", 720, target_value=45, target_value_end=75),
            repeat(6, [step("interval", 60, target_value=105), step("interval", 60, target_value=95)]),
            step("recovery", 300, target_value=55),
            repeat(6, [step("interval", 60, target_value=105), step("interval", 60, target_value=95)]),
            step("recovery", 300, target_value=55),
            repeat(6, [step("interval", 60, target_value=105), step("interval", 60, target_value=95)]),
            step("cooldown", 420, target_value=60, target_value_end=40),
        ],
    },
    {
        "id": "builtin-vo2max-5x5",
        "name": N_("VO2max 5×5"),
        "description": N_("Five hard five-minute efforts with equal rest."),
        "steps": [step("warmup", 900, target_value=45, target_value_end=75), repeat(5, [step("interval", 300, target_value=108), step("recovery", 300, target_value=50)]), step("cooldown", 480, target_value=55, target_value_end=40)],
    },
    {
        "id": "builtin-30-30",
        "name": N_("30/30 Intervals"),
        "description": N_("Two sets of ten short surges, thirty seconds hard and thirty seconds easy."),
        "steps": [
            step("warmup", 720, target_value=45, target_value_end=75),
            repeat(10, [step("interval", 30, target_value=120), step("recovery", 30, target_value=50)]),
            step("recovery", 300, target_value=50),
            repeat(10, [step("interval", 30, target_value=120), step("recovery", 30, target_value=50)]),
            step("cooldown", 420, target_value=55, target_value_end=40),
        ],
    },
    {
        "id": "builtin-40-20",
        "name": N_("40/20 Intervals"),
        "description": N_("Two sets of eight surges, forty seconds hard and twenty seconds easy."),
        "steps": [
            step("warmup", 720, target_value=45, target_value_end=75),
            repeat(8, [step("interval", 40, target_value=125), step("recovery", 20, target_value=50)]),
            step("recovery", 300, target_value=50),
            repeat(8, [step("interval", 40, target_value=125), step("recovery", 20, target_value=50)]),
            step("cooldown", 420, target_value=55, target_value_end=40),
        ],
    },
    {
        "id": "builtin-sprints",
        "name": N_("Short Sprints 8×15"),
        "description": N_("Eight all-out fifteen-second sprints with long, easy recoveries."),
        "steps": [step("warmup", 900, target_value=45, target_value_end=75), repeat(8, [step("interval", 15, target_value=200), step("recovery", 225, target_value=45)]), step("cooldown", 420, target_value=55, target_value_end=40)],
    },
    {
        "id": "builtin-pyramid",
        "name": N_("Pyramid 1-2-3-4-3-2-1"),
        "description": N_("Hard efforts that grow from one to four minutes and back, each followed by equal rest."),
        "steps": [
            step("warmup", 720, target_value=45, target_value_end=75),
            *[
                part
                for minutes in (1, 2, 3, 4, 3, 2, 1)
                for part in (step("interval", minutes * 60, target_value=110), step("recovery", minutes * 60, target_value=50))
            ],
            step("cooldown", 420, target_value=55, target_value_end=40),
        ],
    },
    {
        "id": "builtin-ramp",
        "name": N_("Ramp Test"),
        "description": N_("One-minute steps rising from half to one and a half times FTP; ride until you cannot continue."),
        "steps": [
            step("warmup", 300, target_value=40, target_value_end=55),
            *[step("interval", 60, target_value=percent) for percent in range(50, 151, 5)],
            step("cooldown", 300, target_value=55, target_value_end=40),
        ],
    },
    {
        "id": "builtin-ftp-test-20",
        "name": N_("FTP Test 20"),
        "description": N_("Short openers, a rest, then twenty minutes as hard as you can hold evenly."),
        "steps": [
            step("warmup", 600, target_value=45, target_value_end=70),
            repeat(3, [step("interval", 60, target_value=105), step("recovery", 60, target_value=50)]),
            step("recovery", 300, target_value=50),
            step("interval", 1200, target_value=100),
            step("cooldown", 600, target_value=55, target_value_end=40),
        ],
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
