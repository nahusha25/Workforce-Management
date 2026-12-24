import re
import secrets
import frappe
from frappe.auth import LoginAttemptTracker
from frappe.utils.password import check_password

TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60
TOKEN_HEADER = "X-Workforce-Token"
MAX_LOGIN_ATTEMPTS = 5
LOGIN_LOCK_SECONDS = 5 * 60


def _normalize_mobile(mobile_number):
    return re.sub(r"[\s\-()]+", "", str(mobile_number or "").strip())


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


def _build_user_context(user_email):
    roles = frappe.get_roles(user_email)
    full_name = frappe.db.get_value("User", user_email, "full_name") or user_email
    priority = ["Administrator", "System Manager", "Director", "Supervisor", "Field Employee"]
    primary_role = next((r for r in priority if r in roles), "Field Employee")
    if primary_role == "System Manager":
        primary_role = "Administrator"

    employee = frappe.db.get_value(
        "WF Employee",
        {"user": user_email},
        ["name", "employee_code", "full_name", "system_role", "classification", "subcontractor", "status"],
        as_dict=True,
    )
    if employee and employee.get("subcontractor"):
        employee["subcontractor_name"] = (
            frappe.db.get_value("WF Subcontractor", employee["subcontractor"], "company_name")
            or employee["subcontractor"]
        )

    return {
        "user": user_email,
        "full_name": full_name,
        "roles": roles,
        "primary_role": primary_role,
        "employee": employee,
    }


def _issue_workforce_token(user_email):
    token = secrets.token_urlsafe(32)
    frappe.cache().set_value(f"wf_token:{token}", user_email, expires_in_sec=TOKEN_TTL_SECONDS)
    return token


def validate_workforce_token():
    """Auth hook: authenticate Workforce API requests via X-Workforce-Token without touching Desk sid."""
    token = frappe.get_request_header(TOKEN_HEADER)
    if not token:
        return

    user_email = frappe.cache().get_value(f"wf_token:{token}")
    if not user_email or not frappe.db.exists("User", user_email):
        frappe.throw("Invalid or expired Workforce session", frappe.AuthenticationError)

    if not frappe.db.get_value("User", user_email, "enabled"):
        frappe.throw("Invalid or expired Workforce session", frappe.AuthenticationError)

    form_dict = frappe.local.form_dict
    frappe.set_user(user_email)
    frappe.local.form_dict = form_dict
    frappe.flags.ignore_csrf = True


@frappe.whitelist(allow_guest=True)
def wf_login(usr=None, pwd=None, email=None, password=None):
    username = (usr or email or "").strip()
    secret = pwd or password or ""
    if not username or not secret:
        frappe.throw("Email/username and password are required.", frappe.AuthenticationError)

    user_name = frappe.db.get_value("User", {"name": username}, "name")
    if not user_name:
        user_name = frappe.db.get_value("User", {"email": username}, "name")
    if not user_name or not frappe.db.get_value("User", user_name, "enabled"):
        frappe.throw("Invalid login credentials.", frappe.AuthenticationError)

    tracker = LoginAttemptTracker(
        key=f"workforce:{user_name}",
        max_consecutive_login_attempts=MAX_LOGIN_ATTEMPTS,
        lock_interval=LOGIN_LOCK_SECONDS,
    )
    if not tracker.is_user_allowed():
        frappe.throw(
            "Too many failed sign-in attempts. Please try again in a few minutes.",
            frappe.AuthenticationError,
        )
    try:
        check_password(user_name, secret)
    except frappe.AuthenticationError:
        tracker.add_failure_attempt()
        frappe.throw("Invalid login credentials.", frappe.AuthenticationError)
    tracker.add_success_attempt()

    token = _issue_workforce_token(user_name)
    ctx = _build_user_context(user_name)
    ctx["token"] = token
    ctx["authenticated"] = True
    return ctx


@frappe.whitelist(allow_guest=True)
def wf_verify_otp(mobile_number, otp):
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
        frappe.db.commit()
        user_email = emp_doc.user

    token = _issue_workforce_token(user_email)
    ctx = _build_user_context(user_email)
    ctx["token"] = token
    ctx["authenticated"] = True
    return ctx


@frappe.whitelist(allow_guest=True)
def wf_logout():
    token = frappe.get_request_header(TOKEN_HEADER)
    if token:
        frappe.cache().delete_value(f"wf_token:{token}")
    return {"logged_out": True}


@frappe.whitelist(allow_guest=True)
def wf_me():
    token = frappe.get_request_header(TOKEN_HEADER)
    if not token:
        return {"authenticated": False, "user": "Guest", "roles": [], "primary_role": None}

    user_email = frappe.cache().get_value(f"wf_token:{token}")
    if not user_email or not frappe.db.exists("User", user_email):
        return {"authenticated": False, "user": "Guest", "roles": [], "primary_role": None}

    if not frappe.db.get_value("User", user_email, "enabled"):
        return {"authenticated": False, "user": "Guest", "roles": [], "primary_role": None}

    ctx = _build_user_context(user_email)
    ctx["authenticated"] = True
    return ctx
