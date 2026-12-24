from collections import Counter

import frappe
from frappe.utils import now_datetime, nowdate
from workforce_management.api.attendance import _require_supervisor_or_above
from workforce_management.api.inventory import post_work_consumption, reverse_work_consumption
from workforce_management.api.work_log import _serialize_daily_log


VALID_REVIEW_ACTIONS = {"Approved", "Rejected", "Correction Required"}


def _get_pending_dates(site=None):
    """Days with logs still waiting for verification, newest first, so none is missed on another date."""
    filters = {"day_verified": 0, "status": ["in", ["Submitted", "Correction Required"]]}
    if site:
        filters["site"] = site
    counts = Counter(
        str(d) for d in frappe.get_all("WF Daily Work Log", filters=filters, pluck="work_date")
    )
    return [{"date": d, "count": counts[d]} for d in sorted(counts, reverse=True)]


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
    logs_by_emp = {}
    for l in logs:
        logs_by_emp.setdefault(l["employee"], []).append(l)
    att_by_emp_site = {}
    for a in attendances:
        att_by_emp_site.setdefault((a["employee"], a["site"]), a)

    log_names = [l["name"] for l in logs]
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
    # One row per work log: an employee can log two sites on the same day.
    emp_logs = [(emp, log) for emp in employees for log in logs_by_emp.get(emp["name"]) or [None]]
    for emp, log in emp_logs:
        att = att_by_emp.get(emp["name"])
        if log:
            att = att_by_emp_site.get((emp["name"], log["site"])) or att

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
        "total_employees": len({r["employee"] for r in rows}),
        "employees_logged": len({r["employee"] for r in rows if r["daily_work_log"]}),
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
        "pending_dates": _get_pending_dates(site),
    }


@frappe.whitelist()
def get_employee_day_detail(employee, date=None, daily_work_log=None):
    _require_supervisor_or_above()
    if not employee or not frappe.db.exists("WF Employee", employee):
        frappe.throw("Employee not found.", frappe.DoesNotExistError)

    target_date = date or nowdate()
    emp_doc = frappe.get_doc("WF Employee", employee)

    log_name = frappe.db.get_value(
        "WF Daily Work Log",
        {
            "employee": employee,
            "work_date": target_date,
            **({"name": daily_work_log} if daily_work_log else {}),
        },
        "name",
        order_by="modified desc",
    )
    daily_log = _serialize_daily_log(log_name)

    att_fields = [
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
    ]
    att = None
    # Prefer the shift at the logged site, then any shift that day.
    for site_filter in ([{"site": daily_log["site"]}] if daily_log else []) + [{}]:
        att = frappe.db.get_value(
            "WF Attendance",
            {"employee": employee, "attendance_date": target_date, **site_filter},
            att_fields,
            as_dict=True,
            order_by="check_in_time desc",
        )
        if att:
            break
    if att and att.get("site"):
        att["permitted_radius_m"] = float(
            frappe.db.get_value("WF Project Site", att["site"], "geofence_radius_m") or 150
        )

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

    # Locked so an invoice made meanwhile can't have its link overwritten when this item is saved.
    item_doc = frappe.get_doc(doctype, item_name, for_update=True)
    log_doc = frappe.get_doc("WF Daily Work Log", item_doc.daily_work_log)

    if log_doc.status == "Draft":
        frappe.throw("This work log is still a draft. It can be reviewed once the employee submits it.")

    if action != "Approved":
        if item_type == "activity" and item_doc.billed_invoice:
            frappe.throw(
                f"This work is already on invoice {item_doc.billed_invoice}. Cancel the invoice before changing its review."
            )
        if item_type == "material" and item_doc.reimbursed_payslip:
            frappe.throw(
                f"This purchase is already on payslip {item_doc.reimbursed_payslip} and can no longer be changed."
            )

    # Keep site stock in step with the review decision
    if item_type == "material" and item_doc.usage_type == "Site Stock":
        if action == "Approved":
            post_work_consumption(item_doc, log_doc)
        else:
            reverse_work_consumption(item_doc, log_doc)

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
    if "Correction Required" in all_statuses:
        frappe.throw("Corrections are still outstanding. The employee must resubmit before the day can be verified.")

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
