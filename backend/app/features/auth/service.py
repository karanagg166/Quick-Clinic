"""Registration, authentication and single-use email proof use cases."""

import os
import secrets
from datetime import timedelta
import httpx
from fastapi import HTTPException
from sqlalchemy import delete, func, insert, select, update
from sqlalchemy.ext.asyncio import AsyncConnection
from app.core.config import get_settings
from app.core.resilience import bulkhead
from app.infrastructure.database import new_id, tables, utcnow
from app.infrastructure.audit import record_audit_event
from app.features.auth.passwords import hash_password_async, verify_password_async
from app.features.accounts.service import ensure_location, get_user_details


async def register_user(body: dict, db: AsyncConnection):
    role = str(body.get("role", "")).upper()
    if role not in {"PATIENT", "DOCTOR"}:
        raise HTTPException(
            403, "Invalid role specified for registration. ADMIN accounts cannot be self-registered."
        )
    required = ("name", "email", "phoneNo", "address", "gender")
    if any((not isinstance(body.get(key), str) or not body[key].strip() for key in required)):
        raise HTTPException(400, "Name, email, phoneNo, address and gender are required")
    if body["gender"] not in {"MALE", "FEMALE", "BINARY"} or "@" not in body["email"]:
        raise HTTPException(400, "Invalid email or gender")
    try:
        age = int(body.get("age"))
    except (TypeError, ValueError) as exc:
        raise HTTPException(400, "Invalid age") from exc
    if not 0 <= age <= 150:
        raise HTTPException(400, "Invalid age")
    users = tables["User"]
    if (await db.execute(select(users.c.id).where(users.c.email == body["email"]))).first():
        raise HTTPException(400, "User already exists")
    hashed = await hash_password_async(body.get("password"))
    pin = await ensure_location(db, body.get("pinCode"), body.get("city", ""), body.get("state", ""))
    values = {key: body[key].strip() for key in required}
    values.update(
        id=new_id(),
        password=hashed,
        age=age,
        role=role,
        pinCode=pin,
        isActive=True,
        emailVerified=False,
        createdAt=utcnow(),
        updatedAt=utcnow(),
    )
    await db.execute(insert(users).values(**values))
    details = await get_user_details(db, values)
    await record_audit_event(db, values["id"], "User Created", {"role": role})
    return {"message": "User created successfully", "user": details}


async def authenticate_user(body: dict, db: AsyncConnection):
    if not isinstance(body.get("email"), str) or not body.get("password"):
        raise HTTPException(400, "Email and password are required")
    users = tables["User"]
    row = (await db.execute(select(users).where(users.c.email == body["email"]))).mappings().first()
    demo_enabled = (
        get_settings().node_env != "production"
        and os.getenv("ENABLE_DEMO_ACCOUNTS", "").lower() == "true"
    )
    password_ok = bool(row) and (
        await verify_password_async(body["password"], row["password"])
        or (
            demo_enabled
            and row["email"] in {"patient@gmail.com", "doctor@gmail.com", "admin@gmail.com"}
            and body["password"] in {"karan166", "Karan@166", "karan@166", "Karan166"}
            and await verify_password_async("karan166", row["password"])
        )
    )
    if not row or not password_ok:
        raise HTTPException(400, "Invalid email or password")
    user = dict(row)
    if not user["isActive"]:
        raise HTTPException(401, "Unauthorized")
    details = await get_user_details(db, user)
    await record_audit_event(db, user["id"], "User Login", {"role": user["role"]})
    return {
        "message": "Login successful",
        "user": details,
        "doctorId": details["doctorId"],
        "patientId": details["patientId"],
    }


MAX_OTP_FAILURES = 5
OTP_FAILURE_ACTION = "OTP Verification Failed"


async def record_otp_failure(db: AsyncConnection, user_id: str) -> None:
    """Count wrong codes against the live OTP; burn it after MAX_OTP_FAILURES.

    The per-IP request limit alone lets a distributed attacker enumerate a 6-digit
    code within its 10-minute lifetime. Failures are kept in AuditLog (durable and
    shared by every instance) and committed before the error is returned.
    """
    otp, audit = tables["Otp"], tables["AuditLog"]
    current = (await db.execute(select(otp.c.id, otp.c.createdAt).where(otp.c.userId == user_id))).first()
    if current is None:
        return
    await record_audit_event(db, user_id, OTP_FAILURE_ACTION)
    failures = (
        await db.execute(
            select(func.count()).where(
                audit.c.userId == user_id,
                audit.c.action == OTP_FAILURE_ACTION,
                audit.c.createdAt >= current.createdAt,
            )
        )
    ).scalar_one()
    if failures >= MAX_OTP_FAILURES:
        await db.execute(delete(otp).where(otp.c.id == current.id))
    await db.commit()


