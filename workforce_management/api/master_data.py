import json
import frappe


ADMIN_ROLES = {"Administrator", "System Manager"}
ADMIN_OR_DIRECTOR_ROLES = {"Administrator", "System Manager", "Director"}


def check_app_permission():
    return frappe.session.user != "Guest"


def _require_authenticated():
    if frappe.session.user == "Guest":
        frappe.throw("Authentication required.", frappe.PermissionError)


def _require_admin():
    _require_authenticated()
    if frappe.session.user == "Administrator":
        return
    user_roles = set(frappe.get_roles(frappe.session.user))
    if not (user_roles & ADMIN_ROLES):
        frappe.throw("Administrator access required for this action.", frappe.PermissionError)


def _require_admin_or_director():
    _require_authenticated()
    if frappe.session.user == "Administrator":
        return
    user_roles = set(frappe.get_roles(frappe.session.user))
    if not (user_roles & ADMIN_OR_DIRECTOR_ROLES):
        frappe.throw("Administrator or Director access required for this action.", frappe.PermissionError)


def _parse_payload(data):
    if isinstance(data, str):
        return json.loads(data)
    return dict(data or {})


def _save_doc(doctype, data, allowed_fields):
    _require_admin()
    payload = _parse_payload(data)
    name = payload.get("name")

    if name and frappe.db.exists(doctype, name):
        doc = frappe.get_doc(doctype, name)
    else:
        doc = frappe.new_doc(doctype)

    for field in allowed_fields:
        if field in payload:
            doc.set(field, payload[field])

    doc.save()
    frappe.db.commit()
    return doc.as_dict()


def _delete_doc(doctype, name):
    _require_admin()
    if not name or not frappe.db.exists(doctype, name):
        frappe.throw(f"{doctype} '{name}' not found.", frappe.DoesNotExistError)
    frappe.delete_doc(doctype, name)
    frappe.db.commit()
    return {"deleted": True, "name": name}


@frappe.whitelist(allow_guest=True)
def get_current_user_context():
    user = frappe.session.user
    if user == "Guest":
        return {"user": "Guest", "roles": [], "primary_role": None}

    roles = frappe.get_roles(user)
    full_name = frappe.db.get_value("User", user, "full_name") or user
    priority = ["Administrator", "System Manager", "Director", "Supervisor", "Field Employee"]
    primary_role = next((r for r in priority if r in roles), "Field Employee")
    if primary_role == "System Manager":
        primary_role = "Administrator"

    employee = frappe.db.get_value(
        "WF Employee",
        {"user": user},
        ["name", "employee_code", "full_name", "system_role", "classification", "subcontractor", "status"],
        as_dict=True,
    )
    if employee and employee.get("subcontractor"):
        employee["subcontractor_name"] = (
            frappe.db.get_value("WF Subcontractor", employee["subcontractor"], "company_name")
            or employee["subcontractor"]
        )

    return {
        "user": user,
        "full_name": full_name,
        "roles": roles,
        "primary_role": primary_role,
        "employee": employee,
    }


@frappe.whitelist()
def get_master_data_overview():
    _require_admin_or_director()
    return {
        "clients": frappe.db.count("WF Client"),
        "active_clients": frappe.db.count("WF Client", {"status": "Active"}),
        "projects": frappe.db.count("WF Project"),
        "active_projects": frappe.db.count("WF Project", {"status": "In Progress"}),
        "sites": frappe.db.count("WF Project Site"),
        "active_sites": frappe.db.count("WF Project Site", {"status": "Active"}),
        "activities": frappe.db.count("WF Activity"),
        "work_orders": frappe.db.count("WF Work Order"),
        "open_work_orders": frappe.db.count("WF Work Order", {"status": ["in", ["Open", "In Progress"]]}),
        "materials": frappe.db.count("WF Material"),
        "subcontractors": frappe.db.count("WF Subcontractor"),
        "employees": frappe.db.count("WF Employee"),
        "active_employees": frappe.db.count("WF Employee", {"status": "Active"}),
    }


# ---------------- Clients ----------------
@frappe.whitelist()
def list_clients():
    _require_admin_or_director()
    return frappe.get_all(
        "WF Client",
        fields=[
            "name", "client_name", "status", "contact_person",
            "contact_email", "contact_phone", "tax_id", "billing_address", "modified",
        ],
        order_by="modified desc",
    )


@frappe.whitelist()
def save_client(data):
    return _save_doc(
        "WF Client",
        data,
        ["client_name", "status", "contact_person", "contact_email", "contact_phone", "tax_id", "billing_address"],
    )


@frappe.whitelist()
def delete_client(name):
    return _delete_doc("WF Client", name)


# ---------------- Subcontractors ----------------
SUBCONTRACTOR_FIELDS = [
    "company_name",
    "contact_person",
    "mobile",
    "email",
    "gstin",
    "bank_details",
    "default_billing_basis",
    "status",
    "notes",
]


