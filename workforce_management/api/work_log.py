import base64
import json
import uuid
import frappe
from frappe.utils import flt, getdate, now_datetime, nowdate
from workforce_management.api.attendance import _get_current_employee
from workforce_management.api.master_data import _parse_payload, _require_authenticated


EDITABLE_STATUSES = {"Draft", "Correction Required"}
# Rows a supervisor has already decided on; resubmitting a corrected log must not change them.
LOCKED_REVIEW_STATUSES = {"Approved", "Rejected"}


def _save_image_file(image_data, doctype, docname, prefix):
    if not image_data:
        return None
    text = str(image_data).strip()
    if text.startswith("/") or text.startswith("http"):
        return text
    if not text.startswith("data:image/"):
        return None

    header, b64 = text.split(",", 1)
    ext = "jpg"
    if "png" in header:
        ext = "png"
    elif "webp" in header:
        ext = "webp"

    content = base64.b64decode(b64)
    filename = f"{prefix}_{docname}_{uuid.uuid4().hex[:8]}.{ext}"
    file_doc = frappe.get_doc(
        {
            "doctype": "File",
            "file_name": filename,
            "attached_to_doctype": doctype,
            "attached_to_name": docname,
            "content": content,
            "is_private": 0,
        }
    )
    file_doc.insert(ignore_permissions=True)
    return file_doc.file_url


@frappe.whitelist()
def get_site_material_stock(site, material, stock_ownership="Company Owned"):
    _require_authenticated()
    if not site or not material:
        return {
            "available_qty": None,
            "reorder_level": 0.0,
            "is_low_stock": False,
            "tracking_enabled": False,
        }

    ownership = stock_ownership if stock_ownership in ("Company Owned", "Client Supplied") else "Company Owned"
    if frappe.db.exists("DocType", "WF Site Stock"):
        row = frappe.db.get_value(
            "WF Site Stock",
            {"site": site, "material": material, "stock_ownership": ownership},
            ["current_qty", "reorder_level", "is_low_stock"],
            as_dict=True,
        )
        return {
            "available_qty": float(row.get("current_qty") or 0) if row else 0.0,
            "reorder_level": float(row.get("reorder_level") or 0) if row else 0.0,
            "is_low_stock": bool(row.get("is_low_stock")) if row else False,
            "stock_ownership": ownership,
            "tracking_enabled": True,
        }

    return {
        "available_qty": None,
        "reorder_level": 0.0,
        "is_low_stock": False,
        "tracking_enabled": False,
    }


def _serialize_daily_log(log_name):
    if not log_name or not frappe.db.exists("WF Daily Work Log", log_name):
        return None

    log_doc = frappe.get_doc("WF Daily Work Log", log_name)
    activity_lines = frappe.get_all(
        "WF Work Activity Line",
        filters={"daily_work_log": log_doc.name},
        fields=[
            "name",
            "daily_work_log",
            "work_order",
            "work_order_title",
            "activity",
            "activity_name",
            "unit_of_measure",
            "total_quantity",
            "start_photo",
            "progress_photo",
            "end_photo",
            "review_status",
            "review_remarks",
        ],
        order_by="creation asc",
    )

    for line in activity_lines:
        line_doc = frappe.get_doc("WF Work Activity Line", line["name"])
        line["measurements"] = [
            {
                "name": m.name,
                "start_point": m.start_point,
                "end_point": m.end_point,
                "quantity": float(m.quantity or 0),
                "remarks": m.remarks or "",
            }
            for m in (line_doc.measurements or [])
        ]

    material_entries = frappe.get_all(
        "WF Work Material Entry",
        filters={"daily_work_log": log_doc.name},
        fields=[
            "name",
            "daily_work_log",
            "material",
            "material_name",
            "uom",
            "usage_type",
            "stock_ownership",
            "quantity",
            "unit_cost",
            "total_cost",
            "bill_photo",
            "is_high_value",
            "review_status",
            "review_remarks",
        ],
        order_by="creation asc",
    )

    audit_history = [
        {
            "name": row.name,
            "timestamp": str(row.timestamp) if row.timestamp else None,
            "actor": row.actor,
            "actor_name": row.actor_name or row.actor,
            "target_item": row.target_item,
            "action": row.action,
            "remarks": row.remarks or "",
        }
        for row in (log_doc.audit_history or [])
    ]

    return {
        "name": log_doc.name,
        "employee": log_doc.employee,
        "employee_name": log_doc.employee_name,
        "work_date": str(log_doc.work_date),
        "site": log_doc.site,
        "site_name": log_doc.site_name,
        "attendance": log_doc.attendance,
        "status": log_doc.status,
        "total_material_cost": float(log_doc.total_material_cost or 0),
        "day_verified": int(log_doc.day_verified or 0),
        "verified_by": log_doc.verified_by,
        "verified_at": str(log_doc.verified_at) if log_doc.verified_at else None,
        "remarks": log_doc.remarks or "",
        "activity_lines": activity_lines,
        "material_entries": material_entries,
        "audit_history": audit_history,
    }


