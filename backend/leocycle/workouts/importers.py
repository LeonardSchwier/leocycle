from __future__ import annotations

import re
import xml.etree.ElementTree as ElementTree
from dataclasses import dataclass
from pathlib import PurePath
from typing import Any, cast

from garmin_fit_sdk import Decoder, Stream

from ..models import InvalidWorkout
from .model import flatten, repeat, step

MAX_BYTES = 2_000_000


@dataclass(frozen=True)
class ImportedWorkout:
    name: str
    description: str
    source_format: str
    steps: list[dict]


def _attribute(element: ElementTree.Element, name: str, default: float | None = None) -> float:
    raw = element.get(name)
    if raw is None:
        if default is None:
            raise InvalidWorkout(f"<{element.tag}> fehlt das Attribut {name}.")
        return default
    try:
        return float(raw)
    except ValueError:
        raise InvalidWorkout(f"<{element.tag}>: {name}={raw!r} ist keine Zahl.") from None


def _percent(element: ElementTree.Element, name: str) -> float:
    return round(_attribute(element, name) * 100, 2)


def parse_zwo(data: bytes, filename: str) -> ImportedWorkout:
    if b"<!DOCTYPE" in data or b"<!ENTITY" in data:
        raise InvalidWorkout("ZWO-Dateien mit DOCTYPE oder Entities werden abgelehnt.")
    try:
        root = ElementTree.fromstring(data)
    except ElementTree.ParseError as exc:
        raise InvalidWorkout(f"Keine gültige XML-Datei: {exc}") from exc
    body = root.find("workout")
    if root.tag != "workout_file" or body is None:
        raise InvalidWorkout("Keine ZWO-Datei: <workout_file><workout> fehlt.")
    sport = (root.findtext("sportType") or "bike").strip()
    if sport != "bike":
        raise InvalidWorkout(f"Nur Rad-Workouts werden unterstützt (sportType={sport}).")
    steps: list[dict] = []
    for element in body:
        tag = element.tag
        if tag in ("Warmup", "Cooldown", "Ramp"):
            kind = {"Warmup": "warmup", "Cooldown": "cooldown", "Ramp": "steady"}[tag]
            steps.append(step(kind, _attribute(element, "Duration"), "ftp_percent", _percent(element, "PowerLow"), _percent(element, "PowerHigh")))
        elif tag == "SteadyState":
            name = "Power" if element.get("Power") is not None else "PowerLow"
            steps.append(step("steady", _attribute(element, "Duration"), "ftp_percent", _percent(element, name)))
        elif tag == "IntervalsT":
            on = step("interval", _attribute(element, "OnDuration"), "ftp_percent", _percent(element, "OnPower"))
            off = step("recovery", _attribute(element, "OffDuration"), "ftp_percent", _percent(element, "OffPower"))
            steps.append(repeat(int(_attribute(element, "Repeat")), [on, off]))
        elif tag in ("FreeRide", "Freeride", "MaxEffort"):
            steps.append(step("steady", _attribute(element, "Duration"), "none"))
        elif tag.lower() != "textevent":
            raise InvalidWorkout(f"Nicht unterstütztes ZWO-Element <{tag}>.")
    name = (root.findtext("name") or "").strip() or PurePath(filename).stem
    return ImportedWorkout(name, (root.findtext("description") or "").strip(), "zwo", steps)


def parse_erg(data: bytes, filename: str) -> ImportedWorkout:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("latin-1")
    header: dict[str, str] = {}
    points: list[tuple[float, float]] = []
    columns: list[str] = []
    section = None
    for number, line_text in enumerate(text.splitlines(), 1):
        line = line_text.strip()
        if not line or line.startswith(";"):
            continue
        marker = re.match(r"^\[(END )?(.+)\]$", line)
        if marker:
            section = None if marker.group(1) else marker.group(2).upper()
            if section not in (None, "COURSE HEADER", "COURSE DATA", "COURSE TEXT"):
                raise InvalidWorkout(f"Nicht unterstützter Abschnitt [{marker.group(2)}] in Zeile {number}.")
            continue
        if section == "COURSE HEADER":
            if "=" in line:
                key, value = line.split("=", 1)
                header[key.strip().upper()] = value.strip()
            else:
                columns = line.upper().split()
        elif section == "COURSE DATA":
            try:
                minutes, watts = (float(part) for part in line.split()[:2])
            except ValueError:
                raise InvalidWorkout(f"Zeile {number}: erwarte zwei Zahlen, gefunden {line!r}.") from None
            if points and minutes < points[-1][0]:
                raise InvalidWorkout(f"Zeile {number}: Zeit läuft rückwärts.")
            points.append((minutes, watts))
    if columns == ["MINUTES", "WATTS"]:
        target_type = "watts"
    elif columns == ["MINUTES", "PERCENT"]:
        target_type = "ftp_percent"
    else:
        raise InvalidWorkout("Nur ERG/MRC mit den Spalten MINUTES WATTS oder MINUTES PERCENT wird unterstützt.")
    if len(points) < 2:
        raise InvalidWorkout("[COURSE DATA] enthält zu wenige Punkte.")
    steps = []
    for (t0, v0), (t1, v1) in zip(points, points[1:], strict=False):
        seconds = round((t1 - t0) * 60)
        if seconds > 0:
            steps.append(step("steady", seconds, target_type, v0, v1 if v1 != v0 else None))
    name = PurePath(header.get("FILE NAME") or filename).stem
    return ImportedWorkout(name, header.get("DESCRIPTION", ""), "erg", steps)


