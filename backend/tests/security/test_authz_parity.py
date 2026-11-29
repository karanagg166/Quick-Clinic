"""The ReBAC migration must not change any authorization decision.

Each legacy predicate below is the pre-migration implementation, kept verbatim
as an oracle. The new engine-backed functions are compared against it for every
(actor, resource) pair of a fixture matrix covering all appointment statuses,
roles, spoofed role claims, grants and chat rooms, on SQLite and PostgreSQL.
"""

from datetime import date, datetime, timedelta

import pytest
from fastapi import HTTPException
from sqlalchemy import insert, select

from app.core import authz
from app.features.booking.appointments import get_authorized_appointment
from app.features.documents import service as documents
from app.features.messaging.service import checked_relation
from app.features.patients.service import authorize_patient_access
from app.infrastructure.database import tables, utcnow

STATUSES = ("PENDING", "CONFIRMED", "COMPLETED", "CANCELLED", "NO_SHOW", "RESCHEDULED", "EXPIRED")


# ---- legacy oracles (pre-migration code) ----------------------------------------
async def legacy_authorize_patient_access(db, patient, user, allow_doctor=False):
    if user["role"] == "ADMIN" or (user["role"] == "PATIENT" and patient["userId"] == user["id"]):
        return
    if allow_doctor and user["role"] == "DOCTOR":
        doctor, appointment = tables["Doctor"], tables["Appointment"]
        allowed = (
            await db.execute(
                select(appointment.c.id)
                .select_from(appointment.join(doctor, appointment.c.doctorId == doctor.c.id))
                .where(
                    doctor.c.userId == user["id"],
                    appointment.c.patientId == patient["id"],
                    appointment.c.status.in_(["CONFIRMED", "COMPLETED"]),
                )
                .limit(1)
            )
        ).first()
        if allowed:
            return
    raise HTTPException(403, "Forbidden")


async def legacy_require_doctor_record_access(db, actor, patient_id):
    if actor["role"] != "DOCTOR":
        raise HTTPException(403, "Doctor access required")
    appointments, doctors = tables["Appointment"], tables["Doctor"]
    row = (
        await db.execute(
            select(appointments)
            .join(doctors, doctors.c.id == appointments.c.doctorId)
            .where(
                doctors.c.userId == actor["id"],
                appointments.c.patientId == patient_id,
                appointments.c.status.in_(["CONFIRMED", "COMPLETED"]),
            )
            .order_by(appointments.c.bookedAt.desc())
            .limit(1)
        )
    ).mappings().first()
    if not row:
        raise HTTPException(403, "An eligible confirmed or completed appointment is required")
    return row


async def legacy_get_owned_document(db, actor, document_id):
    if actor["role"] != "PATIENT":
        raise HTTPException(403, "Only patients can manage medical documents")
    patients, docs = tables["Patient"], tables["MedicalDocument"]
    patient = (await db.execute(select(patients).where(patients.c.userId == actor["id"]))).mappings().first()
    if not patient:
        raise HTTPException(404, "Patient profile not found")
    row = (
        await db.execute(select(docs).where(docs.c.id == document_id, docs.c.patientId == patient["id"]))
    ).mappings().first()
    if not row:
        raise HTTPException(404, "Document not found")
    return row


def legacy_relation_permitted(row, user):
    return user["role"] == "ADMIN" or (
        user["role"] == "DOCTOR" and row["doctorsUserId"] == user["id"]
        or (user["role"] == "PATIENT" and row["patientsUserId"] == user["id"])
    )


def legacy_appointment_permitted(detail, user):
    return user["role"] == "ADMIN" or any(
        user["role"] == role.upper() and detail[role]["userId"] == user["id"] for role in ("doctor", "patient")
    )


