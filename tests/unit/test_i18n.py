import ast
import re
from pathlib import Path

from leocycle.i18n import GERMAN, set_language
from leocycle.workouts.library import builtin_workouts
from leocycle.world.routes import list_routes, regions

SOURCE = Path(__file__).resolve().parents[2] / "backend" / "leocycle"


def source_messages():
    for path in SOURCE.rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text())):
            if isinstance(node, ast.Call) and getattr(node.func, "id", "") in ("tr", "N_"):
                if isinstance(node.args[0], ast.Constant):
                    yield node.args[0].value


def placeholders(text):
    return set(re.findall(r"\{(\w+)\}", text))


def test_every_message_has_a_german_translation_with_the_same_placeholders():
    used = set(source_messages())
    assert used - set(GERMAN) == set()
    assert set(GERMAN) - used == set()
    assert {english for english, german in GERMAN.items() if placeholders(english) != placeholders(german)} == set()


def test_built_in_content_follows_the_chosen_language():
    assert {r["id"]: r["name"] for r in list_routes()}["waldhuegel"] == "Forest Hills"
    assert builtin_workouts()[0]["name"] == "Easy Recovery 30"
    set_language("de")
    assert {r["id"]: r["name"] for r in list_routes()}["waldhuegel"] == "Waldhügel"
    assert builtin_workouts()[0]["name"] == "Lockere Erholung 30"
    assert {r["id"]: r["name"] for r in regions()}["landtal"] == "Landtal"


def test_every_built_in_workout_name_and_description_is_translated():
    english = builtin_workouts()
    set_language("de")
    german = builtin_workouts()
    untranslated = {"builtin-sweetspot", "builtin-vo2max", "builtin-tempo", "builtin-sweetspot-2x20", "builtin-vo2max-5x5"}
    for a, b in zip(english, german, strict=True):
        assert b["description"] != a["description"]
        if a["id"] not in untranslated:
            assert b["name"] != a["name"]
