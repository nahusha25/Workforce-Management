import frappe
from frappe.utils import now_datetime, nowdate
from workforce_management.api.attendance import _require_supervisor_or_above
from workforce_management.api.work_log import _serialize_daily_log


VALID_REVIEW_ACTIONS = {"Approved", "Rejected", "Correction Required"}


@frappe.whitelist()
def get_daily_verification_queue(date=None, site=None):
    _require_supervisor_or_above()
    target_date = date or nowdate()

    employees = frappe.get_all(
        "WF Employee",
        filters={"status": "Active", "system_role": ["in", ["Field Employee", "Supervisor"]]},
        fields=["name", "employee_code", "full_name", "trade_roles", "mobile_number"],
        order_by="full_name asc",
    )

    att_filters = {"attendance_date": target_date}
    if site:
        att_filters["site"] = site
    attendances = frappe.get_all(
        "WF Attendance",
        filters=att_filters,
        fields=[
            "name",
            "employee",
            "site",
            "site_name",
            "check_in_time",
            "check_out_time",
            "total_working_hours",
            "is_geofence_flagged",
            "override_status",
        ],
        order_by="check_in_time desc",
    )
    att_by_emp = {}
    for a in attendances:
        if a["employee"] not in att_by_emp:
            att_by_emp[a["employee"]] = a

    log_filters = {"work_date": target_date}
    if site:
        log_filters["site"] = site
    logs = frappe.get_all(
        "WF Daily Work Log",
        filters=log_filters,
        fields=[
            "name",
            "employee",
            "site",
            "site_name",
            "status",
            "total_material_cost",
            "day_verified",
            "verified_by",
            "verified_at",
        ],
        order_by="modified desc",
    )
    log_by_emp = {}
    for l in logs:
        if l["employee"] not in log_by_emp:
            log_by_emp[l["employee"]] = l

    log_names = [l["name"] for l in log_by_emp.values()]
    lines_by_log = {}
    mats_by_log = {}

    if log_names:
        for line in frappe.get_all(
            "WF Work Activity Line",
            filters={"daily_work_log": ["in", log_names]},
            fields=[
                "name",
                "daily_work_log",
                "total_quantity",
                "start_photo",
                "progress_photo",
                "end_photo",
                "review_status",
            ],
        ):
            lines_by_log.setdefault(line["daily_work_log"], []).append(line)

        for mat in frappe.get_all(
            "WF Work Material Entry",
            filters={"daily_work_log": ["in", log_names]},
            fields=[
                "name",
                "daily_work_log",
                "total_cost",
                "bill_photo",
                "is_high_value",
                "review_status",
            ],
        ):
            mats_by_log.setdefault(mat["daily_work_log"], []).append(mat)

    rows = []
    for emp in employees:
        att = att_by_emp.get(emp["name"])
        log = log_by_emp.get(emp["name"])

        if site and not att and not log:
            continue

        lines = lines_by_log.get(log["name"], []) if log else []
        mats = mats_by_log.get(log["name"], []) if log else []

        photo_count = sum(
            bool(l.get("start_photo")) + bool(l.get("progress_photo")) + bool(l.get("end_photo"))
            for l in lines
        ) + sum(bool(m.get("bill_photo")) for m in mats)

        pending_count = sum(1 for l in lines if l.get("review_status") == "Pending") + sum(
            1 for m in mats if m.get("review_status") == "Pending"
        )
        high_value_count = sum(1 for m in mats if m.get("is_high_value"))
        rejected_or_correction_count = sum(
            1 for l in lines if l.get("review_status") in ("Rejected", "Correction Required")
        ) + sum(1 for m in mats if m.get("review_status") in ("Rejected", "Correction Required"))
        geofence_flagged = 1 if (att and att.get("is_geofence_flagged")) else 0

        if att and att.get("check_out_time"):
            att_status = "Checked Out"
        elif att:
            att_status = "On Site"
        else:
            att_status = "Not Checked In"

        rows.append(
            {
                "employee": emp["name"],
                "employee_code": emp["employee_code"],
                "employee_name": emp["full_name"],
                "trade_roles": emp.get("trade_roles") or "",
                "mobile_number": emp.get("mobile_number") or "",
                "attendance_status": att_status,
                "attendance": att,
                "working_hours": float(att.get("total_working_hours") or 0) if att else 0.0,
                "site": (log or att or {}).get("site"),
                "site_name": (log or att or {}).get("site_name"),
                "daily_work_log": log,
                "log_status": log["status"] if log else "Not Logged",
                "activity_count": len(lines),
                "material_count": len(mats),
                "photo_count": photo_count,
                "total_material_cost": float(log.get("total_material_cost") or 0) if log else 0.0,
                "pending_items_count": pending_count,
                "high_value_count": high_value_count,
                "geofence_flagged": geofence_flagged,
                "flagged_count": high_value_count + geofence_flagged + rejected_or_correction_count,
                "day_verified": int(log.get("day_verified") or 0) if log else 0,
            }
        )

    # Sort: Submitted / Pending first, then Checked-in, then Not Logged
    rows.sort(
        key=lambda r: (
            0 if r["log_status"] == "Submitted" else (1 if r["daily_work_log"] else 2),
            -r["pending_items_count"],
            r["employee_name"] or "",
        )
    )

    summary = {
        "total_employees": len(rows),
        "employees_logged": sum(1 for r in rows if r["daily_work_log"]),
        "pending_reviews": sum(
            1 for r in rows if r["daily_work_log"] and not r["day_verified"] and r["log_status"] in ("Submitted", "Approved", "Correction Required", "Rejected")
        ),
        "total_photos": sum(r["photo_count"] for r in rows),
        "total_material_spend": round(sum(r["total_material_cost"] for r in rows), 2),
        "verified_days": sum(1 for r in rows if r["day_verified"]),
    }

    sites = frappe.get_all(
        "WF Project Site",
        filters={"status": "Active"},
        fields=["name", "site_name"],
        order_by="site_name asc",
    )

    return {
        "date": target_date,
        "summary": summary,
        "records": rows,
        "sites": sites,
    }