# ---- fixture matrix -------------------------------------------------------------
async def build_world(db):
    location = tables["Location"]
    await db.execute(insert(location).values(pincode=560001, city="Bengaluru", state="KA"))
    users, ids = {}, {}
    for key, role in (("admin", "ADMIN"), ("d1", "DOCTOR"), ("d2", "DOCTOR"), ("d3", "DOCTOR"),
                      ("p1", "PATIENT"), ("p2", "PATIENT"), ("p3", "PATIENT")):
        user_id = f"u_{key}"
        row = dict(id=user_id, email=f"{key}@parity.test", name=key, phoneNo="1", password="x", age=40,
                   gender="FEMALE", role=role, address="a", pinCode=560001, isActive=True, emailVerified=True)
        await db.execute(insert(tables["User"]).values(**row))
        model = {"ADMIN": "Admin", "DOCTOR": "Doctor", "PATIENT": "Patient"}[role]
        child = dict(id=key, userId=user_id)
        if role == "DOCTOR":
            child.update(specialty="GENERAL_PHYSICIAN", fees=500, balance=0)
        await db.execute(insert(tables[model]).values(**child))
        users[key], ids[key] = row, key
    start = datetime(2026, 12, 1, 4, 30)
    appointment_ids = []
    pairs = [(d, p) for d in ("d1", "d2", "d3") for p in ("p1", "p2", "p3")]
    for index, ((doctor, patient), status) in enumerate(zip(pairs, STATUSES * 2)):
        slot_id, appointment_id = f"s{index}", f"a{index}"
        slot_start = start + timedelta(hours=index)
        await db.execute(insert(tables["Slot"]).values(
            id=slot_id, doctorId=doctor, date=date(2026, 12, 1), startTime=slot_start,
            endTime=slot_start + timedelta(minutes=30), status="BOOKED"))
        await db.execute(insert(tables["Appointment"]).values(
            id=appointment_id, doctorId=doctor, patientId=patient, slotId=slot_id, status=status,
            bookedAt=utcnow() + timedelta(seconds=index)))
        appointment_ids.append(appointment_id)
    documents_by_id = {}
    for patient in ("p1", "p2", "p3"):
        for n in (1, 2):
            doc_id = f"doc_{patient}_{n}"
            await db.execute(insert(tables["MedicalDocument"]).values(
                id=doc_id, patientId=patient, title="t", type="LAB_REPORT", fileName="f.pdf",
                mimeType="application/pdf", fileSize=1, storagePath=f"x/{doc_id}", reportDate=utcnow()))
            documents_by_id[doc_id] = patient
    now = utcnow()
    for grant_id, doctor, doc_id, extra in (
        ("g_active", "d3", "doc_p2_1", {}),
        ("g_expired", "d2", "doc_p3_1", {"expiresAt": now - timedelta(days=1)}),
        ("g_revoked", "d1", "doc_p1_2", {"revokedAt": now}),
        ("g_future", "d2", "doc_p3_2", {"effectiveAt": now + timedelta(days=3)}),
    ):
        values = dict(id=grant_id, patientId=documents_by_id[doc_id], doctorId=doctor, documentId=doc_id,
                      grantedByUserId=f"u_{documents_by_id[doc_id]}", scope={}, consentSource="test",
                      policyVersion=1, effectiveAt=now - timedelta(minutes=1), createdAt=now, updatedAt=now)
        values.update(extra)
        await db.execute(insert(tables["MedicalAccessGrant"]).values(**values))
    for relation_id, doctor, patient in (("r1", "d1", "p1"), ("r2", "d2", "p2"), ("r3", "d3", "p1")):
        await db.execute(insert(tables["DoctorPatientRelation"]).values(
            id=relation_id, doctorsUserId=f"u_{doctor}", patientsUserId=f"u_{patient}"))
    actors = [dict(row) for row in users.values()]
    # Spoofed role claims and unknown users: legacy logic trusted the actor's role.
    actors += [
        {**users["p1"], "role": "DOCTOR"},
        {**users["d1"], "role": "PATIENT"},
        {**users["p2"], "role": "ADMIN"},
        dict(users["d2"], id="u_ghost", role="DOCTOR"),
    ]
    return {"actors": actors, "patients": ["p1", "p2", "p3", "missing"], "documents": [*documents_by_id, "nope"],
            "relations": ["r1", "r2", "r3"], "appointments": appointment_ids}


async def outcome(call):
    try:
        await call()
        return 200, None
    except HTTPException as exc:
        return exc.status_code, exc.detail


