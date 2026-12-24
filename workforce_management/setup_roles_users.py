import secrets
import frappe
from frappe.utils.password import update_password
from workforce_management.setup import ensure_roles


def _upsert_employee(
    employee_code,
    full_name,
    email,
    mobile_number,
    system_role,
    password,
    sites,
):
    if frappe.db.exists("WF Employee", employee_code):
        doc = frappe.get_doc("WF Employee", employee_code)
        generated_password = None
    else:
        doc = frappe.new_doc("WF Employee")
        doc.employee_code = employee_code
        # New accounts never get a shared default password.
        generated_password = None if password else secrets.token_urlsafe(12)

    doc.full_name = full_name
    doc.email = email
    doc.mobile_number = mobile_number
    doc.system_role = system_role
    doc.classification = "Regular"
    doc.pay_basis = "Monthly"
    doc.pay_rate = doc.pay_rate or 0
    doc.status = "Active"

    if sites:
        existing_sites = {r.site for r in (doc.assigned_sites or []) if r.site}
        for s in sites:
            if s not in existing_sites and frappe.db.exists("WF Project Site", s):
                doc.append("assigned_sites", {"site": s})

    doc.save(ignore_permissions=True)

    new_password = password or generated_password
    if new_password and doc.user and frappe.db.exists("User", doc.user):
        update_password(doc.user, new_password)

    return doc, generated_password


def create_default_accounts(
    admin_mobile=None,
    supervisor_mobile=None,
    admin_password=None,
    supervisor_password=None,
):
    """Idempotently create Operations Admin (EMP-ADMIN-01) and Site Supervisor (EMP-SUP-01).

    Run from the bench CLI only; it can set passwords, so it is not exposed over HTTP.
    Existing passwords are left alone unless a new one is passed. New accounts without
    a password get a random one, returned once under "generated_password".
    """
    ensure_roles()

    active_sites = frappe.get_all("WF Project Site", filters={"status": "Active"}, pluck="name")
    admin_doc, admin_generated = _upsert_employee(
        employee_code="EMP-ADMIN-01",
        full_name="Nahusha Admin",
        email="admin@workforce.local",
        mobile_number=admin_mobile or "9999900001",
        system_role="Administrator",
        password=admin_password,
        sites=active_sites,
    )

    sup_sites = ["Izensphere"] if frappe.db.exists("WF Project Site", "Izensphere") else active_sites[:1]
    sup_doc, sup_generated = _upsert_employee(
        employee_code="EMP-SUP-01",
        full_name="Rajesh Verma",
        email="rajesh.supervisor@workforce.local",
        mobile_number=supervisor_mobile or "9999900002",
        system_role="Supervisor",
        password=supervisor_password,
        sites=sup_sites,
    )

    if frappe.db.exists("WF Project Site", "Izensphere"):
        cur_sup = frappe.db.get_value("WF Project Site", "Izensphere", "assigned_supervisor")
        if not cur_sup and sup_doc.user:
            frappe.db.set_value("WF Project Site", "Izensphere", "assigned_supervisor", sup_doc.user)

    if frappe.db.exists("WF Employee", "EMP-002"):
        cur_rep = frappe.db.get_value("WF Employee", "EMP-002", "supervisor")
        if not cur_rep:
            frappe.db.set_value("WF Employee", "EMP-002", "supervisor", sup_doc.name)

    frappe.db.commit()
    return {
        "admin": {"employee": admin_doc.name, "user": admin_doc.user, "role": admin_doc.system_role, "generated_password": admin_generated},
        "supervisor": {"employee": sup_doc.name, "user": sup_doc.user, "role": sup_doc.system_role, "generated_password": sup_generated},
    }


def cleanup_orphaned_wf_users():
    """Permanently delete orphaned Workforce User records that have no linked WF Employee."""
    protected = {"Administrator", "Guest", "admin@workforce.local"}
    linked_users = set(frappe.get_all("WF Employee", pluck="user") or [])

    wf_role_users = set(
        frappe.get_all(
            "Has Role",
            filters={
                "parenttype": "User",
                "role": [
                    "in",
                    [
                        "Field Employee",
                        "Supervisor",
                        "Director",
                        "WF Field Employee",
                        "WF Supervisor",
                        "WF Admin",
                    ],
                ],
            },
            pluck="parent",
        )
        or []
    )
    stale_mobile_users = set(
        frappe.get_all("User", filters={"mobile_no": "9900020043"}, pluck="name") or []
    )

    candidates = (wf_role_users | stale_mobile_users) - protected - linked_users
    deleted = []
    for uname in sorted(candidates):
        if not frappe.db.exists("User", uname):
            continue
        try:
            frappe.sessions.clear_sessions(user=uname)
        except Exception:
            pass
        frappe.db.sql(
            "UPDATE `tabWF Project Site` SET assigned_supervisor = NULL WHERE assigned_supervisor = %s",
            (uname,),
        )
        frappe.delete_doc("User", uname, force=True, ignore_permissions=True)
        deleted.append(uname)

    frappe.db.commit()
    return {"deleted_users": deleted}


def cleanup_stale_asset_custody():
    """Clear stale assigned_employee / assigned_employee_name on Available assets."""
    stale = frappe.get_all(
        "WF Asset",
        filters={"current_status": "Available"},
        fields=["name", "asset_code", "assigned_employee", "assigned_employee_name"],
    )
    cleared = []
    for a in stale:
        if a.get("assigned_employee") or a.get("assigned_employee_name"):
            frappe.db.set_value(
                "WF Asset",
                a["name"],
                {"assigned_employee": None, "assigned_employee_name": ""},
                update_modified=False,
            )
            cleared.append(a["asset_code"] or a["name"])
    frappe.db.commit()
    return {"cleared_assets": cleared}
