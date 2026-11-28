import secrets
import frappe
from workforce_management.api.master_data import _parse_payload, _require_admin
from workforce_management.services.sms import send_sms_otp


def _mask_secret(val):
    if not val:
        return ""
    if len(val) <= 4:
        return "****"
    return "*" * (len(val) - 4) + val[-4:]


@frappe.whitelist()
def get_sms_settings():
    _require_admin()
    doc = frappe.get_single("WF Settings")
    raw_key = doc.get_password("api_key", raise_exception=False) or ""
    raw_secret = doc.get_password("api_secret", raise_exception=False) or ""

    return {
        "sms_mode": doc.sms_mode or "Dev Toast",
        "sms_provider": doc.sms_provider or "Twilio",
        "sender_id": doc.sender_id or "",
        "dlt_template_id": doc.dlt_template_id or "",
        "otp_expiry_minutes": int(doc.otp_expiry_minutes or 5),
        "otp_resend_cooldown_seconds": int(doc.otp_resend_cooldown_seconds or 60),
        "has_api_key": bool(raw_key),
        "has_api_secret": bool(raw_secret),
        "api_key_masked": _mask_secret(raw_key),
        "api_secret_masked": _mask_secret(raw_secret),
    }


@frappe.whitelist()
def save_sms_settings(data):
    _require_admin()
    payload = _parse_payload(data)
    doc = frappe.get_single("WF Settings")

    for field in ("sms_mode", "sms_provider", "sender_id", "dlt_template_id"):
        if field in payload:
            doc.set(field, payload[field])

    if "otp_expiry_minutes" in payload:
        doc.otp_expiry_minutes = max(1, int(payload["otp_expiry_minutes"] or 5))
    if "otp_resend_cooldown_seconds" in payload:
        doc.otp_resend_cooldown_seconds = max(10, int(payload["otp_resend_cooldown_seconds"] or 60))

    new_key = (payload.get("api_key") or "").strip()
    if new_key and not set(new_key).issubset({"*"}):
        doc.api_key = new_key

    new_secret = (payload.get("api_secret") or "").strip()
    if new_secret and not set(new_secret).issubset({"*"}):
        doc.api_secret = new_secret

    doc.save(ignore_permissions=True)
    frappe.db.commit()
    return get_sms_settings()


@frappe.whitelist()
def send_test_sms(mobile_number):
    _require_admin()
    if not mobile_number or len(str(mobile_number).strip()) < 7:
        frappe.throw("Please enter a valid mobile number for testing.")
    doc = frappe.get_single("WF Settings")
    test_otp = f"{secrets.randbelow(900000) + 100000}"
    result = send_sms_otp(mobile_number, test_otp, settings=doc)
    return {
        "sent": True,
        "provider": result.get("provider"),
        "message": f"Test OTP ({test_otp}) dispatched via {result.get('provider')}.",
    }