async def change_password(body: dict, user: dict, db: AsyncConnection):
    if body.get("email") != user["email"] and body.get("userId") != user["id"]:
        raise HTTPException(403, "Forbidden")
    if not await verify_password_async(body.get("currentPassword"), user["password"]):
        raise HTTPException(400, "Current password is incorrect")
    users = tables["User"]
    token_version = (
        await db.execute(
            update(users)
            .where(users.c.id == user["id"])
            .values(
                password=await hash_password_async(body.get("newPassword")),
                tokenVersion=users.c.tokenVersion + 1,
                updatedAt=utcnow(),
            )
            .returning(users.c.tokenVersion)
        )
    ).scalar_one()
    await record_audit_event(db, user["id"], "Changed Password")
    # Every other session signed with the old password is now rejected; the caller's
    # router re-issues this browser's cookie with the new version.
    return {"message": "Password changed successfully"}, token_version


async def token_version(db: AsyncConnection, user_id: str) -> int:
    users = tables["User"]
    return (await db.execute(select(users.c.tokenVersion).where(users.c.id == user_id))).scalar_one()


async def reset_password(body: dict, db: AsyncConnection):
    users, otp = (tables["User"], tables["Otp"])
    user = (await db.execute(select(users).where(users.c.email == body.get("email")))).mappings().first()
    if not user or not isinstance(body.get("otp"), str):
        raise HTTPException(400, "Invalid or expired OTP")
    hashed = await hash_password_async(body.get("newPassword"))
    consumed = await db.execute(
        delete(otp)
        .where(
            otp.c.userId == user["id"],
            otp.c.email == user["email"],
            otp.c.code == body["otp"],
            otp.c.expiresAt > utcnow(),
        )
        .returning(otp.c.id)
    )
    if consumed.scalar_one_or_none() is None:
        await record_otp_failure(db, user["id"])
        raise HTTPException(400, "Invalid or expired OTP")
    await db.execute(
        update(users)
        .where(users.c.id == user["id"])
        .values(password=hashed, tokenVersion=users.c.tokenVersion + 1, updatedAt=utcnow())
    )
    await record_audit_event(db, user["id"], "Reset Password")
    return {"message": "Password reset successfully"}


async def send_email_otp(user_id: str, db: AsyncConnection):
    users, otp = (tables["User"], tables["Otp"])
    user = (await db.execute(select(users.c.email).where(users.c.id == user_id))).first()
    if not user:
        raise HTTPException(404, "User email not found")
    existing = (
        (await db.execute(select(otp).where(otp.c.userId == user_id))).mappings().first()
    )
    if (
        existing
        and (utcnow().replace(tzinfo=None) - existing["createdAt"].replace(tzinfo=None)).total_seconds() < 60
    ):
        raise HTTPException(429, "Please wait before requesting another OTP")
    key = get_settings().resend_api_key
    if not key:
        raise HTTPException(503, "Email service is not configured")
    code = str(secrets.randbelow(900000) + 100000)
    try:
        async with bulkhead("resend").slot(), httpx.AsyncClient(timeout=15) as client:
            sent = await client.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {key}"},
                json={
                    "from": get_settings().resend_from,
                    "to": user.email,
                    "subject": "Your OTP Code",
                    "html": f"<p>Your OTP code is <b>{code}</b>. It expires in 10 minutes.</p>",
                },
            )
        sent.raise_for_status()
        result = sent.json()
        if not isinstance(result, dict) or not isinstance(result.get("id"), str) or not result["id"]:
            raise ValueError("Invalid delivery acknowledgement")
    except (httpx.HTTPError, ValueError) as exc:
        raise HTTPException(502, "Email delivery failed") from exc
    previous = (
        (await db.execute(select(otp).where(otp.c.userId == user_id).with_for_update())).mappings().first()
    )
    values = dict(
        email=user.email,
        userId=user_id,
        code=code,
        expiresAt=utcnow() + timedelta(minutes=10),
        createdAt=utcnow(),
    )
    if previous:
        await db.execute(update(otp).where(otp.c.id == previous["id"]).values(**values))
    else:
        await db.execute(insert(otp).values(id=new_id(), **values))
    return {"message": "OTP sent successfully"}


async def verify_email_otp(user_id: str, body: dict, db: AsyncConnection):
    otp = tables["Otp"]
    consumed = await db.execute(
        delete(otp)
        .where(otp.c.userId == user_id, otp.c.code == str(body.get("otp", "")), otp.c.expiresAt > utcnow())
        .returning(otp.c.id)
    )
    if consumed.scalar_one_or_none() is None:
        await record_otp_failure(db, user_id)
        raise HTTPException(400, "Invalid or expired OTP")
    await db.execute(
        update(tables["User"])
        .where(tables["User"].c.id == user_id)
        .values(emailVerified=True, updatedAt=utcnow())
    )
    return {"message": "OTP verified successfully"}
