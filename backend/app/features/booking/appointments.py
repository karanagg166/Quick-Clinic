"""Authorized appointment queries and transactional lifecycle changes."""

from collections.abc import Mapping

from fastapi import HTTPException
from sqlalchemy import select, update

from app.core import authz
from app.core.clock import (
    clinic_datetime_to_utc,
    clinic_day_bounds_utc,
    clinic_zone,
    parse_date,
    parse_datetime,
)
from app.infrastructure.agent_cache import invalidate_private_answers
from app.infrastructure.database import tables, utcnow
from app.features.payments.refunds import enqueue_refund
from .service import (
    CLEAR_HOLD,
    TRANSITIONS,
    appointment_detail,
    as_utc_datetime,
    fetch_record,
    persist_side_effects,
)


async def require_profile_owner(db, user, model, owner_id):
    table = tables[model]
    row = await fetch_record(db, table, table.c.id == owner_id)
    if not row:
        raise HTTPException(404, f"{model} not found")
    if user["role"] != "ADMIN" and (user["role"] != model.upper() or row["userId"] != user["id"]):
        raise HTTPException(403, "Forbidden")
    return row


async def list_appointments(db, filters: Mapping[str, str], model, owner_id):
    appointment_table, slot_table, doctor_table, patient_table, user_table, location_table = (
        tables[n] for n in ("Appointment", "Slot", "Doctor", "Patient", "User", "Location")
    )
    doctor_view = model == "Doctor"
    participant_table = patient_table if doctor_view else doctor_table
    # One joined query (no per-row detail loads): the listing needs only these columns.
    columns = [
        appointment_table.c.id,
        appointment_table.c.status,
        appointment_table.c.paymentMethod,
        slot_table.c.date.label("_slot_date"),
        slot_table.c.startTime.label("_slot_start"),
        user_table.c.name.label("_name"),
        user_table.c.email.label("_email"),
        user_table.c.gender.label("_gender"),
        user_table.c.age.label("_age"),
        location_table.c.city.label("_city"),
        location_table.c.state.label("_state"),
    ]
    if not doctor_view:
        columns += [doctor_table.c.fees.label("_fees"), doctor_table.c.specialty.label("_specialty")]
    query = (
        select(*columns)
        .select_from(appointment_table)
        .join(slot_table, slot_table.c.id == appointment_table.c.slotId)
        .join(
            participant_table,
            participant_table.c.id
            == (appointment_table.c.patientId if doctor_view else appointment_table.c.doctorId),
        )
        .join(user_table, user_table.c.id == participant_table.c.userId)
        .outerjoin(location_table, location_table.c.pincode == user_table.c.pinCode)
        .where((appointment_table.c.doctorId if doctor_view else appointment_table.c.patientId) == owner_id)
    )
    query_filters = filters
    for key in ("status", "paymentMethod"):
        if query_filters.get(key):
            query = query.where(appointment_table.c[key] == query_filters[key])
    for key, column in (
        ("patientName" if doctor_view else "doctorName", user_table.c.name),
        ("patientEmail", user_table.c.email),
        ("city", location_table.c.city),
    ):
        if query_filters.get(key):
            query = query.where(column.ilike(f"%{query_filters[key]}%"))
    if doctor_view:
        if query_filters.get("gender"):
            query = query.where(user_table.c.gender == query_filters["gender"])
        if query_filters.get("age"):
            try:
                query = query.where(user_table.c.age == int(query_filters["age"]))
            except ValueError:
                raise HTTPException(400, "Invalid age") from None
    else:
        if query_filters.get("specialty"):
            query = query.where(doctor_table.c.specialty == query_filters["specialty"])
        if query_filters.get("fees"):
            try:
                query = query.where(doctor_table.c.fees == int(query_filters["fees"]))
            except ValueError:
                raise HTTPException(400, "Invalid fees") from None
    if query_filters.get("date"):
        date_raw = query_filters["date"]
        target_day = parse_date(date_raw[:10] if "T" in date_raw else date_raw)
        query = query.where(slot_table.c.date == target_day)
    if query_filters.get("startDate"):
        start_raw = query_filters["startDate"]
        if "T" in start_raw:
            start_bound = parse_datetime(start_raw, default_tz=clinic_zone(), naive=True)
        else:
            start_time_raw = query_filters.get("startTime", "00:00:00")
            start_bound = clinic_datetime_to_utc(start_raw, start_time_raw, naive=True)
        query = query.where(slot_table.c.startTime >= start_bound)
    if query_filters.get("endDate"):
        end_raw = query_filters["endDate"]
        if "T" in end_raw:
            end_bound = parse_datetime(end_raw, default_tz=clinic_zone(), naive=True)
            query = query.where(slot_table.c.endTime <= end_bound)
        else:
            end_time_raw = query_filters.get("endTime")
            if not end_time_raw or end_time_raw in ("23:59", "23:59:59"):
                _, end_exclusive = clinic_day_bounds_utc(end_raw, naive=True)
                query = query.where(
                    slot_table.c.startTime < end_exclusive,
                    slot_table.c.endTime <= end_exclusive,
                )
            else:
                end_bound = clinic_datetime_to_utc(end_raw, end_time_raw, naive=True)
                query = query.where(slot_table.c.endTime <= end_bound)
    rows = (
        await db.execute(
            query.order_by(slot_table.c.startTime.asc() if doctor_view else slot_table.c.startTime.desc())
        )
    ).mappings()
    result = []
    for row in rows:
        item = dict(
            id=row["id"],
            status=row["status"],
            appointmentDate=row["_slot_date"],
            appointmentTime=row["_slot_start"],
            city=row["_city"] if row["_city"] is not None else "N/A",
        )
        if doctor_view:
            item.update(
                patientName=row["_name"],
                patientString=row["_email"],
                gender=row["_gender"],
                age=row["_age"],
                paymentMethod=row["paymentMethod"],
            )
        else:
            item.update(
                doctorName=row["_name"],
                doctorEmail=row["_email"],
                state=row["_state"] if row["_state"] is not None else "N/A",
                fees=row["_fees"],
                specialty=row["_specialty"],
            )
        result.append(item)
    return result


