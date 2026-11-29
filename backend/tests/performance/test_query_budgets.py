"""Listing endpoints issue a constant number of SQL statements (no N+1)."""

from contextlib import contextmanager
from datetime import timedelta

from sqlalchemy import event, insert

from app.core.security import issue_token
from app.infrastructure.database import new_id, tables, utcnow


def auth(user):
    return {"authorization": f"Bearer {issue_token(user)}"}


@contextmanager
def count_queries(db):
    statements = []

    def record(conn, cursor, statement, *args):
        statements.append(statement)

    engine = db.sync_engine
    event.listen(engine, "before_cursor_execute", record)
    try:
        yield statements
    finally:
        event.remove(engine, "before_cursor_execute", record)


async def seed_appointments(db, seed_user, doctor, count):
    patients = []
    for index in range(count):
        patient = await seed_user(name=f"Patient {index}")
        start = utcnow() + timedelta(days=1, hours=index)
        slot_id = new_id()
        await db.execute(insert(tables["Slot"]).values(
            id=slot_id, doctorId=doctor["doctorId"], date=start.date(), startTime=start,
            endTime=start + timedelta(minutes=30), status="BOOKED"))
        await db.execute(insert(tables["Appointment"]).values(
            id=new_id(), doctorId=doctor["doctorId"], patientId=patient["patientId"], slotId=slot_id,
            status="CONFIRMED"))
        patients.append(patient)
    return patients


async def appointment_listing_cost(client, db, doctor):
    with count_queries(db) as statements:
        response = await client.get(f"/api/doctors/{doctor['doctorId']}/appointments", headers=auth(doctor))
    assert response.status_code == 200
    return len(statements), response.json()


async def test_appointment_listings_are_constant_in_rows(client, db, seed_user):
    doctor = await seed_user("DOCTOR", name="Doctor Q")
    patients = await seed_appointments(db, seed_user, doctor, 3)
    small, body = await appointment_listing_cost(client, db, doctor)
    assert len(body) == 3 and {item["patientName"] for item in body} == {"Patient 0", "Patient 1", "Patient 2"}
    assert body[0]["city"] == "Delhi" and body[0]["paymentMethod"] == "OFFLINE"
    await seed_appointments(db, seed_user, doctor, 12)
    large, body = await appointment_listing_cost(client, db, doctor)
    assert len(body) == 15
    assert large == small <= 6, (small, large)
    patient = patients[0]
    with count_queries(db) as statements:
        response = await client.get(f"/api/patients/{patient['patientId']}/appointments", headers=auth(patient))
    item = response.json()[0]
    assert item["doctorName"] == "Doctor Q" and item["fees"] == 500 and item["state"] == "Delhi"
    assert len(statements) <= 6


async def test_conversation_listing_and_message_pages_are_constant_in_rows(client, db, seed_user):
    patient = await seed_user(name="Chatty")
    costs = []
    for batch in (2, 10):
        for _ in range(batch):
            doctor = await seed_user("DOCTOR", name="Dr Chat")
            relation_id = new_id()
            await db.execute(insert(tables["DoctorPatientRelation"]).values(
                id=relation_id, doctorsUserId=doctor["id"], patientsUserId=patient["id"]))
            for n, sender in enumerate((doctor, patient, doctor)):
                await db.execute(insert(tables["ChatMessages"]).values(
                    id=new_id(), doctorPatientRelationId=relation_id, senderId=sender["id"], text=f"m{n}",
                    createdAt=utcnow() + timedelta(seconds=n)))
        with count_queries(db) as statements:
            response = await client.get(
                "/api/doctorpatientrelations", headers=auth(patient),
                params={"userId": patient["id"], "role": "PATIENT"},
            )
        relations = response.json()["relations"]
        assert all(item["lastMessage"] == "m2" and item["doctorName"] == "Dr Chat" for item in relations)
        costs.append(len(statements))
    assert costs[0] == costs[1] <= 4, costs
    with count_queries(db) as statements:
        page = await client.get(f"/api/doctorpatientrelations/{relation_id}/chats", headers=auth(patient))
    chats = page.json()["chats"]
    assert [chat["text"] for chat in chats] == ["m0", "m1", "m2"]
    assert {chat["sender"]["name"] for chat in chats} == {"Dr Chat", "Chatty"}
    assert len(statements) <= 6, len(statements)


async def test_chat_cursor_pages_are_stable_while_new_messages_arrive(client, db, seed_user):
    doctor, patient = await seed_user("DOCTOR"), await seed_user()
    relation_id = new_id()
    await db.execute(insert(tables["DoctorPatientRelation"]).values(
        id=relation_id, doctorsUserId=doctor["id"], patientsUserId=patient["id"]))
    base = utcnow()
    for n in range(7):
        await db.execute(insert(tables["ChatMessages"]).values(
            id=f"m{n}", doctorPatientRelationId=relation_id, senderId=doctor["id"], text=f"t{n}",
            createdAt=base + timedelta(seconds=n)))
    url = f"/api/doctorpatientrelations/{relation_id}/chats"
    first = (await client.get(url, headers=auth(patient), params={"cursor": "", "limit": 3})).json()
    assert [c["id"] for c in first["chats"]] == ["m4", "m5", "m6"] and first["pagination"]["hasMore"]
    # A message arriving between page loads must not shift the next page (offset paging would).
    await db.execute(insert(tables["ChatMessages"]).values(
        id="m7", doctorPatientRelationId=relation_id, senderId=patient["id"], text="new",
        createdAt=base + timedelta(seconds=10)))
    cursor = first["pagination"]["nextCursor"]
    second = (await client.get(url, headers=auth(patient), params={"cursor": cursor, "limit": 3})).json()
    assert [c["id"] for c in second["chats"]] == ["m1", "m2", "m3"]
    last = (await client.get(url, headers=auth(patient),
                             params={"cursor": second["pagination"]["nextCursor"], "limit": 3})).json()
    assert [c["id"] for c in last["chats"]] == ["m0"] and last["pagination"]["nextCursor"] is None
    bad = await client.get(url, headers=auth(patient), params={"cursor": "other-room-message"})
    assert bad.status_code == 400
