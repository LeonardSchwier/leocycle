from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, cast

from garmin_fit_sdk import Decoder, Encoder, Profile, Stream

from ..i18n import tr
from ..models import LeocycleError

MESG = Profile["mesg_num"]
FORBIDDEN_FIELDS = ("position_lat", "position_long", "start_position_lat", "start_position_long", "end_position_lat", "end_position_long")


class FitError(LeocycleError):
    code = "fit_error"
    status = 500


def _when(timestamp: float) -> datetime:
    return datetime.fromtimestamp(int(timestamp), UTC)


def _present(values: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in values.items() if value is not None}


def _rounded(value: float | None) -> int | None:
    return None if value is None else int(round(value))


def _summary(records: list[dict], start: float, end: float, timer: float, distance: float) -> dict:
    def column(name: str) -> list[float]:
        return [r[name] for r in records if r.get(name) is not None]

    power, heart, cadence, speed = column("power"), column("heart_rate"), [c for c in column("cadence") if c], column("virtual_speed")
    climbs = [b - a for a, b in zip(column("elevation"), column("elevation")[1:], strict=False)]
    return _present(
        {
            "timestamp": _when(end),
            "start_time": _when(start),
            "total_elapsed_time": max(end - start, timer),
            "total_timer_time": timer,
            "total_distance": distance,
            "total_ascent": _rounded(sum(c for c in climbs if c > 0)),
            "total_work": _rounded(sum(power)) if power else None,
            "avg_power": _rounded(sum(power) / len(power)) if power else None,
            "max_power": _rounded(max(power)) if power else None,
            "avg_heart_rate": _rounded(sum(heart) / len(heart)) if heart else None,
            "max_heart_rate": _rounded(max(heart)) if heart else None,
            "avg_cadence": _rounded(sum(cadence) / len(cadence)) if cadence else None,
            "enhanced_avg_speed": distance / timer if timer > 0 else None,
            "enhanced_max_speed": max(speed) if speed else None,
        }
    )


def _laps(records: list[dict]) -> list[list[dict]]:
    laps: list[list[dict]] = []
    marker: object = object()
    for record in records:
        if record.get("step_index") != marker or not laps:
            laps.append([])
            marker = record.get("step_index")
        laps[-1].append(record)
    return laps


def encode_activity(activity: dict, records: list[dict], events: list[dict], devices: list[str]) -> bytes:
    start = activity["started_at"]
    end = activity.get("ended_at") or (records[-1]["timestamp"] if records else start)
    timer = float(activity.get("duration_seconds") or 0)
    distance = float(activity.get("distance_meters") or 0)
    encoder = Encoder()

    def write(name: str, fields: dict) -> None:
        encoder.write_mesg({"mesg_num": MESG[name], **fields})

    write("FILE_ID", {"type": "activity", "manufacturer": "development", "product": 1, "serial_number": 1, "time_created": _when(start)})
    for index, name in enumerate(devices):
        write("DEVICE_INFO", {"timestamp": _when(start), "device_index": index, "manufacturer": "development", "product_name": name[:48]})
    write("EVENT", {"timestamp": _when(start), "event": "timer", "event_type": "start"})

    markers = [(e["timestamp"], e["kind"]) for e in events if e["kind"] in ("pause", "resume")]
    previous_second: int | None = None
    for record in records:
        while markers and markers[0][0] <= record["timestamp"]:
            stamp, kind = markers.pop(0)
            write("EVENT", {"timestamp": _when(stamp), "event": "timer", "event_type": "start" if kind == "resume" else "stop_all"})
        second = int(record["timestamp"])
        if second == previous_second:
            continue
        previous_second = second
        write(
            "RECORD",
            _present(
                {
                    "timestamp": _when(second),
                    "heart_rate": _rounded(record.get("heart_rate")),
                    "power": _rounded(record.get("power")),
                    "cadence": _rounded(record.get("cadence")),
                    "enhanced_speed": record.get("virtual_speed"),
                    "distance": record.get("virtual_distance"),
                    "enhanced_altitude": record.get("elevation"),
                    "grade": record.get("grade"),
                }
            ),
        )
    for stamp, kind in markers:
        write("EVENT", {"timestamp": _when(stamp), "event": "timer", "event_type": "start" if kind == "resume" else "stop_all"})
    write("EVENT", {"timestamp": _when(end), "event": "timer", "event_type": "stop_all"})

    laps = _laps(records) or [[]]
    lap_start, lap_distance, lap_elapsed = start, 0.0, 0.0
    for number, lap in enumerate(laps):
        last = number == len(laps) - 1
        lap_end = end if last else lap[-1]["timestamp"]
        reached = distance if last else lap[-1]["virtual_distance"]
        elapsed = timer if last else lap[-1]["elapsed"]
        write(
            "LAP",
            {
                "message_index": number,
                **_summary(lap, lap_start, lap_end, max(elapsed - lap_elapsed, 0.0), max(reached - lap_distance, 0.0)),
                "event": "lap",
                "event_type": "stop",
                "sport": "cycling",
                "sub_sport": "virtual_activity",
            },
        )
        lap_start, lap_distance, lap_elapsed = lap_end, reached, elapsed
    write(
        "SESSION",
        {
            "message_index": 0,
            **_summary(records, start, end, timer, distance),
            "sport": "cycling",
            "sub_sport": "virtual_activity",
            "first_lap_index": 0,
            "num_laps": len(laps),
            "event": "session",
            "event_type": "stop",
        },
    )
    write("ACTIVITY", {"timestamp": _when(end), "total_timer_time": timer, "num_sessions": 1, "type": "manual", "event": "activity", "event_type": "stop"})
    data = bytes(encoder.close())
    validate_activity(data)
    return data


def validate_activity(data: bytes) -> dict:
    if not Decoder(Stream.from_byte_array(bytearray(data))).check_integrity():
        raise FitError(tr("The generated FIT file is inconsistent."))
    decoded, errors = Decoder(Stream.from_byte_array(bytearray(data))).read()
    messages = cast(dict[str, list[dict[str, Any]]], decoded)
    if errors:
        raise FitError(tr("The Garmin FIT SDK reports an error: {error}", error=errors[0]))
    for required in ("file_id_mesgs", "session_mesgs", "lap_mesgs", "activity_mesgs"):
        if not messages.get(required):
            raise FitError(tr("FIT file without {name}.", name=required))
    for group in messages.values():
        for message in group:
            if any(field in message for field in FORBIDDEN_FIELDS):
                raise FitError(tr("The FIT file contains position data."))
    return messages
