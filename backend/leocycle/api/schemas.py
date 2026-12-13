from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Profile(Strict):
    weight_kg: float = Field(ge=30, le=250)
    bike_weight_kg: float = Field(ge=4, le=40)
    ftp_watts: int | None = Field(default=None, ge=50, le=600)
    max_hr: int | None = Field(default=None, ge=100, le=230)
    preferred_camera: Literal["first", "third"] = "third"
    units: Literal["metric", "imperial"] = "metric"
    rolling_profile: Literal["asphalt", "rough_asphalt", "gravel"] = "asphalt"
    aero_profile: Literal["drops", "hoods", "upright"] = "hoods"
    max_speed_kmh: float = Field(default=80, ge=30, le=120)
    graphics_quality: Literal["auto", "low", "balanced", "high"] = "auto"
    gamification: bool = False


class Language(Strict):
    language: Literal["en", "de"]


class Camera(Strict):
    preferred_camera: Literal["first", "third"]


class Scan(Strict):
    seconds: float = Field(default=6, ge=1, le=20)


class Connect(Strict):
    device_id: str = Field(min_length=1, max_length=100)
    kind: Literal["trainer", "power_meter", "heart_rate"]


class Disconnect(Strict):
    kind: Literal["trainer", "power_meter", "heart_rate"]
    forget: bool = False


class WorkoutIn(Strict):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    steps: list[dict]


class StartRide(Strict):
    route_id: str = Field(max_length=40)
    start_m: float = Field(default=0, ge=0)
    workout_id: str | None = Field(default=None, max_length=60)
    erg: bool = False


class Recover(Strict):
    action: Literal["resume", "save", "discard"]


class GarminLogin(Strict):
    email: str = Field(min_length=3, max_length=200)
    password: str = Field(min_length=1, max_length=200)


class GarminCode(Strict):
    code: str = Field(min_length=4, max_length=12)


class GarminSettings(Strict):
    auto_upload: bool


class SimRider(Strict):
    power: float = Field(ge=0, le=1500)


class SimDrop(Strict):
    kind: Literal["trainer", "power_meter", "heart_rate"]