@frappe.whitelist()
def get_work_log_form_context(work_date=None, site=None):
    emp_doc = _get_current_employee(require_active=False)
    target_date = work_date or nowdate()

    site_ids = [row.site for row in (emp_doc.assigned_sites or []) if row.site]
    if site_ids:
        assigned_sites = frappe.get_all(
            "WF Project Site",
            filters={"name": ["in", site_ids], "status": "Active"},
            fields=["name", "site_name", "project"],
            order_by="site_name asc",
        )
    else:
        assigned_sites = frappe.get_all(
            "WF Project Site",
            filters={"status": "Active"},
            fields=["name", "site_name", "project"],
            order_by="site_name asc",
        )

    attendance = frappe.db.get_value(
        "WF Attendance",
        {"employee": emp_doc.name, "attendance_date": target_date},
        ["name", "site", "site_name", "check_in_time", "check_out_time", "total_working_hours"],
        as_dict=True,
        order_by="check_in_time desc",
    )

    effective_site = site or (attendance.site if attendance else None) or (assigned_sites[0]["name"] if assigned_sites else None)

    wo_filters = {"status": ["in", ["Open", "In Progress"]]}
    if site_ids:
        wo_filters["site"] = ["in", site_ids]
    work_orders = frappe.get_all(
        "WF Work Order",
        filters=wo_filters,
        fields=["name", "work_order_title", "project", "site", "activity", "uom", "target_quantity", "status"],
        order_by="modified desc",
    )

    activities = frappe.get_all(
        "WF Activity",
        filters={"status": "Active"},
        fields=["name", "activity_name", "category", "uom", "standard_rate"],
        order_by="activity_name asc",
    )

    materials = frappe.get_all(
        "WF Material",
        filters={"status": "Active"},
        fields=["name", "material_code", "material_name", "category", "uom", "standard_unit_cost"],
        order_by="material_name asc",
    )

    stock_tracking_enabled = bool(frappe.db.exists("DocType", "WF Site Stock"))
    company_stock_map = {}
    client_stock_map = {}
    if stock_tracking_enabled and effective_site:
        for row in frappe.get_all(
            "WF Site Stock",
            filters={"site": effective_site},
            fields=["material", "stock_ownership", "current_qty", "reorder_level", "is_low_stock"],
        ):
            qty = float(row.get("current_qty") or 0)
            if (row.get("stock_ownership") or "Company Owned") == "Client Supplied":
                client_stock_map[row["material"]] = qty
            else:
                company_stock_map[row["material"]] = qty

    for mat in materials:
        mat["tracking_enabled"] = stock_tracking_enabled
        mat["company_available_qty"] = company_stock_map.get(mat["name"], 0.0) if stock_tracking_enabled else None
        mat["client_available_qty"] = client_stock_map.get(mat["name"], 0.0) if stock_tracking_enabled else None
        mat["available_qty"] = mat["company_available_qty"]

    log_filters = {"employee": emp_doc.name, "work_date": target_date}
    if site:
        log_filters["site"] = site
    log_name = frappe.db.get_value(
        "WF Daily Work Log",
        log_filters,
        "name",
        order_by="modified desc",
    )

    daily_log = _serialize_daily_log(log_name)

    return {
        "employee": {
            "name": emp_doc.name,
            "employee_code": emp_doc.employee_code,
            "full_name": emp_doc.full_name,
            "status": emp_doc.status,
        },
        "work_date": target_date,
        "assigned_sites": assigned_sites,
        "effective_site": daily_log["site"] if daily_log else effective_site,
        "today_attendance": attendance,
        "work_orders": work_orders,
        "activities": activities,
        "materials": materials,
        "stock_tracking_enabled": stock_tracking_enabled,
        "daily_log": daily_log,
    }


