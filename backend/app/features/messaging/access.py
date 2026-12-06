"""Who may open a new doctor/patient conversation."""

from sqlalchemy import or_, select

from app.infrastructure.database import tables, utcnow


async def doctor_knows_patient(db, doctor_id, patient_id):
    """Any appointment between the two, or an active document access grant."""
    appointments, grants = tables["Appointment"], tables["MedicalAccessGrant"]
    appointment = (
        await db.execute(
            select(appointments.c.id)
            .where(appointments.c.doctorId == doctor_id, appointments.c.patientId == patient_id)
            .limit(1)
        )
    ).first()
    if appointment is not None:
        return True
    now = utcnow()
    grant = (
        await db.execute(
            select(grants.c.id)
            .where(
                grants.c.doctorId == doctor_id,
                grants.c.patientId == patient_id,
                grants.c.revokedAt.is_(None),
                grants.c.effectiveAt <= now,
                or_(grants.c.expiresAt.is_(None), grants.c.expiresAt > now),
            )
            .limit(1)
        )
    ).first()
    return grant is not None
