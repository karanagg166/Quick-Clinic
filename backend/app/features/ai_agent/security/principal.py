"""Immutable principal derived from the authenticated user and database scope."""

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class PrincipalContext:
    user_id: str
    role: str
    allowed_patient_ids: frozenset[str]

    def require_patient(self, patient_id: str) -> None:
        if not self.user_id or self.role not in {"PATIENT", "DOCTOR"} or patient_id not in self.allowed_patient_ids:
            raise PermissionError("Patient scope not authorized")