async def get_authorized_appointment(db, user, model, owner_id, appointment_id, *, write=False):
    appointment_table = tables["Appointment"]
    appointment = await fetch_record(
        db,
        appointment_table,
        appointment_table.c.id == appointment_id,
        appointment_table.c[f"{model.lower()}Id"] == owner_id,
        lock=write,
    )
    if not appointment:
        raise HTTPException(404, "Appointment not found")
    detail = await appointment_detail(db, appointment)
    seeds = [
        ("appointment", appointment["id"], role, [authz.user(detail[role]["userId"])])
        for role in ("doctor", "patient")
    ]
    if not await authz.allowed(db, user, "view", "appointment", appointment["id"], seeds=seeds):
        raise HTTPException(403, "Forbidden")
    if write:
        await require_profile_owner(db, user, model, owner_id)
    return appointment, detail


async def visit_has_started(db, appointment, now=None):
    slot = await fetch_record(db, tables["Slot"], tables["Slot"].c.id == appointment["slotId"])
    return bool(slot) and as_utc_datetime(slot["startTime"]) <= as_utc_datetime(now or utcnow())


async def cancel_as_patient(db, appointment):
    """Patients may cancel (and be refunded) only before the visit starts."""
    status = appointment["status"]
    if status not in ("PENDING", "CONFIRMED", "CANCELLED"):
        raise HTTPException(400, f"Cannot cancel appointment with status: {status}")
    if status != "CANCELLED" and await visit_has_started(db, appointment):
        raise HTTPException(400, "Appointments cannot be cancelled after their start time")
    return await change_status(db, appointment, "CANCELLED")


async def change_status(db, appointment, status):
    appointment_table = tables["Appointment"]
    appointment = await fetch_record(
        db,
        appointment_table,
        appointment_table.c.id == appointment["id"],
        lock=True,
    )
    if appointment is None:
        raise HTTPException(404, "Appointment not found")
    current_status = appointment["status"]
    if status == current_status:
        return appointment
    if status not in TRANSITIONS.get(current_status, set()):
        raise HTTPException(400, f"Cannot transition appointment from {current_status} to {status}")
    appointment_table, slot_table, doctor_table, payment_table = (
        tables[n] for n in ("Appointment", "Slot", "Doctor", "Payment")
    )
    now = utcnow()
    if status in ("COMPLETED", "NO_SHOW") and not await visit_has_started(db, appointment, now):
        # Completing early would credit Doctor.balance before the visit and block the
        # patient's cancellation refund; NO_SHOW cannot be known before the start time.
        raise HTTPException(400, f"Cannot mark an appointment {status} before it starts")
    await db.execute(
        update(appointment_table)
        .where(appointment_table.c.id == appointment["id"], appointment_table.c.status == current_status)
        .values(status=status, updatedAt=now)
    )
    await invalidate_private_answers(db, patient_id=appointment["patientId"], doctor_id=appointment["doctorId"])
    slot_status = {
        "CANCELLED": "AVAILABLE",
        "EXPIRED": "AVAILABLE",
        "COMPLETED": "UNAVAILABLE",
        "NO_SHOW": "UNAVAILABLE",
        "CONFIRMED": "BOOKED",
    }.get(status)
    if slot_status:
        await db.execute(
            update(slot_table)
            .where(slot_table.c.id == appointment["slotId"])
            .values(status=slot_status, updatedAt=now, **CLEAR_HOLD)
        )
    payment = (
        await fetch_record(db, payment_table, payment_table.c.id == appointment.get("paymentId"), lock=True)
        if appointment.get("paymentId")
        else None
    )
    if not payment and appointment.get("transactionId"):
        payment = await fetch_record(
            db, payment_table, payment_table.c.razorpayPaymentId == appointment["transactionId"], lock=True
        )
    if appointment["paymentMethod"] == "ONLINE" and payment:
        if status == "CANCELLED":
            await enqueue_refund(db, payment, "Appointment cancelled")
        elif status == "COMPLETED" and payment["status"] == "SUCCESS":
            # Credit the immutable captured amount, once, inside the appointment lock.
            await db.execute(
                update(doctor_table)
                .where(doctor_table.c.id == appointment["doctorId"])
                .values(balance=doctor_table.c.balance + payment["amount"], updatedAt=now)
            )
    appointment = dict(appointment, status=status, updatedAt=now)
    await persist_side_effects(db, appointment, status)
    return appointment
