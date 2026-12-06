"""Doctor ownership and presentation queries against existing database mappings."""

from fastapi import HTTPException
from sqlalchemy import select
from app.infrastructure.database import tables

(
    doctors_table,
    users_table,
    locations_table,
    qualifications_table,
    appointments_table,
    slots_table,
    patients_table,
    ratings_table,
    comments_table,
    withdrawals_table,
    bank_accounts_table,
) = (
    tables[n]
    for n in (
        "Doctor",
        "User",
        "Location",
        "DoctorQualification",
        "Appointment",
        "Slot",
        "Patient",
        "Rating",
        "Comment",
        "Withdrawal",
        "BankAccount",
    )
)


async def owned_doctor(db, doctor_id, user, lock=False):
    stmt = select(doctors_table).where(doctors_table.c.id == doctor_id)
    if lock:
        stmt = stmt.with_for_update()
    doctor = (await db.execute(stmt)).mappings().first()
    if not doctor:
        raise HTTPException(404, "Doctor not found")
    if user["role"] != "ADMIN" and (user["role"] != "DOCTOR" or doctor["userId"] != user["id"]):
        raise HTTPException(403, "Forbidden")
    return dict(doctor)


USER_VIEW_FIELDS = ("name", "gender", "age", "email", "profileImageUrl")


async def doctor_views(db, rows):
    """Present many doctors with two queries total instead of three per doctor."""
    rows = list(rows)
    if not rows:
        return []
    people = {
        person["id"]: person
        for person in (
            await db.execute(
                select(
                    users_table.c.id,
                    *(users_table.c[k] for k in USER_VIEW_FIELDS),
                    locations_table.c.city,
                    locations_table.c.state,
                )
                .select_from(
                    users_table.outerjoin(locations_table, locations_table.c.pincode == users_table.c.pinCode)
                )
                .where(users_table.c.id.in_({row["userId"] for row in rows}))
            )
        ).mappings()
    }
    qualifications: dict[str, list[str]] = {}
    for doctor_id, qualification in (
        await db.execute(
            select(qualifications_table.c.doctorId, qualifications_table.c.qualification).where(
                qualifications_table.c.doctorId.in_({row["id"] for row in rows})
            )
        )
    ).all():
        qualifications.setdefault(doctor_id, []).append(qualification)
    views = []
    for row in rows:
        person = people[row["userId"]]
        views.append(
            {
                **{
                    k: row[k]
                    for k in ("id", "userId", "specialty", "experience", "fees", "doctorBio", "latitude", "longitude")
                },
                **{k: person[k] for k in USER_VIEW_FIELDS},
                "qualifications": qualifications.get(row["id"], []),
                "city": person["city"],
                "state": person["state"],
            }
        )
    return views


async def doctor_view(db, row):
    return (await doctor_views(db, [row]))[0]