ZONE_MIDPOINTS = {1: 50, 2: 65, 3: 83, 4: 98, 5: 113, 6: 135, 7: 170}
INTENSITIES = {"warmup": "warmup", "cooldown": "cooldown", "rest": "recovery", "recovery": "recovery", "interval": "interval", "active": "steady"}


def _fit_power(value: int) -> tuple[str, float]:
    return ("watts", value - 1000.0) if value > 1000 else ("ftp_percent", float(value))


def _fit_target(message: dict, index: int) -> tuple[str, float | None, float | None]:
    kind = message.get("target_type", "open")
    if kind == "open":
        return "none", None, None
    if not str(kind).startswith("power"):
        raise InvalidWorkout(f"FIT-Schritt {index + 1}: Zielart '{kind}' wird nicht unterstützt (nur Leistung).")
    zone = message.get("target_power_zone", message.get("target_value", 0))
    if zone:
        if zone not in ZONE_MIDPOINTS:
            raise InvalidWorkout(f"FIT-Schritt {index + 1}: unbekannte Leistungszone {zone}.")
        return "ftp_percent", float(ZONE_MIDPOINTS[zone]), None
    low = message.get("custom_target_power_low", message.get("custom_target_value_low"))
    high = message.get("custom_target_power_high", message.get("custom_target_value_high"))
    if low is None or high is None:
        raise InvalidWorkout(f"FIT-Schritt {index + 1}: Leistungsziel fehlt.")
    low_type, low_value = _fit_power(low)
    high_type, high_value = _fit_power(high)
    if low_type != high_type:
        raise InvalidWorkout(f"FIT-Schritt {index + 1}: gemischte Watt- und FTP-Ziele.")
    return low_type, round((low_value + high_value) / 2, 1), None


def parse_fit_workout(data: bytes, filename: str) -> ImportedWorkout:
    def decoder() -> Decoder:
        return Decoder(Stream.from_byte_array(bytearray(data)))

    if not decoder().is_fit():
        raise InvalidWorkout("Kein gültiger FIT-Header.")
    if not decoder().check_integrity():
        raise InvalidWorkout("FIT-Datei ist beschädigt (Länge oder Prüfsumme falsch).")
    decoded, errors = decoder().read()
    messages = cast(dict[str, list[dict[str, Any]]], decoded)
    if errors:
        raise InvalidWorkout(f"FIT-Datei kann nicht gelesen werden: {errors[0]}")
    file_type = (messages.get("file_id_mesgs") or [{}])[0].get("type")
    if file_type != "workout":
        raise InvalidWorkout(f"FIT-Dateityp ist '{file_type}', erwartet wird 'workout'. Aktivitäten werden nicht als Workout importiert.")
    workout = next(iter(messages.get("workout_mesgs", [])), None)
    raw_steps = messages.get("workout_step_mesgs")
    if workout is None or not raw_steps:
        raise InvalidWorkout("FIT-Datei enthält keine Workout-Nachricht oder keine Schritte.")
    if workout.get("sport", "cycling") not in ("cycling", "generic"):
        raise InvalidWorkout(f"Nur Rad-Workouts werden unterstützt (sport={workout['sport']}).")
    built: list[tuple[int, dict]] = []
    for index, message in enumerate(raw_steps):
        duration_type = message.get("duration_type")
        if duration_type == "repeat_until_steps_cmplt":
            first = message.get("duration_step", message.get("duration_value"))
            count = message.get("repeat_steps", message.get("target_value"))
            if first is None or count is None:
                raise InvalidWorkout(f"FIT-Schritt {index + 1}: unvollständige Wiederholung.")
            inner = [s for i, s in built if i >= first]
            if not inner or any(s["step_type"] == "repeat" for s in inner):
                raise InvalidWorkout(f"FIT-Schritt {index + 1}: verschachtelte oder leere Wiederholung wird nicht unterstützt.")
            built = [(i, s) for i, s in built if i < first]
            built.append((first, repeat(int(count), inner)))
            continue
        kind = INTENSITIES.get(str(message.get("intensity", "active")), "steady")
        target_type, value, end = _fit_target(message, index)
        if duration_type == "time":
            seconds = message.get("duration_time", message.get("duration_value", 0) / 1000)
            built.append((index, step(kind, seconds, target_type, value, end)))
        elif duration_type == "distance":
            metres = message.get("duration_distance", message.get("duration_value", 0) / 100)
            built.append((index, step(kind, None, target_type, value, end, distance_meters=metres)))
        else:
            raise InvalidWorkout(f"FIT-Schritt {index + 1}: Dauerart '{duration_type}' wird nicht unterstützt (nur Zeit, Distanz, Wiederholung).")
    name = workout.get("wkt_name") or PurePath(filename).stem
    return ImportedWorkout(str(name), "", "fit", [s for _, s in built])


PARSERS = {".zwo": parse_zwo, ".erg": parse_erg, ".mrc": parse_erg, ".fit": parse_fit_workout}


def import_workout(data: bytes, filename: str) -> ImportedWorkout:
    parser = PARSERS.get(PurePath(filename).suffix.lower())
    if parser is None:
        raise InvalidWorkout("Unterstützte Formate: ZWO, ERG, MRC und FIT-Workout (.zwo .erg .mrc .fit).")
    if len(data) > MAX_BYTES:
        raise InvalidWorkout("Datei ist größer als 2 MB.")
    workout = parser(data, filename)
    flatten(workout.steps)
    return workout
