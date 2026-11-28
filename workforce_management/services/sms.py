import re
import requests
import frappe


def normalize_mobile_formats(mobile_number):
    """Return (e164_plus, cc_digits, ten_digits) for Indian & international numbers."""
    raw = re.sub(r"[\s\-()]+", "", str(mobile_number or "").strip())
    if not raw:
        frappe.throw("Invalid mobile number.")

    if raw.startswith("+"):
        cc_digits = raw.lstrip("+")
        e164_plus = raw
        ten_digits = cc_digits[-10:] if len(cc_digits) >= 10 else cc_digits
        return e164_plus, cc_digits, ten_digits

    digits = re.sub(r"\D", "", raw)
    if len(digits) == 10:
        return f"+91{digits}", f"91{digits}", digits
    if len(digits) == 12 and digits.startswith("91"):
        return f"+{digits}", digits, digits[2:]
    if len(digits) > 10:
        return f"+{digits}", digits, digits[-10:]
    return f"+91{digits}", f"91{digits}", digits


def send_sms_otp(mobile_number, otp_code, settings=None):
    """Dispatch an OTP SMS via the configured WF Settings provider."""
    if settings is None:
        settings = frappe.get_single("WF Settings")

    provider = settings.sms_provider or "Twilio"
    api_key = settings.get_password("api_key", raise_exception=False) or ""
    api_secret = settings.get_password("api_secret", raise_exception=False) or ""
    sender_id = (settings.sender_id or "").strip()
    template_id = (settings.dlt_template_id or "").strip()

    if not api_key:
        frappe.throw(f"SMS API Key is not configured for {provider} in WF Settings.")

    e164_plus, cc_digits, ten_digits = normalize_mobile_formats(mobile_number)
    expiry_mins = int(settings.otp_expiry_minutes or 5)
    body_text = f"Your Workforce ERP verification OTP is {otp_code}. Valid for {expiry_mins} minutes."

    try:
        if provider == "Twilio":
            if not api_secret or not sender_id:
                frappe.throw("Twilio requires Account SID (API Key), Auth Token (API Secret), and From Number (Sender ID).")
            url = f"https://api.twilio.com/2010-04-01/Accounts/{api_key}/Messages.json"
            resp = requests.post(
                url,
                auth=(api_key, api_secret),
                data={"To": e164_plus, "From": sender_id, "Body": body_text},
                timeout=12,
            )
            if resp.status_code >= 400:
                frappe.throw(f"Twilio SMS error ({resp.status_code}): {resp.text[:250]}")
            return {"provider": "Twilio", "status": "sent", "response": resp.json()}

        if provider == "2Factor.in":
            if template_id:
                url = f"https://2factor.in/API/V1/{api_key}/SMS/{cc_digits}/{otp_code}/{template_id}"
            else:
                url = f"https://2factor.in/API/V1/{api_key}/SMS/{cc_digits}/{otp_code}"
            resp = requests.get(url, timeout=12)
            data = resp.json() if resp.headers.get("content-type", "").startswith("application/json") else {}
            if resp.status_code >= 400 or (data and data.get("Status") == "Error"):
                frappe.throw(f"2Factor.in SMS error: {data.get('Details') or resp.text[:250]}")
            return {"provider": "2Factor.in", "status": "sent", "response": data}

        if provider == "MSG91":
            url = "https://control.msg91.com/api/v5/otp"
            payload = {
                "mobile": cc_digits,
                "otp": str(otp_code),
            }
            if template_id:
                payload["template_id"] = template_id
            if sender_id:
                payload["sender"] = sender_id
            resp = requests.post(
                url,
                headers={"authkey": api_key, "Content-Type": "application/json"},
                json=payload,
                timeout=12,
            )
            if resp.status_code >= 400:
                frappe.throw(f"MSG91 SMS error ({resp.status_code}): {resp.text[:250]}")
            return {"provider": "MSG91", "status": "sent", "response": resp.json()}

        if provider == "Fast2SMS":
            url = "https://www.fast2sms.com/dev/bulkV2"
            payload = {
                "route": "dlt" if template_id else "otp",
                "variables_values": str(otp_code),
                "numbers": ten_digits,
            }
            if sender_id:
                payload["sender_id"] = sender_id
            if template_id:
                payload["message"] = template_id
            resp = requests.post(
                url,
                headers={"authorization": api_key, "Content-Type": "application/json"},
                json=payload,
                timeout=12,
            )
            if resp.status_code >= 400:
                frappe.throw(f"Fast2SMS error ({resp.status_code}): {resp.text[:250]}")
            return {"provider": "Fast2SMS", "status": "sent", "response": resp.json()}

        frappe.throw(f"Unsupported SMS provider: {provider}")
    except frappe.ValidationError:
        raise
    except Exception as exc:
        frappe.log_error(frappe.get_traceback(), f"Workforce SMS Delivery Error ({provider})")
        frappe.throw(f"Failed to send SMS via {provider}: {exc}")