@frappe.whitelist()
def get_subcontractors(status=None):
    _require_admin_or_director()
    filters = {}
    if status:
        filters["status"] = status
    rows = frappe.get_all(
        "WF Subcontractor",
        filters=filters,
        fields=["name", *SUBCONTRACTOR_FIELDS, "modified"],
        order_by="modified desc",
    )
    headcounts = {}
    for emp in frappe.get_all(
        "WF Employee",
        filters={"status": "Active", "classification": "Contract", "subcontractor": ["!=", ""]},
        fields=["subcontractor"],
    ):
        sc = emp.get("subcontractor")
        if sc:
            headcounts[sc] = headcounts.get(sc, 0) + 1
    for r in rows:
        r["active_headcount"] = headcounts.get(r["name"], 0)
    return rows


@frappe.whitelist()
def create_subcontractor(data):
    _require_admin_or_director()
    payload = _parse_payload(data)
    doc = frappe.new_doc("WF Subcontractor")
    for field in SUBCONTRACTOR_FIELDS:
        if field in payload:
            doc.set(field, payload[field])
    doc.insert(ignore_permissions=True)
    frappe.db.commit()
    res = doc.as_dict()
    res["active_headcount"] = 0
    return res


@frappe.whitelist()
def update_subcontractor(data):
    _require_admin_or_director()
    payload = _parse_payload(data)
    name = payload.get("name")
    if not name or not frappe.db.exists("WF Subcontractor", name):
        frappe.throw(f"WF Subcontractor '{name}' not found.", frappe.DoesNotExistError)
    doc = frappe.get_doc("WF Subcontractor", name)
    for field in SUBCONTRACTOR_FIELDS:
        if field in payload and field != "company_name":
            doc.set(field, payload[field])
    doc.save(ignore_permissions=True)
    frappe.db.commit()
    res = doc.as_dict()
    res["active_headcount"] = frappe.db.count(
        "WF Employee",
        {"status": "Active", "classification": "Contract", "subcontractor": doc.name},
    )
    return res


@frappe.whitelist()
def delete_subcontractor(name):
    _require_admin_or_director()
    if not name or not frappe.db.exists("WF Subcontractor", name):
        frappe.throw(f"WF Subcontractor '{name}' not found.", frappe.DoesNotExistError)
    linked = frappe.db.count("WF Employee", {"subcontractor": name})
    if linked:
        frappe.throw(
            f"Cannot delete subcontractor '{name}' because {linked} employee(s) are linked to it. Unlink them first."
        )
    frappe.delete_doc("WF Subcontractor", name, ignore_permissions=True)
    frappe.db.commit()
    return {"deleted": True, "name": name}


# ---------------- Projects ----------------
@frappe.whitelist()
def list_projects():
    _require_admin_or_director()
    return frappe.get_all(
        "WF Project",
        fields=["name", "project_name", "client", "status", "start_date", "end_date", "description", "modified"],
        order_by="modified desc",
    )


@frappe.whitelist()
def save_project(data):
    return _save_doc(
        "WF Project",
        data,
        ["project_name", "client", "status", "start_date", "end_date", "description"],
    )


@frappe.whitelist()
def delete_project(name):
    return _delete_doc("WF Project", name)


# ---------------- Project Sites ----------------
@frappe.whitelist()
def list_sites():
    _require_admin_or_director()
    return frappe.get_all(
        "WF Project Site",
        fields=[
            "name", "site_name", "project", "assigned_supervisor",
            "status", "latitude", "longitude", "geofence_radius_m", "address", "modified",
        ],
        order_by="modified desc",
    )


@frappe.whitelist()
def save_site(data):
    return _save_doc(
        "WF Project Site",
        data,
        ["site_name", "project", "assigned_supervisor", "status", "latitude", "longitude", "geofence_radius_m", "address"],
    )


@frappe.whitelist()
def delete_site(name):
    return _delete_doc("WF Project Site", name)


@frappe.whitelist()
def list_supervisor_users():
    _require_admin_or_director()
    emp_users = frappe.get_all(
        "WF Employee",
        filters={"user": ["!=", ""]},
        pluck="user",
    )
    role_users = frappe.get_all(
        "Has Role",
        filters={
            "parenttype": "User",
            "role": ["in", ["Field Employee", "Supervisor", "Director"]],
        },
        pluck="parent",
    )
    wf_users = sorted({u for u in (emp_users + role_users) if u and u not in ("Administrator", "Guest")})
    if not wf_users:
        return []
    return frappe.get_all(
        "User",
        filters={"enabled": 1, "name": ["in", wf_users]},
        fields=["name", "full_name", "email"],
        order_by="full_name asc",
    )


# ---------------- Activities & Rates ----------------
@frappe.whitelist()
def list_activities():
    _require_admin_or_director()
    return frappe.get_all(
        "WF Activity",
        fields=["name", "activity_name", "category", "status", "uom", "standard_rate", "description", "modified"],
        order_by="modified desc",
    )


@frappe.whitelist()
def save_activity(data):
    return _save_doc(
        "WF Activity",
        data,
        ["activity_name", "category", "status", "uom", "standard_rate", "description"],
    )


@frappe.whitelist()
def delete_activity(name):
    return _delete_doc("WF Activity", name)


