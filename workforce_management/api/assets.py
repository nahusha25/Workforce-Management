import frappe
from frappe.utils import now_datetime
from workforce_management.api.attendance import (
    SUPERVISOR_ROLES,
    _get_current_employee,
    _require_supervisor_or_above,
)
from workforce_management.api.master_data import _parse_payload, _require_authenticated
from workforce_management.api.work_log import _save_image_file


def _log_asset_movement(
    asset_name,
    action_type,
    employee=None,
    site=None,
    condition_on_action=None,
    photo=None,
    remarks="",
):
    mov = frappe.new_doc("WF Asset Movement")
    mov.asset = asset_name
    mov.action_type = action_type
    mov.employee = employee
    mov.site = site
    mov.condition_on_action = condition_on_action or ""
    mov.remarks = (remarks or "").strip()
    mov.performed_by = frappe.session.user
    mov.action_date = now_datetime()
    mov.insert(ignore_permissions=True)

    if photo:
        saved_url = _save_image_file(photo, "WF Asset Movement", mov.name, "asset_action")
        if saved_url:
            mov.photo = saved_url
            mov.save(ignore_permissions=True)

    return mov


@frappe.whitelist()
def get_assets(site=None, status=None, category=None, search=None):
    _require_supervisor_or_above()

    filters = {}
    if site == "__WAREHOUSE__":
        filters["location_type"] = "Central Warehouse"
    elif site:
        filters["current_site"] = site
    if status:
        filters["current_status"] = status
    if category:
        filters["category"] = category

    assets = frappe.get_all(
        "WF Asset",
        filters=filters,
        fields=[
            "name",
            "asset_code",
            "asset_name",
            "category",
            "serial_number",
            "manufacturer",
            "model_name",
            "purchase_date",
            "purchase_cost",
            "warranty_expiry",
            "current_status",
            "location_type",
            "current_site",
            "current_site_name",
            "assigned_employee",
            "assigned_employee_name",
            "condition",
            "asset_photo",
            "notes",
        ],
        order_by="modified desc",
    )

    for a in assets:
        if a.get("current_status") == "Available":
            a["assigned_employee"] = None
            a["assigned_employee_name"] = ""

    if search:
        q = search.strip().lower()
        assets = [
            a
            for a in assets
            if q in (a.get("asset_code") or "").lower()
            or q in (a.get("asset_name") or "").lower()
            or q in (a.get("serial_number") or "").lower()
            or q in (a.get("assigned_employee_name") or "").lower()
            or q in (a.get("current_site_name") or "").lower()
        ]

    all_assets = frappe.get_all("WF Asset", fields=["current_status"])
    summary = {
        "total": len(all_assets),
        "available": sum(1 for a in all_assets if a.get("current_status") == "Available"),
        "assigned": sum(1 for a in all_assets if a.get("current_status") == "Assigned"),
        "maintenance_or_damaged": sum(
            1 for a in all_assets if a.get("current_status") in ("Under Maintenance", "Damaged", "Lost")
        ),
    }

    sites = frappe.get_all(
        "WF Project Site",
        filters={"status": "Active"},
        fields=["name", "site_name"],
        order_by="site_name asc",
    )
    employees = frappe.get_all(
        "WF Employee",
        filters={"status": "Active", "system_role": ["in", ["Field Employee", "Supervisor"]]},
        fields=["name", "employee_code", "full_name", "trade_roles", "system_role"],
        order_by="full_name asc",
    )

    return {
        "summary": summary,
        "assets": assets,
        "sites": sites,
        "employees": employees,
    }


@frappe.whitelist()
def get_my_assigned_assets():
    emp_doc = _get_current_employee(require_active=False)
    assets = frappe.get_all(
        "WF Asset",
        filters={
            "assigned_employee": emp_doc.name,
            "current_status": ["in", ["Assigned", "Under Maintenance", "Damaged"]],
        },
        fields=[
            "name",
            "asset_code",
            "asset_name",
            "category",
            "serial_number",
            "manufacturer",
            "model_name",
            "current_status",
            "location_type",
            "current_site",
            "current_site_name",
            "condition",
            "asset_photo",
            "notes",
        ],
        order_by="modified desc",
    )
    return {
        "employee": {
            "name": emp_doc.name,
            "employee_code": emp_doc.employee_code,
            "full_name": emp_doc.full_name,
        },
        "assets": assets,
    }


