from __future__ import annotations

from dataclasses import asdict

from .model import Segment, total_duration


class WorkoutExecutor:
    def __init__(self, workout_id: str, name: str, segments: list[Segment], ftp: float) -> None:
        self.workout_id = workout_id
        self.name = name
        self.segments = segments
        self.ftp = ftp
        self.index = 0
        self.in_step_seconds = 0.0
        self.in_step_meters = 0.0
        self.elapsed = 0.0

    @property
    def finished(self) -> bool:
        return self.index >= len(self.segments)

    @property
    def current(self) -> Segment | None:
        return None if self.finished else self.segments[self.index]

    def _fraction(self) -> float:
        segment = self.current
        if segment is None:
            return 1.0
        if segment.duration_seconds:
            return self.in_step_seconds / segment.duration_seconds
        assert segment.distance_meters
        return self.in_step_meters / segment.distance_meters

    def advance(self, seconds: float, meters: float) -> None:
        if self.finished:
            return
        self.elapsed += seconds
        self.in_step_seconds += seconds
        self.in_step_meters += meters
        while (segment := self.current) is not None and self._fraction() >= 1 - 1e-9:
            self.in_step_seconds = max(self.in_step_seconds - (segment.duration_seconds or self.in_step_seconds), 0.0)
            self.in_step_meters = 0.0
            self.index += 1

    def target_watts(self) -> float | None:
        segment = self.current
        return None if segment is None else segment.target_watts(self._fraction(), self.ftp)

    def _describe(self, segment: Segment) -> dict:
        return {**asdict(segment), "target_watts": segment.target_watts(0.0, self.ftp)}

    def snapshot(self) -> dict:
        segment = self.current
        total = total_duration(self.segments)
        upcoming = self.segments[self.index + 1] if self.index + 1 < len(self.segments) else None
        if total:
            progress = min(self.elapsed / total, 1.0)
        else:
            progress = (self.index + min(self._fraction(), 1.0)) / len(self.segments)
        return {
            "workout_id": self.workout_id,
            "name": self.name,
            "finished": self.finished,
            "index": min(self.index, len(self.segments) - 1),
            "count": len(self.segments),
            "step": None if segment is None else self._describe(segment),
            "next_step": None if upcoming is None else self._describe(upcoming),
            "target_watts": self.target_watts(),
            "remaining_seconds": None if segment is None or not segment.duration_seconds else segment.duration_seconds - self.in_step_seconds,
            "remaining_meters": None if segment is None or not segment.distance_meters else segment.distance_meters - self.in_step_meters,
            "progress": 1.0 if self.finished else progress,
        }
