import re
import secrets
import time
import frappe
from workforce_management.api.master_data import get_current_user_context, _require_authenticated
from workforce_management.services.sms import send_sms_otp


def _normalize_mobile(mobile_number):
    return re.sub(r"[\s\-()]+", "", str(mobile_number or "").strip())


def _mask_mobile(mobile):
    if len(mobile) <= 4:
        return mobile
    return "*" * (len(mobile) - 4) + mobile[-4:]


def _find_employee_by_mobile(mobile_number):
    normalized = _normalize_mobile(mobile_number)
    if not normalized:
        return None

    emp = frappe.db.get_value(
        "WF Employee",
        {"mobile_number": normalized},
        ["name", "employee_code", "full_name", "mobile_number", "email", "user", "status", "system_role"],
        as_dict=True,
    )
    if emp:
        return emp

    candidates = frappe.get_all(
        "WF Employee",
        fields=["name", "employee_code", "full_name", "mobile_number", "email", "user", "status", "system_role"],
    )
    norm_last10 = re.sub(r"\D", "", normalized)[-10:]
    for c in candidates:
        c_norm = _normalize_mobile(c.mobile_number)
        if c_norm == normalized or (norm_last10 and re.sub(r"\D", "", c_norm)[-10:] == norm_last10):
            return c
    return None


def _get_otp_settings():
    try:
        doc = frappe.get_single("WF Settings")
        return {
            "doc": doc,
            "sms_mode": doc.sms_mode or "Dev Toast",
            "expiry_sec": max(60, int(doc.otp_expiry_minutes or 5) * 60),
            "cooldown_sec": max(10, int(doc.otp_resend_cooldown_seconds or 60)),
        }
    except Exception:
        return {
            "doc": None,
            "sms_mode": "Dev Toast",
            "expiry_sec": 300,
            "cooldown_sec": 60,
        }


@frappe.whitelist(allow_guest=True)
def login_with_email(email, password):
    if not email or not password:
        frappe.throw("Email/username and password are required.", frappe.AuthenticationError)

    login_manager = frappe.auth.LoginManager()
    login_manager.authenticate(user=email.strip(), pwd=password)
    login_manager.post_login()
    frappe.db.commit()

    ctx = get_current_user_context()
    ctx["csrf_token"] = frappe.sessions.get_csrf_token()
    return ctx


@frappe.whitelist(allow_guest=True)
def request_mobile_otp(mobile_number):
    mobile = _normalize_mobile(mobile_number)
    if not mobile or len(mobile) < 7:
        frappe.throw("Please enter a valid mobile number.")

    emp = _find_employee_by_mobile(mobile)
    if not emp:
        frappe.throw("No employee found with this mobile number.")
    if emp.status != "Active":
        frappe.throw("Your employee account is inactive. Please contact an Administrator.")

    cfg = _get_otp_settings()
    cache = frappe.cache()

    cooldown_key = f"wf_otp_cooldown:{emp.name}"
    cooldown_until = cache.get_value(cooldown_key, expires=True)
    now_ts = int(time.time())
    if cooldown_until and int(cooldown_until) > now_ts:
        remaining = int(cooldown_until) - now_ts
        frappe.throw(f"Please wait {remaining}s before requesting another OTP.")

    rate_key = f"wf_otp_rate:{emp.name}"
    attempts = int(cache.get_value(rate_key, expires=True) or 0)
    if attempts >= 5:
        frappe.throw("Too many OTP requests. Please wait a few minutes before trying again.")
    cache.set_value(rate_key, attempts + 1, expires_in_sec=300)
    cache.set_value(cooldown_key, now_ts + cfg["cooldown_sec"], expires_in_sec=cfg["cooldown_sec"])

    otp = f"{secrets.randbelow(1000000):06d}"
    cache.set_value(
        f"wf_otp:{emp.name}",
        {"otp": otp, "employee": emp.name, "mobile": mobile, "attempts": 0},
        expires_in_sec=cfg["expiry_sec"],
    )

    res = {
        "sent": True,
        "mode": cfg["sms_mode"],
        "expires_in": cfg["expiry_sec"],
        "cooldown": cfg["cooldown_sec"],
        "masked_mobile": _mask_mobile(mobile),
    }

    if cfg["sms_mode"] == "Live SMS":
        send_sms_otp(mobile, otp, settings=cfg["doc"])
        return res

    print(f"[Workforce OTP] {emp.employee_code} ({mobile}) -> {otp}")
    frappe.logger("workforce_management").info(f"Dev OTP for {emp.employee_code} ({mobile}): {otp}")
    res["dev_otp"] = otp
    return res


