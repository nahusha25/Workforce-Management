import re
import secrets
import frappe
from workforce_management.auth import wf_login, wf_logout, wf_verify_otp
from workforce_management.api.master_data import get_current_user_context, _require_authenticated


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


@frappe.whitelist(allow_guest=True)
def login_with_email(email, password):
    return wf_login(usr=email, pwd=password)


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

    cache = frappe.cache()
    otp = f"{secrets.randbelow(1000000):06d}"
    cache.set_value(
        f"wf_otp:{emp.name}",
        {"otp": otp, "employee": emp.name, "mobile": mobile, "attempts": 0},
        expires_in_sec=300,
    )

    print(f"[Workforce OTP] {emp.employee_code} ({mobile}) -> {otp}")
    frappe.logger("workforce_management").info(f"Dev OTP for {emp.employee_code} ({mobile}): {otp}")

    return {
        "sent": True,
        "mode": "Dev Toast",
        "expires_in": 300,
        "masked_mobile": _mask_mobile(mobile),
        "dev_otp": otp,
    }


@frappe.whitelist(allow_guest=True)
def verify_mobile_otp(mobile_number, otp):
    return wf_verify_otp(mobile_number=mobile_number, otp=otp)


@frappe.whitelist(allow_guest=True)
def logout():
    return wf_logout()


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