@frappe.whitelist()
def save_daily_work_log(payload=None):
    emp_doc = _get_current_employee(require_active=True)
    if emp_doc.system_role not in ("Field Employee", "Supervisor"):
        frappe.throw("Only Field Employees and Supervisors can submit daily work logs.")
    data = _parse_payload(payload)

    work_date = data.get("work_date") or nowdate()
    site = data.get("site")
    submit_flag = bool(data.get("submit"))
    remarks = (data.get("remarks") or "").strip()
    activity_lines_data = data.get("activity_lines") or []
    material_entries_data = data.get("material_entries") or []

    if isinstance(activity_lines_data, str):
        activity_lines_data = json.loads(activity_lines_data)
    if isinstance(material_entries_data, str):
        material_entries_data = json.loads(material_entries_data)

    if not site or not frappe.db.exists("WF Project Site", site):
        frappe.throw("Please select a valid project site.")
    if getdate(work_date) > getdate(nowdate()):
        frappe.throw("Work date cannot be in the future.")

    log_name = data.get("name")
    if log_name and frappe.db.exists("WF Daily Work Log", log_name):
        log_doc = frappe.get_doc("WF Daily Work Log", log_name)
        if log_doc.employee != emp_doc.name:
            frappe.throw("You can only edit your own daily work log.", frappe.PermissionError)
        if log_doc.status not in EDITABLE_STATUSES:
            frappe.throw(
                f"Daily work log in '{log_doc.status}' status cannot be edited."
            )
        if frappe.db.exists(
            "WF Daily Work Log",
            {
                "employee": emp_doc.name,
                "work_date": log_doc.work_date,
                "site": site,
                "name": ["!=", log_doc.name],
            },
        ):
            frappe.throw("You already have a work log for this site on this date.")
    else:
        existing_name = frappe.db.get_value(
            "WF Daily Work Log",
            {"employee": emp_doc.name, "work_date": work_date, "site": site},
            "name",
        )
        if existing_name:
            log_doc = frappe.get_doc("WF Daily Work Log", existing_name)
            if log_doc.status not in EDITABLE_STATUSES:
                frappe.throw(
                    f"Daily work log in '{log_doc.status}' status cannot be edited."
                )
        else:
            log_doc = frappe.new_doc("WF Daily Work Log")
            log_doc.employee = emp_doc.name
            log_doc.work_date = work_date

    previous_status = log_doc.status or "Draft"
    log_doc.site = site
    log_doc.remarks = remarks

    attendance_name = data.get("attendance")
    if attendance_name and frappe.db.get_value("WF Attendance", attendance_name, "employee") != emp_doc.name:
        attendance_name = None
    if not attendance_name:
        attendance_name = frappe.db.get_value(
            "WF Attendance",
            {"employee": emp_doc.name, "attendance_date": work_date, "site": site},
            "name",
            order_by="check_in_time desc",
        ) or frappe.db.get_value(
            "WF Attendance",
            {"employee": emp_doc.name, "attendance_date": work_date},
            "name",
            order_by="check_in_time desc",
        )
    log_doc.attendance = attendance_name

    if submit_flag:
        if not activity_lines_data:
            frappe.throw("Add at least one work activity line before submitting for verification.")
        for idx, line in enumerate(activity_lines_data, start=1):
            if sum(flt(m.get("quantity")) for m in line.get("measurements") or []) <= 0:
                frappe.throw(f"Activity #{idx} needs at least one measurement with a quantity.")
        for idx, mat in enumerate(material_entries_data, start=1):
            if mat.get("usage_type") == "Local Purchase" and not mat.get("bill_photo"):
                frappe.throw(f"Bill photo is required for Local Purchase material row #{idx}.")

    if log_doc.is_new():
        log_doc.status = "Draft"
        log_doc.insert(ignore_permissions=True)
    else:
        log_doc.save(ignore_permissions=True)

    # Sync Activity Lines
    existing_lines = {
        row.name: row.review_status
        for row in frappe.get_all(
            "WF Work Activity Line",
            filters={"daily_work_log": log_doc.name},
            fields=["name", "review_status"],
        )
    }
    existing_line_names = set(existing_lines)
    kept_line_names = {n for n, status in existing_lines.items() if status in LOCKED_REVIEW_STATUSES}

    for line_data in activity_lines_data:
        if not line_data.get("work_order") or not line_data.get("activity"):
            frappe.throw("Each activity line requires a Work Order and an Activity.")

        line_name = line_data.get("name")
        if existing_lines.get(line_name) in LOCKED_REVIEW_STATUSES:
            continue
        if line_name and line_name in existing_line_names:
            line_doc = frappe.get_doc("WF Work Activity Line", line_name)
            kept_line_names.add(line_name)
        else:
            line_doc = frappe.new_doc("WF Work Activity Line")
            line_doc.daily_work_log = log_doc.name

        line_doc.work_order = line_data["work_order"]
        line_doc.activity = line_data["activity"]
        if line_data.get("unit_of_measure"):
            line_doc.unit_of_measure = line_data["unit_of_measure"]

        line_doc.set("measurements", [])
        for m in line_data.get("measurements") or []:
            start_pt = str(m.get("start_point") or "").strip()
            end_pt = str(m.get("end_point") or "").strip()
            qty = float(m.get("quantity") or 0)
            if qty < 0:
                frappe.throw("Measurement quantity cannot be negative.")
            if not start_pt or not end_pt:
                frappe.throw("Start Point and End Point are required for all measurement rows.")
            line_doc.append(
                "measurements",
                {
                    "start_point": start_pt,
                    "end_point": end_pt,
                    "quantity": qty,
                    "remarks": (m.get("remarks") or "").strip(),
                },
            )

        if submit_flag and line_doc.review_status == "Correction Required":
            line_doc.review_status = "Pending"
            line_doc.review_remarks = ""

        if line_doc.is_new():
            line_doc.insert(ignore_permissions=True)
        else:
            line_doc.save(ignore_permissions=True)

        # Save photos after docname exists
        photo_changed = False
        for photo_field in ("start_photo", "progress_photo", "end_photo"):
            val = line_data.get(photo_field)
            if val is not None:
                saved_url = _save_image_file(val, "WF Work Activity Line", line_doc.name, photo_field)
                if saved_url != line_doc.get(photo_field):
                    line_doc.set(photo_field, saved_url)
                    photo_changed = True
        if photo_changed:
            line_doc.save(ignore_permissions=True)

    for old_line in existing_line_names - kept_line_names:
        frappe.delete_doc("WF Work Activity Line", old_line, ignore_permissions=True)

    # Sync Material Entries
    existing_mats = {
        row.name: row
        for row in frappe.get_all(
            "WF Work Material Entry",
            filters={"daily_work_log": log_doc.name},
            fields=["name", "review_status", "total_cost"],
        )
    }
    existing_mat_names = set(existing_mats)
    kept_mat_names = {n for n, row in existing_mats.items() if row.review_status in LOCKED_REVIEW_STATUSES}
    total_material_cost = sum(flt(existing_mats[n].total_cost) for n in kept_mat_names)

    for mat_data in material_entries_data:
        if not mat_data.get("material"):
            frappe.throw("Each material entry requires a Material selection.")

        mat_name = mat_data.get("name")
        if mat_name in existing_mats and existing_mats[mat_name].review_status in LOCKED_REVIEW_STATUSES:
            continue
        if flt(mat_data.get("quantity")) < 0 or flt(mat_data.get("unit_cost")) < 0:
            frappe.throw("Material quantity and cost cannot be negative.")
        if submit_flag and flt(mat_data.get("quantity")) <= 0:
            frappe.throw("Every material entry needs a quantity greater than zero.")
        if mat_name and mat_name in existing_mat_names:
            mat_doc = frappe.get_doc("WF Work Material Entry", mat_name)
            kept_mat_names.add(mat_name)
        else:
            mat_doc = frappe.new_doc("WF Work Material Entry")
            mat_doc.daily_work_log = log_doc.name

        mat_doc.material = mat_data["material"]
        mat_doc.usage_type = mat_data.get("usage_type") or "Site Stock"
        ownership = (
            mat_data.get("stock_ownership")
            if mat_data.get("stock_ownership") in ("Company Owned", "Client Supplied")
            else "Company Owned"
        )
        mat_doc.stock_ownership = ownership
        mat_doc.quantity = float(mat_data.get("quantity") or 0)
        if mat_doc.usage_type == "Site Stock" and ownership == "Client Supplied":
            mat_doc.unit_cost = 0.0
        elif mat_data.get("unit_cost") is not None and mat_data.get("unit_cost") != "":
            mat_doc.unit_cost = float(mat_data.get("unit_cost") or 0)

        if submit_flag and mat_doc.review_status == "Correction Required":
            mat_doc.review_status = "Pending"
            mat_doc.review_remarks = ""

        if mat_doc.is_new():
            mat_doc.insert(ignore_permissions=True)
        else:
            mat_doc.save(ignore_permissions=True)

        if mat_data.get("bill_photo") is not None:
            saved_bill = _save_image_file(
                mat_data.get("bill_photo"),
                "WF Work Material Entry",
                mat_doc.name,
                "bill_photo",
            )
            if saved_bill != mat_doc.bill_photo:
                mat_doc.bill_photo = saved_bill
                mat_doc.save(ignore_permissions=True)

        total_material_cost += float(mat_doc.total_cost or 0)

    for old_mat in existing_mat_names - kept_mat_names:
        frappe.delete_doc("WF Work Material Entry", old_mat, ignore_permissions=True)

    log_doc.reload()
    log_doc.total_material_cost = round(total_material_cost, 2)

    if submit_flag:
        log_doc.status = "Submitted"
        log_doc.day_verified = 0
        action_label = "Resubmitted" if previous_status == "Correction Required" else "Submitted"
        log_doc.append(
            "audit_history",
            {
                "timestamp": now_datetime(),
                "actor": frappe.session.user,
                "actor_name": frappe.db.get_value("User", frappe.session.user, "full_name") or frappe.session.user,
                "target_item": "Daily Log",
                "action": action_label,
                "remarks": remarks or f"Submitted {len(activity_lines_data)} activity line(s) and {len(material_entries_data)} material entry(s).",
            },
        )

    log_doc.save(ignore_permissions=True)
    frappe.db.commit()
    return _serialize_daily_log(log_doc.name)
