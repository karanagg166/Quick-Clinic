"""Doctor earnings and atomic withdrawal reservations, with paise accounting."""

import hashlib
from fastapi import HTTPException
from sqlalchemy import func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncConnection
from app.core.clock import (
    clinic_datetime_to_utc,
    clinic_day_bounds_utc,
    clinic_zone,
    parse_datetime,
    to_clinic_time,
    today_clinic,
)
from app.infrastructure.database import new_id, tables, utcnow
from .repository import (
    doctors_table,
    users_table,
    appointments_table,
    patients_table,
    slots_table,
    withdrawals_table,
    bank_accounts_table,
    owned_doctor,
)


async def get_balance(doctor_id: str, user, db: AsyncConnection):
    doctor = await owned_doctor(db, doctor_id, user)
    return {"balance": doctor["balance"], "balanceInRupees": doctor["balance"] / 100, "fees": doctor["fees"]}


async def list_earnings(doctor_id: str, filters, user, db: AsyncConnection):
    doctor = await owned_doctor(db, doctor_id, user)
    payment_table = tables["Payment"]
    stmt = (
        select(
            appointments_table.c.id,
            slots_table.c.startTime,
            users_table.c.name,
            func.coalesce(payment_table.c.amount / 100, doctor["fees"]).label("earned_amount"),
        )
        .join(slots_table, appointments_table.c.slotId == slots_table.c.id)
        .join(patients_table, appointments_table.c.patientId == patients_table.c.id)
        .join(users_table, patients_table.c.userId == users_table.c.id)
        .outerjoin(payment_table, appointments_table.c.paymentId == payment_table.c.id)
        .where(appointments_table.c.doctorId == doctor_id, appointments_table.c.status == "COMPLETED")
    )
    for key, comparison in (("startDate", "ge"), ("endDate", "le")):
        if filters.get(key):
            raw_date = filters[key]
            if "T" in raw_date:
                value = parse_datetime(raw_date, default_tz=clinic_zone(), naive=True)
            else:
                time_str = filters.get(
                    "startTime" if key == "startDate" else "endTime",
                    "00:00:00" if key == "startDate" else "23:59:59",
                )
                if comparison == "le" and "endTime" not in filters and time_str in ("23:59", "23:59:59"):
                    _, end_exclusive = clinic_day_bounds_utc(raw_date, naive=True)
                    stmt = stmt.where(slots_table.c.startTime < end_exclusive)
                    continue
                value = clinic_datetime_to_utc(raw_date, time_str, naive=True)
            stmt = stmt.where(
                slots_table.c.startTime >= value if comparison == "ge" else slots_table.c.startTime <= value
            )
    rows = (await db.execute(stmt.order_by(slots_table.c.startTime.desc()))).mappings().all()
    items = [
        {
            "id": r["id"],
            "earned": int(r["earned_amount"]),
            "patientName": r["name"],
            "appointmentDateTime": r["startTime"],
        }
        for r in rows
    ]
    total = sum(item["earned"] for item in items)
    return {"total": total, "count": len(items), "earnings": items}


async def get_doctor_statistics(doctor_id: str, user, db: AsyncConnection):
    doctor = await owned_doctor(db, doctor_id, user)
    clinic_today = today_clinic()
    today_start_utc, today_end_utc = clinic_day_bounds_utc(clinic_today, naive=True)
    stmt = (
        select(appointments_table.c.status, slots_table.c.startTime)
        .join(slots_table, appointments_table.c.slotId == slots_table.c.id)
        .where(appointments_table.c.doctorId == doctor_id)
    )
    rows = (await db.execute(stmt)).mappings().all()
    relation = tables["DoctorPatientRelation"]
    count = (
        await db.execute(
            select(func.count()).select_from(relation).where(relation.c.doctorsUserId == doctor["userId"])
        )
    ).scalar()
    return {
        "todayAppointments": sum(
            (
                r["status"] in ("PENDING", "CONFIRMED")
                and today_start_utc <= r["startTime"] < today_end_utc
                for r in rows
            )
        ),
        "activePatients": count,
        "pendingConsults": sum((r["status"] == "PENDING" for r in rows)),
        "monthlyEarnings": doctor["fees"]
        * sum(
            (
                r["status"] == "COMPLETED"
                and (local_dt := to_clinic_time(r["startTime"])).year == clinic_today.year
                and local_dt.month == clinic_today.month
                for r in rows
            )
        ),
    }