@frappe.whitelist(allow_guest=True)
def verify_mobile_otp(mobile_number, otp):
    mobile = _normalize_mobile(mobile_number)
    otp_str = str(otp or "").strip()
    if not mobile or len(otp_str) != 6:
        frappe.throw("Please enter your mobile number and 6-digit OTP.", frappe.AuthenticationError)

    emp = _find_employee_by_mobile(mobile)
    if not emp or emp.status != "Active":
        frappe.throw("Invalid or inactive employee account.", frappe.AuthenticationError)

    cache = frappe.cache()
    otp_key = f"wf_otp:{emp.name}"
    cached = cache.get_value(otp_key, expires=True)
    if not cached:
        frappe.throw("Invalid or expired OTP.", frappe.AuthenticationError)

    if str(cached.get("otp")) != otp_str:
        failed = int(cached.get("attempts") or 0) + 1
        if failed >= 5:
            cache.delete_value(otp_key)
            frappe.throw("Too many failed OTP attempts. Please request a new OTP.", frappe.AuthenticationError)
        cached["attempts"] = failed
        cache.set_value(otp_key, cached, expires_in_sec=300)
        frappe.throw(f"Invalid OTP. {5 - failed} attempt(s) remaining.", frappe.AuthenticationError)

    cache.delete_value(otp_key)

    user_email = emp.user
    if not user_email or not frappe.db.exists("User", user_email):
        emp_doc = frappe.get_doc("WF Employee", emp.name)
        emp_doc.save(ignore_permissions=True)
        user_email = emp_doc.user

    frappe.local.login_manager.login_as(user_email)
    frappe.db.commit()

    ctx = get_current_user_context()
    ctx["csrf_token"] = frappe.sessions.get_csrf_token()
    return ctx


@frappe.whitelist(allow_guest=True)
def logout():
    frappe.local.login_manager.logout()
    frappe.db.commit()
    return {"logged_out": True}


@frappe.whitelist()
def get_my_profile():
    _require_authenticated()
    ctx = get_current_user_context()
    emp_summary = ctx.get("employee")

    if not emp_summary:
        return {
            "context": ctx,
            "profile": None,
            "supervisor": None,
            "assigned_sites": [],
        }

    emp_doc = frappe.get_doc("WF Employee", emp_summary["name"])
    profile = {
        "name": emp_doc.name,
        "employee_code": emp_doc.employee_code,
        "full_name": emp_doc.full_name,
        "mobile_number": emp_doc.mobile_number,
        "email": emp_doc.email or emp_doc.user,
        "user": emp_doc.user,
        "system_role": emp_doc.system_role,
        "classification": emp_doc.classification,
        "trade_roles": [t.strip() for t in (emp_doc.trade_roles or "").split(",") if t.strip()],
        "pay_basis": emp_doc.pay_basis,
        "pay_rate": emp_doc.pay_rate,
        "status": emp_doc.status,
    }

    supervisor = None
    if emp_doc.supervisor and frappe.db.exists("WF Employee", emp_doc.supervisor):
        supervisor = frappe.db.get_value(
            "WF Employee",
            emp_doc.supervisor,
            ["name", "employee_code", "full_name", "mobile_number", "email", "system_role"],
            as_dict=True,
        )

    site_ids = [row.site for row in (emp_doc.assigned_sites or []) if row.site]
    assigned_sites = []
    if site_ids:
        assigned_sites = frappe.get_all(
            "WF Project Site",
            filters={"name": ["in", site_ids]},
            fields=[
                "name", "site_name", "project", "assigned_supervisor",
                "status", "latitude", "longitude", "geofence_radius_m", "address",
            ],
            order_by="site_name asc",
        )

    return {
        "context": ctx,
        "profile": profile,
        "supervisor": supervisor,
        "assigned_sites": assigned_sites,
    }
