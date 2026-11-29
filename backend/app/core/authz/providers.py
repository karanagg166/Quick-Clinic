"""Relation providers derive relationships directly from the clinical source tables.

Nothing here writes tuples: each relation is a read-only view over the table that
owns the fact, so authorization cannot drift from the data it protects.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

from sqlalchemy import distinct, literal, or_, select

from app.infrastructure.database import tables, utcnow
from .context import PLATFORM_ID, AuthzContext, SubjectRef

ELIGIBLE_CARE_STATUSES = ("CONFIRMED", "COMPLETED")


class RelationProvider:
    resource_type: str
    relation: str

    async def has(self, ctx: AuthzContext, resource_id: str, subject: SubjectRef) -> bool:
        raise NotImplementedError

    async def subjects(self, ctx: AuthzContext, resource_id: str, limit: int) -> list[SubjectRef]:
        raise NotImplementedError

    async def resources(self, ctx: AuthzContext, subject: SubjectRef, limit: int) -> list[str]:
        raise NotImplementedError


@dataclass
class JoinProvider(RelationProvider):
    """``resource_column = :resource AND subject_column = :subject`` over a join."""

    resource_type: str
    relation: str
    subject_type: str
    source: Callable[[], object]
    resource_column: Callable[[], object]
    subject_column: Callable[[], object]
    conditions: Callable[[], tuple] = field(default=lambda: ())

    def _accepts(self, subject: SubjectRef) -> bool:
        return subject.type == self.subject_type and subject.relation is None

    async def has(self, ctx, resource_id, subject):
        if not self._accepts(subject):
            return False
        query = (
            select(literal(1))
            .select_from(self.source())
            .where(self.resource_column() == resource_id, self.subject_column() == subject.id, *self.conditions())
            .limit(1)
        )
        return (await ctx.db.execute(query)).first() is not None

    async def subjects(self, ctx, resource_id, limit):
        column = self.subject_column()
        query = (
            select(distinct(column))
            .select_from(self.source())
            .where(self.resource_column() == resource_id, column.is_not(None), *self.conditions())
            .order_by(column)
            .limit(limit + 1)
        )
        return [SubjectRef(self.subject_type, value) for value in (await ctx.db.execute(query)).scalars()]

    async def resources(self, ctx, subject, limit):
        if not self._accepts(subject):
            return []
        column = self.resource_column()
        query = (
            select(distinct(column))
            .select_from(self.source())
            .where(self.subject_column() == subject.id, *self.conditions())
            .order_by(column)
            .limit(limit + 1)
        )
        return list((await ctx.db.execute(query)).scalars())


@dataclass
class PlatformLinkProvider(RelationProvider):
    """Every object of ``resource_type`` belongs to the single clinic platform."""

    resource_type: str
    table: str
    relation: str = "platform"

    async def has(self, ctx, resource_id, subject):
        return subject == SubjectRef("platform", PLATFORM_ID)

    async def subjects(self, ctx, resource_id, limit):
        return [SubjectRef("platform", PLATFORM_ID)]

    async def resources(self, ctx, subject, limit):
        if subject != SubjectRef("platform", PLATFORM_ID):
            return []
        table = tables[self.table]
        query = select(table.c.id).order_by(table.c.id).limit(limit + 1)
        return list((await ctx.db.execute(query)).scalars())


@dataclass
class PlatformRoleProvider(RelationProvider):
    """``platform:clinic#<role>@user:<id>`` from "User".role and "User".isActive."""

    relation: str
    role: str | None = None
    resource_type: str = "platform"

    def _matches(self, role: str, active: bool) -> bool:
        if self.relation == "deactivated":
            return not active
        return active and role == self.role

    async def _user(self, ctx, user_id):
        key = ("user-row", user_id)
        if key not in ctx.scratch:
            users = tables["User"]
            row = (
                await ctx.db.execute(select(users.c.role, users.c.isActive).where(users.c.id == user_id))
            ).first()
            ctx.scratch[key] = (row[0], row[1] is True) if row else None
        return ctx.scratch[key]

    def _filter(self):
        users = tables["User"]
        if self.relation == "deactivated":
            return (users.c.isActive.is_not(True),)
        return (users.c.role == self.role, users.c.isActive.is_(True))

    async def has(self, ctx, resource_id, subject):
        if resource_id != PLATFORM_ID or subject.type != "user" or subject.relation:
            return False
        row = await self._user(ctx, subject.id)
        return row is not None and self._matches(*row)

    async def subjects(self, ctx, resource_id, limit):
        if resource_id != PLATFORM_ID:
            return []
        users = tables["User"]
        query = select(users.c.id).where(*self._filter()).order_by(users.c.id).limit(limit + 1)
        return [SubjectRef("user", value) for value in (await ctx.db.execute(query)).scalars()]

    async def resources(self, ctx, subject, limit):
        return [PLATFORM_ID] if await self.has(ctx, PLATFORM_ID, subject) else []