async def list_withdrawals(doctor_id: str, user, db: AsyncConnection):
    doctor = await owned_doctor(db, doctor_id, user)
    bank = (
        (
            await db.execute(
                select(bank_accounts_table).where(bank_accounts_table.c.userId == doctor["userId"])
            )
        )
        .mappings()
        .first()
    )
    rows = (
        (
            await db.execute(
                select(withdrawals_table)
                .where(withdrawals_table.c.doctorId == doctor_id)
                .order_by(withdrawals_table.c.createdAt.desc())
            )
        )
        .mappings()
        .all()
    )
    fields = {k: bank[k] if bank else "N/A" for k in ("bankIFSC", "bankAccountHolderName", "bankName")}
    fields["bankAccountNumber"] = "********" + bank["bankAccountNumber"][-4:] if bank else "N/A"
    return [{**dict(row), **fields, "amountInRupees": row["amount"] / 100} for row in rows]


async def request_withdrawal(doctor_id: str, body, user, db: AsyncConnection):
    doctor = await owned_doctor(db, doctor_id, user, lock=True)
    if not isinstance(body, dict):
        raise HTTPException(400, "Request body must be a JSON object")
    idempotency_key = body.get("idempotencyKey")
    if idempotency_key is not None and (
        not isinstance(idempotency_key, str) or not 1 <= len(idempotency_key.strip()) <= 128
    ):
        # A non-string key used to be ignored silently, so retries created duplicate withdrawals.
        raise HTTPException(400, "idempotencyKey must be a non-empty string of at most 128 characters")
    amount = body.get("amount")
    if isinstance(amount, bool) or not isinstance(amount, int) or amount < 100:
        raise HTTPException(400, "Minimum withdrawal amount is ₹100 (integer rupees)")
    bank = (
        (
            await db.execute(
                select(bank_accounts_table).where(bank_accounts_table.c.userId == doctor["userId"])
            )
        )
        .mappings()
        .first()
    )
    if not bank:
        raise HTTPException(400, "Bank details not set. Please add bank details first.")

    withdrawal_id = (
        "w_" + hashlib.sha256(f"{doctor_id}:{idempotency_key}".encode()).hexdigest()[:24]
        if idempotency_key
        else new_id()
    )
    if idempotency_key:
        existing = (
            await db.execute(
                select(withdrawals_table).where(
                    withdrawals_table.c.id == withdrawal_id,
                    withdrawals_table.c.doctorId == doctor_id,
                )
            )
        ).mappings().first()
        if existing:
            return {
                "message": "Withdrawal request already processed",
                "withdrawal": {
                    **dict(existing),
                    "amountInRupees": existing["amount"] / 100,
                    "bankAccountNumber": "********" + bank["bankAccountNumber"][-4:],
                    **{k: bank[k] for k in ("bankIFSC", "bankAccountHolderName", "bankName")},
                },
            }

    result = await db.execute(
        update(doctors_table)
        .where(doctors_table.c.id == doctor_id, doctors_table.c.balance >= amount * 100)
        .values(balance=doctors_table.c.balance - amount * 100, updatedAt=utcnow())
    )
    if not result.rowcount:
        raise HTTPException(400, "Insufficient balance")
    await db.execute(
        insert(withdrawals_table).values(
            id=withdrawal_id, doctorId=doctor_id, amount=amount * 100, currency="INR", status="PENDING"
        )
    )
    row = dict(
        (await db.execute(select(withdrawals_table).where(withdrawals_table.c.id == withdrawal_id)))
        .mappings()
        .one()
    )
    return {
        "message": "Withdrawal request created successfully",
        "withdrawal": {
            **row,
            "amountInRupees": amount,
            "bankAccountNumber": "********" + bank["bankAccountNumber"][-4:],
            **{k: bank[k] for k in ("bankIFSC", "bankAccountHolderName", "bankName")},
        },
    }