async def assert_parity(db, world):
    from app.features.booking.service import appointment_detail

    patients_table, relations_table = tables["Patient"], tables["DoctorPatientRelation"]
    patients = {
        patient_id: (await db.execute(select(patients_table).where(patients_table.c.id == patient_id)))
        .mappings().first()
        for patient_id in world["patients"]
    }
    relations = {
        relation_id: (await db.execute(select(relations_table).where(relations_table.c.id == relation_id)))
        .mappings().one()
        for relation_id in world["relations"]
    }
    appointments = {}
    for appointment_id in world["appointments"]:
        row = (await db.execute(select(tables["Appointment"]).where(
            tables["Appointment"].c.id == appointment_id))).mappings().one()
        appointments[appointment_id] = (row, await appointment_detail(db, row))
    checked = 0
    for actor in world["actors"]:
        for patient_id in world["patients"]:
            patient = patients[patient_id]
            if patient:
                for allow_doctor in (False, True):
                    old = await outcome(lambda: legacy_authorize_patient_access(db, dict(patient), actor, allow_doctor))
                    new = await outcome(lambda: authorize_patient_access(db, dict(patient), actor, allow_doctor))
                    assert old == new, (actor["id"], actor["role"], patient_id, allow_doctor)
            old = await outcome(lambda: legacy_require_doctor_record_access(db, actor, patient_id))
            new = await outcome(lambda: documents.require_doctor_record_access(db, actor, patient_id))
            assert old == new, (actor["id"], actor["role"], patient_id)
            checked += 2
        for document_id in world["documents"]:
            old = await outcome(lambda: legacy_get_owned_document(db, actor, document_id))
            new = await outcome(lambda: documents.get_owned_document(db, actor, document_id))
            assert old == new, (actor["id"], actor["role"], document_id)
            checked += 1
        for relation_id, row in relations.items():
            new = await outcome(lambda: checked_relation(db, relation_id, actor))
            assert (new[0] == 200) == legacy_relation_permitted(row, actor), (actor["id"], relation_id)
            checked += 1
        for appointment_id, (row, detail) in appointments.items():
            for model, owner in (("Doctor", row["doctorId"]), ("Patient", row["patientId"])):
                expected = 200 if legacy_appointment_permitted(detail, actor) else 403
                new = await outcome(lambda: get_authorized_appointment(db, actor, model, owner, appointment_id))
                assert new[0] == expected, (actor["id"], actor["role"], appointment_id, model)
                checked += 1
        if actor["role"] == "DOCTOR":
            legacy = set()
            for patient_id in world["patients"]:
                if (await outcome(lambda: legacy_require_doctor_record_access(db, actor, patient_id)))[0] == 200:
                    legacy.add(patient_id)
            listed = {row["id"] for row in await documents.list_accessible_patients(db, actor)}
            assert listed == legacy, actor["id"]
    return checked


async def test_engine_decisions_match_legacy_predicates_on_sqlite(db):
    world = await build_world(db)
    assert await assert_parity(db, world) > 350


@pytest.mark.postgres
async def test_engine_decisions_match_legacy_predicates_on_postgres(pg_engine):
    async with pg_engine.connect() as db:
        world = await build_world(db)
        assert await assert_parity(db, world) > 350
        await db.rollback()


async def test_deactivated_actors_are_denied_even_outside_http(db):
    world = await build_world(db)
    inactive_doctor = next(a for a in world["actors"] if a["id"] == "u_d1" and a["role"] == "DOCTOR")
    assert await authz.allowed(db, inactive_doctor, "treating_doctor", "patient", "p2")
    assert not await authz.allowed(db, {**inactive_doctor, "isActive": False}, "treating_doctor", "patient", "p2")
    # Without an isActive claim the engine reads "User".isActive itself.
    await db.execute(tables["User"].update().where(tables["User"].c.id == "u_d1").values(isActive=False))
    stripped = {k: v for k, v in inactive_doctor.items() if k != "isActive"}
    assert not await authz.allowed(db, stripped, "treating_doctor", "patient", "p2")


async def test_document_consent_grants_are_document_scoped_and_time_bounded(db):
    await build_world(db)
    doctor = {"id": "u_d3", "role": "DOCTOR", "isActive": True}
    assert await authz.allowed(db, doctor, "view_with_consent", "medical_document", "doc_p2_1")
    assert not await authz.allowed(db, doctor, "view", "medical_document", "doc_p2_1")
    assert not await authz.allowed(db, doctor, "treating_doctor", "patient", "p2")  # never widens
    d1 = {"id": "u_d1", "role": "DOCTOR", "isActive": True}
    d2 = {"id": "u_d2", "role": "DOCTOR", "isActive": True}
    assert not await authz.allowed(db, d2, "view_with_consent", "medical_document", "doc_p3_1")  # expired
    assert not await authz.allowed(db, d1, "view_with_consent", "medical_document", "doc_p1_2")  # revoked
    assert not await authz.allowed(db, d2, "view_with_consent", "medical_document", "doc_p3_2")  # not yet effective


async def test_lookup_subjects_and_expand_over_real_tables(db):
    await build_world(db)
    ctx = authz.AuthzContext(db)
    engine = authz.local_engine()
    subjects = await engine.lookup_subjects(ctx, authz.ObjectRef("patient", "p1"), "read_record")
    expected_doctors = set()
    for row in (await db.execute(select(tables["Appointment"]).where(
            tables["Appointment"].c.patientId == "p1",
            tables["Appointment"].c.status.in_(["CONFIRMED", "COMPLETED"])))).mappings():
        expected_doctors.add(f"u_{row['doctorId']}")
    assert {s.id for s in subjects} == {"u_admin", "u_p1"} | expected_doctors
    tree = await engine.expand(ctx, authz.ObjectRef("medical_document", "doc_p1_1"), "view")
    assert tree["expression"] == "manage + doctor_read"
    exported = [item async for item in authz.export_relationships(ctx, engine, "chat_room")]
    assert ("chat_room:r1", "doctor", "user:u_d1") in exported