@frappe.whitelist()
def get_employee_day_detail(employee, date=None):
    _require_supervisor_or_above()
    if not employee or not frappe.db.exists("WF Employee", employee):
        frappe.throw("Employee not found.", frappe.DoesNotExistError)

    target_date = date or nowdate()
    emp_doc = frappe.get_doc("WF Employee", employee)

    att = frappe.db.get_value(
        "WF Attendance",
        {"employee": employee, "attendance_date": target_date},
        [
            "name",
            "site",
            "site_name",
            "attendance_date",
            "check_in_time",
            "check_in_distance_m",
            "check_in_selfie",
            "is_geofence_flagged",
            "check_out_time",
            "check_out_distance_m",
            "check_out_selfie",
            "total_working_hours",
            "override_status",
            "override_remarks",
        ],
        as_dict=True,
        order_by="check_in_time desc",
    )
    if att and att.get("site"):
        att["permitted_radius_m"] = float(
            frappe.db.get_value("WF Project Site", att["site"], "geofence_radius_m") or 150
        )

    log_name = frappe.db.get_value(
        "WF Daily Work Log",
        {"employee": employee, "work_date": target_date},
        "name",
        order_by="modified desc",
    )
    daily_log = _serialize_daily_log(log_name)

    return {
        "date": target_date,
        "employee": {
            "name": emp_doc.name,
            "employee_code": emp_doc.employee_code,
            "full_name": emp_doc.full_name,
            "trade_roles": emp_doc.trade_roles or "",
            "mobile_number": emp_doc.mobile_number or "",
            "classification": emp_doc.classification or "",
        },
        "attendance": att,
        "daily_log": daily_log,
    }