# ---------------- Work Orders ----------------
@frappe.whitelist()
def list_work_orders():
    _require_admin_or_director()
    return frappe.get_all(
        "WF Work Order",
        fields=[
            "name", "work_order_title", "project", "site", "status",
            "billing_basis", "activity", "target_quantity", "uom",
            "start_date", "due_date", "notes", "modified",
        ],
        order_by="modified desc",
    )


@frappe.whitelist()
def save_work_order(data):
    return _save_doc(
        "WF Work Order",
        data,
        [
            "work_order_title", "project", "site", "status", "billing_basis",
            "activity", "target_quantity", "uom", "start_date", "due_date", "notes",
        ],
    )


@frappe.whitelist()
def delete_work_order(name):
    return _delete_doc("WF Work Order", name)


# ---------------- Materials Catalogue ----------------
@frappe.whitelist()
def list_materials():
    _require_admin_or_director()
    return frappe.get_all(
        "WF Material",
        fields=["name", "material_code", "material_name", "category", "status", "uom", "standard_unit_cost", "modified"],
        order_by="modified desc",
    )


@frappe.whitelist()
def save_material(data):
    return _save_doc(
        "WF Material",
        data,
        ["material_code", "material_name", "category", "status", "uom", "standard_unit_cost"],
    )


@frappe.whitelist()
def delete_material(name):
    return _delete_doc("WF Material", name)


# ---------------- Employees ----------------
@frappe.whitelist()
def list_employees():
    _require_admin_or_director()
    employees = frappe.get_all(
        "WF Employee",
        fields=[
            "name", "employee_code", "full_name", "mobile_number", "email", "user",
            "system_role", "classification", "subcontractor", "trade_roles", "pay_basis", "pay_rate",
            "supervisor", "status", "modified",
        ],
        order_by="modified desc",
    )
    subcontractor_names = {
        s["name"]: s["company_name"]
        for s in frappe.get_all("WF Subcontractor", fields=["name", "company_name"])
    }
    site_rows = frappe.get_all(
        "WF Employee Site",
        fields=["parent", "site", "site_name"],
    )
    sites_by_emp = {}
    for row in site_rows:
        sites_by_emp.setdefault(row.parent, []).append({"site": row.site, "site_name": row.site_name})

    for emp in employees:
        emp["assigned_sites"] = sites_by_emp.get(emp["name"], [])
        sc = emp.get("subcontractor") or ""
        emp["subcontractor_name"] = subcontractor_names.get(sc, sc) if sc else ""

    return employees


@frappe.whitelist()
def save_employee(data):
    _require_admin()
    payload = _parse_payload(data)
    name = payload.get("name")

    if name and frappe.db.exists("WF Employee", name):
        doc = frappe.get_doc("WF Employee", name)
    else:
        doc = frappe.new_doc("WF Employee")

    fields = [
        "employee_code", "full_name", "mobile_number", "email", "user",
        "system_role", "classification", "subcontractor", "trade_roles", "pay_basis",
        "pay_rate", "supervisor", "status",
    ]
    for f in fields:
        if f in payload:
            doc.set(f, payload[f])

    if doc.classification != "Contract":
        doc.subcontractor = None
    elif not doc.subcontractor:
        doc.subcontractor = None

    if "assigned_sites" in payload and isinstance(payload["assigned_sites"], list):
        doc.set("assigned_sites", [])
        for s in payload["assigned_sites"]:
            site_id = s.get("site") if isinstance(s, dict) else s
            if site_id:
                doc.append("assigned_sites", {"site": site_id})

    doc.save()
    password = (payload.get("password") or "").strip()
    if password and doc.user and frappe.db.exists("User", doc.user):
        from frappe.utils.password import update_password

        update_password(doc.user, password)
    frappe.db.commit()
    return doc.as_dict()


@frappe.whitelist()
def delete_employee(name):
    _require_admin()
    if not name or not frappe.db.exists("WF Employee", name):
        frappe.throw(f"WF Employee '{name}' not found.", frappe.DoesNotExistError)

    emp = frappe.get_doc("WF Employee", name)
    linked_user = emp.user
    if linked_user in ("Administrator", "Guest", frappe.session.user):
        frappe.throw("You cannot delete your own employee account or core system accounts.")

    if frappe.db.exists("WF Payslip", {"employee": name, "status": ["in", ["Approved", "Paid"]]}):
        frappe.throw(
            f"{emp.full_name} has approved or paid payslips, so the record must be kept. "
            "Set the employee to Inactive instead."
        )

    if linked_user:
        try:
            frappe.sessions.clear_sessions(user=linked_user)
        except Exception:
            pass

    frappe.delete_doc("WF Employee", name, force=True, ignore_permissions=True)

    if (
        linked_user
        and linked_user not in ("Administrator", "Guest", frappe.session.user)
        and frappe.db.exists("User", linked_user)
        and not frappe.db.exists("WF Employee", {"user": linked_user})
    ):
        frappe.delete_doc("User", linked_user, force=True, ignore_permissions=True)

    frappe.db.commit()
    return {"deleted": True, "name": name, "deleted_user": linked_user}