def _t(name):
    return tables[name]


def _care_source():
    return _t("Appointment").join(_t("Doctor"), _t("Doctor").c.id == _t("Appointment").c.doctorId)


def _active_grant():
    grants, now = _t("MedicalAccessGrant"), utcnow()
    return (
        grants.c.revokedAt.is_(None),
        grants.c.effectiveAt <= now,
        or_(grants.c.expiresAt.is_(None), grants.c.expiresAt > now),
    )


def default_providers() -> dict[tuple[str, str], RelationProvider]:
    appointment, doctor, patient = _t("Appointment"), _t("Doctor"), _t("Patient")
    providers: list[RelationProvider] = [
        PlatformRoleProvider("administrator", "ADMIN"),
        PlatformRoleProvider("doctor", "DOCTOR"),
        PlatformRoleProvider("patient", "PATIENT"),
        PlatformRoleProvider("deactivated"),
        PlatformLinkProvider("patient", "Patient"),
        PlatformLinkProvider("medical_document", "MedicalDocument"),
        PlatformLinkProvider("chat_room", "DoctorPatientRelation"),
        PlatformLinkProvider("appointment", "Appointment"),
        JoinProvider("patient", "self", "user", lambda: patient, lambda: patient.c.id, lambda: patient.c.userId),
        JoinProvider(
            "patient", "care_doctor", "user", _care_source,
            lambda: appointment.c.patientId, lambda: doctor.c.userId,
            lambda: (appointment.c.status.in_(ELIGIBLE_CARE_STATUSES),),
        ),
        JoinProvider(
            "medical_document", "owner", "patient", lambda: _t("MedicalDocument"),
            lambda: _t("MedicalDocument").c.id, lambda: _t("MedicalDocument").c.patientId,
        ),
        JoinProvider(
            "medical_document", "consented_doctor", "user",
            lambda: _t("MedicalAccessGrant").join(doctor, doctor.c.id == _t("MedicalAccessGrant").c.doctorId),
            lambda: _t("MedicalAccessGrant").c.documentId, lambda: doctor.c.userId, _active_grant,
        ),
        JoinProvider(
            "chat_room", "doctor", "user", lambda: _t("DoctorPatientRelation"),
            lambda: _t("DoctorPatientRelation").c.id, lambda: _t("DoctorPatientRelation").c.doctorsUserId,
        ),
        JoinProvider(
            "chat_room", "patient", "user", lambda: _t("DoctorPatientRelation"),
            lambda: _t("DoctorPatientRelation").c.id, lambda: _t("DoctorPatientRelation").c.patientsUserId,
        ),
        JoinProvider(
            "appointment", "doctor", "user", _care_source, lambda: appointment.c.id, lambda: doctor.c.userId
        ),
        JoinProvider(
            "appointment", "patient", "user",
            lambda: appointment.join(patient, patient.c.id == appointment.c.patientId),
            lambda: appointment.c.id, lambda: patient.c.userId,
        ),
    ]
    return {(provider.resource_type, provider.relation): provider for provider in providers}