@frappe.whitelist()
def save_asset(data=None):
    _require_supervisor_or_above()
    payload = _parse_payload(data)

    asset_name = payload.get("name")
    is_new = not (asset_name and frappe.db.exists("WF Asset", asset_name))

    if is_new:
        if not payload.get("asset_code") or not payload.get("asset_name"):
            frappe.throw("Asset Code and Asset Name are required.")
        doc = frappe.new_doc("WF Asset")
        doc.asset_code = payload["asset_code"].strip()
    else:
        doc = frappe.get_doc("WF Asset", asset_name)

    for field in (
        "asset_name",
        "category",
        "serial_number",
        "manufacturer",
        "model_name",
        "purchase_date",
        "warranty_expiry",
        "condition",
        "notes",
    ):
        if field in payload:
            setattr(doc, field, payload.get(field) or None if field in ("purchase_date", "warranty_expiry") else payload.get(field))

    if "purchase_cost" in payload:
        doc.purchase_cost = float(payload.get("purchase_cost") or 0)

    if "current_site" in payload:
        doc.current_site = payload.get("current_site") or None
        doc.location_type = "Project Site" if doc.current_site else "Central Warehouse"
    elif "location_type" in payload:
        doc.location_type = payload.get("location_type") or "Central Warehouse"

    if is_new:
        doc.current_status = payload.get("current_status") or "Available"
        doc.insert(ignore_permissions=True)
        _log_asset_movement(
            doc.name,
            "Registered",
            site=doc.current_site,
            condition_on_action=doc.condition,
            remarks="Asset registered in system",
        )
    else:
        doc.save(ignore_permissions=True)

    if payload.get("asset_photo"):
        saved_url = _save_image_file(payload.get("asset_photo"), "WF Asset", doc.name, "asset")
        if saved_url and saved_url != doc.asset_photo:
            doc.asset_photo = saved_url
            doc.save(ignore_permissions=True)

    frappe.db.commit()
    return doc.as_dict()


@frappe.whitelist()
def issue_asset(
    payload=None,
    asset=None,
    employee=None,
    site=None,
    condition=None,
    remarks="",
    photo=None,
):
    _require_supervisor_or_above()
    data = _parse_payload(payload) if payload is not None else {}

    asset = asset or data.get("asset")
    employee = employee or data.get("employee")
    site = site if site is not None else data.get("site")
    condition = condition or data.get("condition")
    remarks = (remarks or data.get("remarks") or "").strip()
    photo = photo or data.get("photo")

    if not asset or not frappe.db.exists("WF Asset", asset):
        frappe.throw("Asset not found.", frappe.DoesNotExistError)
    if not employee or not frappe.db.exists("WF Employee", employee):
        frappe.throw("Please select a valid employee.")

    emp_role = frappe.db.get_value("WF Employee", employee, "system_role")
    if emp_role not in ("Field Employee", "Supervisor"):
        frappe.throw("Tools and assets can only be assigned to Field Employees or Supervisors.")

    doc = frappe.get_doc("WF Asset", asset)
    if doc.current_status != "Available":
        frappe.throw(
            f"Asset '{doc.asset_code}' cannot be issued because its current status is '{doc.current_status}'."
        )

    doc.current_status = "Assigned"
    doc.assigned_employee = employee
    if site:
        doc.current_site = site
        doc.location_type = "Project Site"
    if condition:
        doc.condition = condition
    doc.save(ignore_permissions=True)

    mov = _log_asset_movement(
        doc.name,
        "Issued",
        employee=employee,
        site=doc.current_site,
        condition_on_action=doc.condition,
        photo=photo,
        remarks=remarks or f"Issued to {doc.assigned_employee_name or employee}",
    )
    frappe.db.commit()
    return {"asset": doc.as_dict(), "movement": mov.as_dict()}


@frappe.whitelist()
def return_asset(
    payload=None,
    asset=None,
    condition=None,
    site=None,
    remarks="",
    photo=None,
):
    _require_supervisor_or_above()
    data = _parse_payload(payload) if payload is not None else {}

    asset = asset or data.get("asset")
    condition = condition or data.get("condition") or "Good"
    site = site if site is not None else data.get("site")
    remarks = (remarks or data.get("remarks") or "").strip()
    photo = photo or data.get("photo")

    if not asset or not frappe.db.exists("WF Asset", asset):
        frappe.throw("Asset not found.", frappe.DoesNotExistError)

    doc = frappe.get_doc("WF Asset", asset)
    if not doc.assigned_employee and doc.current_status not in ("Assigned", "Under Maintenance"):
        frappe.throw(f"Asset '{doc.asset_code}' is not currently assigned out.")

    prev_employee = doc.assigned_employee
    doc.assigned_employee = None
    doc.assigned_employee_name = ""
    doc.condition = condition
    doc.current_status = "Damaged" if condition in ("Damaged", "Unusable") else "Available"

    if site == "__WAREHOUSE__" or site == "":
        doc.current_site = None
        doc.location_type = "Central Warehouse"
    elif site:
        doc.current_site = site
        doc.location_type = "Project Site"

    doc.save(ignore_permissions=True)

    mov = _log_asset_movement(
        doc.name,
        "Returned",
        employee=prev_employee,
        site=doc.current_site,
        condition_on_action=condition,
        photo=photo,
        remarks=remarks or f"Returned in '{condition}' condition",
    )
    frappe.db.commit()
    return {"asset": doc.as_dict(), "movement": mov.as_dict()}


