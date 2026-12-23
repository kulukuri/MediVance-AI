from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field


class LiveScoreRequest(BaseModel):
    record: dict[str, Any]


class LoginRequest(BaseModel):
    username: str | None = None
    email: str | None = None
    password: str = ""
    role: str | None = None


class SupabaseExchangeRequest(BaseModel):
    access_token: str = Field(..., min_length=10)
    role: str | None = None


class DoctorRegisterRequest(BaseModel):
    username: str = Field(..., min_length=2)
    email: str | None = None
    password: str = Field(..., min_length=8)
    full_name: str = Field(..., min_length=2)
    registration_number: str = Field(..., min_length=2)
    specialization: str = Field(..., min_length=2)
    hospital_affiliation: str | None = None


class RefreshRequest(BaseModel):
    refresh_token: str = Field(..., min_length=1)


class LabInputItem(BaseModel):
    test_code: str = Field(..., min_length=1)
    test_name: str | None = None
    value: float | str
    unit: str | None = None


class PatientLabCreatePayload(BaseModel):
    test_name: str = Field(..., min_length=1)
    value_numeric: float
    unit: str | None = None
    mrd_no: str | None = None


class CreatePatientPayload(BaseModel):
    mrd_no: str | None = None
    full_name: str | None = None
    email: str | None = None
    password: str | None = None
    role: str = "patient"
    age: int | float | str | None = None
    sex: str | None = None
    residence_type: str | None = None
    preferred_language: str | None = "en"
    consent_clinical_monitoring: bool = True


class PatientRegisterPayload(BaseModel):
    mrd_no: str | None = None
    full_name: str = Field(..., min_length=1)
    email: str | None = None
    password: str | None = None
    role: str = "patient"
    age: int | float | str | None = None
    sex: str | None = None
    residence_type: str | None = None
    preferred_language: str | None = "en"
    consent_clinical_monitoring: bool = True


class EncounterAndLabsPayload(BaseModel):
    encounter_id: str | None = None
    admission_date: str | None = None
    discharge_date: str | None = None
    outcome: str = "ACTIVE"
    age: int | float | str | None = None
    sex: str | None = None
    residence_type: str | None = None
    systolic_bp_mmhg: int | float | str | None = None
    diastolic_bp_mmhg: int | float | str | None = None
    heart_rate_bpm: int | float | str | None = None
    spo2_pct: int | float | str | None = None
    labs: list[LabInputItem] = Field(default_factory=list)


class VerifyProfilePayload(BaseModel):
    systolic_bp_mmhg: float | None = None
    diastolic_bp_mmhg: float | None = None
    heart_rate_bpm: float | None = None
    spo2_pct: float | None = None
    weight_kg: float | None = None
    height_cm: float | None = None
    mark_doctor_verified: bool = True


class WhatIfPayload(BaseModel):
    model_name: str | None = None
    overrides: dict[str, Any] = Field(default_factory=dict)


class CarePlanPayload(BaseModel):
    clinical_notes: str = Field(..., min_length=1)
    follow_up_instructions: str | None = None
    requested_tests: list[str] = Field(default_factory=list)


class MedicationPayload(BaseModel):
    name: str = Field(..., min_length=1)
    dosage: str = Field(..., min_length=1)
    schedule_time: str = Field(..., min_length=1)


class MedicationLogPayload(BaseModel):
    status: str = Field(..., pattern="^(taken|missed|skipped)$")


class TriageOverridePayload(BaseModel):
    priority_level: str = Field(..., min_length=1)
    override_reason: str = Field(..., min_length=3)


class AppointmentCreatePayload(BaseModel):
    doctor_id: str | None = None
    doctor_name: str | None = None
    consultation_type: str | None = "Follow-up Consultation"
    scheduled_at: str | None = None
    reason: str | None = None
    mrd_no: str | None = None


class AppointmentUpdatePayload(BaseModel):
    status: str | None = None
    scheduled_at: str | None = None
    reason: str | None = None


class ConsentPayload(BaseModel):
    consent_type: str = Field(..., min_length=1)
    granted: bool


class MessageCreatePayload(BaseModel):
    recipient_user_id: str = Field(..., min_length=1)
    content: str = Field(..., min_length=1, max_length=2000)


class DeletePatientPayload(BaseModel):
    reason: str | None = None