@frappe.whitelist()
def review_work_item(item_type, item_name, action, remarks=""):
    _require_supervisor_or_above()

    if item_type not in ("activity", "material"):
        frappe.throw("item_type must be 'activity' or 'material'.")
    if action not in VALID_REVIEW_ACTIONS:
        frappe.throw("Invalid review action.")

    clean_remarks = (remarks or "").strip()
    if action in ("Rejected", "Correction Required") and not clean_remarks:
        frappe.throw(f"Remarks are mandatory when marking an item as '{action}'.")

    doctype = "WF Work Activity Line" if item_type == "activity" else "WF Work Material Entry"
    if not item_name or not frappe.db.exists(doctype, item_name):
        frappe.throw(f"{doctype} '{item_name}' not found.", frappe.DoesNotExistError)

    item_doc = frappe.get_doc(doctype, item_name)
    log_doc = frappe.get_doc("WF Daily Work Log", item_doc.daily_work_log)

    # Real-Time Stock Sync on approving Site Stock material usage (idempotent)
    if item_type == "material" and action == "Approved" and item_doc.usage_type == "Site Stock":
        existing_movement = frappe.db.get_value(
            "WF Material Movement",
            {"reference_material_entry": item_doc.name, "movement_type": "Work Consumption"},
            "name",
        )
        if not existing_movement and frappe.db.exists("DocType", "WF Site Stock"):
            qty = float(item_doc.quantity or 0)
            ownership = getattr(item_doc, "stock_ownership", None) or "Company Owned"
            stock_name = frappe.db.get_value(
                "WF Site Stock",
                {"site": log_doc.site, "material": item_doc.material, "stock_ownership": ownership},
                "name",
            )
            before_qty = 0.0
            after_qty = 0.0
            if stock_name:
                stock_doc = frappe.get_doc("WF Site Stock", stock_name)
                before_qty = float(stock_doc.current_qty or 0)
                if before_qty < qty:
                    frappe.throw(
                        f"Insufficient {ownership.lower()} stock for {item_doc.material_name or item_doc.material} at {log_doc.site_name or log_doc.site}: available {before_qty}, required {qty}."
                    )
                after_qty = round(before_qty - qty, 3)
                stock_doc.current_qty = after_qty
                stock_doc.last_updated = now_datetime()
                stock_doc.save(ignore_permissions=True)

            if frappe.db.exists("DocType", "WF Material Movement"):
                mov = frappe.new_doc("WF Material Movement")
                mov.movement_type = "Work Consumption"
                mov.stock_ownership = ownership
                if ownership == "Client Supplied" and stock_name:
                    mov.client = frappe.db.get_value("WF Site Stock", stock_name, "client")
                mov.material = item_doc.material
                mov.from_site = log_doc.site
                mov.quantity = qty
                mov.before_qty = before_qty
                mov.after_qty = after_qty
                mov.unit_cost = 0.0 if ownership == "Client Supplied" else float(item_doc.unit_cost or 0)
                mov.total_cost = 0.0 if ownership == "Client Supplied" else float(item_doc.total_cost or 0)
                mov.reference_log = log_doc.name
                mov.reference_material_entry = item_doc.name
                mov.remarks = f"Auto-deducted on approval of {item_doc.name}"
                mov.performed_by = frappe.session.user
                mov.movement_date = now_datetime()
                mov.insert(ignore_permissions=True)

    item_doc.review_status = action
    item_doc.review_remarks = clean_remarks
    item_doc.save(ignore_permissions=True)
    label = (
        f"Activity: {item_doc.activity_name or item_doc.activity} ({item_doc.name})"
        if item_type == "activity"
        else f"Material: {item_doc.material_name or item_doc.material} ({item_doc.name})"
    )
    actor_name = frappe.db.get_value("User", frappe.session.user, "full_name") or frappe.session.user

    log_doc.append(
        "audit_history",
        {
            "timestamp": now_datetime(),
            "actor": frappe.session.user,
            "actor_name": actor_name,
            "target_item": label,
            "action": action,
            "remarks": clean_remarks,
        },
    )

    line_statuses = frappe.get_all(
        "WF Work Activity Line",
        filters={"daily_work_log": log_doc.name},
        pluck="review_status",
    )
    mat_statuses = frappe.get_all(
        "WF Work Material Entry",
        filters={"daily_work_log": log_doc.name},
        pluck="review_status",
    )
    all_statuses = line_statuses + mat_statuses

    if any(s == "Correction Required" for s in all_statuses):
        log_doc.status = "Correction Required"
        log_doc.day_verified = 0
    elif any(s == "Rejected" for s in all_statuses):
        log_doc.status = "Rejected"
        log_doc.day_verified = 0
    elif all_statuses and all(s == "Approved" for s in all_statuses):
        log_doc.status = "Approved"
    elif log_doc.status in ("Approved", "Rejected", "Correction Required"):
        log_doc.status = "Submitted"

    log_doc.save(ignore_permissions=True)
    frappe.db.commit()

    return {
        "item": item_doc.as_dict(),
        "daily_log_status": log_doc.status,
    }


@frappe.whitelist()
def complete_day_verification(daily_work_log):
    _require_supervisor_or_above()

    if not daily_work_log or not frappe.db.exists("WF Daily Work Log", daily_work_log):
        frappe.throw("Daily Work Log not found.", frappe.DoesNotExistError)

    log_doc = frappe.get_doc("WF Daily Work Log", daily_work_log)
    line_statuses = frappe.get_all(
        "WF Work Activity Line",
        filters={"daily_work_log": log_doc.name},
        pluck="review_status",
    )
    mat_statuses = frappe.get_all(
        "WF Work Material Entry",
        filters={"daily_work_log": log_doc.name},
        pluck="review_status",
    )
    all_statuses = line_statuses + mat_statuses

    if not all_statuses:
        frappe.throw("Cannot verify an empty daily work log.")

    pending_count = sum(1 for s in all_statuses if s == "Pending")
    if pending_count > 0:
        frappe.throw(
            f"All items must be reviewed before completing day verification ({pending_count} item(s) still Pending)."
        )

    actor_name = frappe.db.get_value("User", frappe.session.user, "full_name") or frappe.session.user
    log_doc.day_verified = 1
    log_doc.verified_by = frappe.session.user
    log_doc.verified_at = now_datetime()
    log_doc.append(
        "audit_history",
        {
            "timestamp": log_doc.verified_at,
            "actor": frappe.session.user,
            "actor_name": actor_name,
            "target_item": "Daily Log",
            "action": "Day Verified",
            "remarks": f"Day verification completed with status '{log_doc.status}'.",
        },
    )
    log_doc.save(ignore_permissions=True)
    frappe.db.commit()

    return _serialize_daily_log(log_doc.name)