@frappe.whitelist()
def log_asset_issue(
    payload=None,
    asset=None,
    action_type=None,
    remarks="",
    photo=None,
    site=None,
    condition=None,
):
    _require_authenticated()
    data = _parse_payload(payload) if payload is not None else {}

    asset = asset or data.get("asset")
    action_type = action_type or data.get("action_type")
    remarks = (remarks or data.get("remarks") or "").strip()
    photo = photo or data.get("photo")
    site = site if site is not None else data.get("site")
    condition = condition or data.get("condition")

    if not asset or not frappe.db.exists("WF Asset", asset):
        frappe.throw("Asset not found.", frappe.DoesNotExistError)

    doc = frappe.get_doc("WF Asset", asset)

    # Check permissions: Supervisor+ OR currently assigned Field Employee
    roles = set(frappe.get_roles(frappe.session.user))
    is_supervisor = frappe.session.user == "Administrator" or bool(roles & SUPERVISOR_ROLES)
    if not is_supervisor:
        emp_name = frappe.db.get_value("WF Employee", {"user": frappe.session.user}, "name")
        if not emp_name or doc.assigned_employee != emp_name:
            frappe.throw("You can only report issues on assets currently assigned to you.", frappe.PermissionError)
        if action_type not in ("Maintenance Start", "Reported Damaged", "Reported Lost"):
            frappe.throw("Only supervisors can complete maintenance or move assets.", frappe.PermissionError)

    valid_actions = {
        "Maintenance Start",
        "Maintenance Complete",
        "Reported Damaged",
        "Reported Lost",
        "Transferred",
    }
    if action_type not in valid_actions:
        frappe.throw(f"Invalid action_type '{action_type}'.")

    if action_type in ("Reported Damaged", "Reported Lost", "Maintenance Start") and not remarks:
        frappe.throw("Please provide remarks describing the issue or maintenance reason.")

    emp_for_log = doc.assigned_employee

    if action_type == "Maintenance Start":
        doc.current_status = "Under Maintenance"
        if condition:
            doc.condition = condition
    elif action_type == "Maintenance Complete":
        doc.current_status = "Assigned" if doc.assigned_employee else "Available"
        doc.condition = condition or "Good"
    elif action_type == "Reported Damaged":
        doc.current_status = "Damaged"
        doc.condition = condition or "Damaged"
    elif action_type == "Reported Lost":
        doc.current_status = "Lost"
    elif action_type == "Transferred":
        if not is_supervisor:
            frappe.throw("Only Supervisors or Administrators can transfer asset locations.", frappe.PermissionError)
        if site == "__WAREHOUSE__" or not site:
            doc.current_site = None
            doc.location_type = "Central Warehouse"
        else:
            doc.current_site = site
            doc.location_type = "Project Site"

    doc.save(ignore_permissions=True)

    mov = _log_asset_movement(
        doc.name,
        action_type,
        employee=emp_for_log,
        site=doc.current_site,
        condition_on_action=doc.condition,
        photo=photo,
        remarks=remarks,
    )
    frappe.db.commit()
    return {"asset": doc.as_dict(), "movement": mov.as_dict()}


@frappe.whitelist()
def get_asset_history(asset):
    _require_authenticated()
    if not asset or not frappe.db.exists("WF Asset", asset):
        frappe.throw("Asset not found.", frappe.DoesNotExistError)

    doc = frappe.get_doc("WF Asset", asset)
    roles = set(frappe.get_roles(frappe.session.user))
    if frappe.session.user != "Administrator" and not (roles & SUPERVISOR_ROLES):
        emp_name = frappe.db.get_value("WF Employee", {"user": frappe.session.user}, "name")
        if not emp_name or doc.assigned_employee != emp_name:
            frappe.throw("You can only see the history of assets assigned to you.", frappe.PermissionError)
    history = frappe.get_all(
        "WF Asset Movement",
        filters={"asset": asset},
        fields=[
            "name",
            "action_type",
            "employee",
            "employee_name",
            "site",
            "site_name",
            "condition_on_action",
            "photo",
            "remarks",
            "performed_by",
            "performed_by_name",
            "action_date",
        ],
        order_by="action_date desc, creation desc",
    )
    return {"asset": doc.as_dict(), "history": history}
