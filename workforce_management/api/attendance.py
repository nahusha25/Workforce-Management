import base64
import math
import uuid
import frappe
from frappe.utils import add_to_date, get_datetime, now_datetime, nowdate
from workforce_management.api.master_data import _require_authenticated


# A shift may run past midnight; after this long an open check-in counts as forgotten.
MAX_SHIFT_HOURS = 18

SUPERVISOR_ROLES = {"Supervisor", "Director", "Administrator", "System Manager"}


def haversine_distance_m(lat1, lng1, lat2, lng2):
    """Calculate great-circle distance in meters between two GPS coordinates."""
    earth_radius_m = 6371000.0
    phi1 = math.radians(float(lat1))
    phi2 = math.radians(float(lat2))
    dphi = math.radians(float(lat2) - float(lat1))
    dlambda = math.radians(float(lng2) - float(lng1))

    a = (
        math.sin(dphi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2.0) ** 2
    )
    return 2.0 * earth_radius_m * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def _require_supervisor_or_above():
    _require_authenticated()
    if frappe.session.user == "Administrator":
        return
    roles = set(frappe.get_roles(frappe.session.user))
    if not (roles & SUPERVISOR_ROLES):
        frappe.throw("Supervisor, Director, or Administrator access required.", frappe.PermissionError)


def _get_current_employee(require_active=True):
    _require_authenticated()
    emp_name = frappe.db.get_value("WF Employee", {"user": frappe.session.user}, "name")
    if not emp_name:
        frappe.throw("No WF Employee profile is linked to your user account.")
    emp_doc = frappe.get_doc("WF Employee", emp_name)
    if require_active and emp_doc.status != "Active":
        frappe.throw("Your employee profile is inactive.")
    return emp_doc


def _get_open_attendance(employee):
    """Name of the employee's running shift, including one that started yesterday."""
    return frappe.db.get_value(
        "WF Attendance",
        {
            "employee": employee,
            "check_in_time": [">=", add_to_date(now_datetime(), hours=-MAX_SHIFT_HOURS)],
            "check_out_time": ["is", "not set"],
        },
        "name",
        order_by="check_in_time desc",
    )


def _save_selfie_file(selfie_data, docname, prefix):
    if not selfie_data:
        return None
    text = str(selfie_data).strip()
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
            "attached_to_doctype": "WF Attendance",
            "attached_to_name": docname,
            "content": content,
            "is_private": 0,
        }
    )
    file_doc.insert(ignore_permissions=True)
    return file_doc.file_url


@frappe.whitelist()
def check_in(site, latitude, longitude, selfie=None):
    emp = _get_current_employee(require_active=True)
    if emp.system_role not in ("Field Employee", "Supervisor"):
        frappe.throw("Only Field Employees and Supervisors can punch site attendance.")

    if not site or not frappe.db.exists("WF Project Site", site):
        frappe.throw("Selected project site does not exist.")
    site_doc = frappe.get_doc("WF Project Site", site)
    if site_doc.status != "Active":
        frappe.throw("Selected project site is inactive.")

    assigned_site_ids = [row.site for row in (emp.assigned_sites or []) if row.site]
    if assigned_site_ids and site not in assigned_site_ids:
        frappe.throw("You are not assigned to the selected project site.")

    today_str = nowdate()
    if _get_open_attendance(emp.name):
        frappe.throw("You already have an active check-in. Please check out first.")

    if latitude is None or longitude is None:
        frappe.throw("GPS latitude and longitude are required for check-in.")

    distance_m = round(
        haversine_distance_m(latitude, longitude, site_doc.latitude, site_doc.longitude),
        2,
    )
    radius_m = float(site_doc.geofence_radius_m or 150)
    is_flagged = 1 if distance_m > radius_m else 0
    override_status = "Pending Review" if is_flagged else "Not Required"

    doc = frappe.get_doc(
        {
            "doctype": "WF Attendance",
            "employee": emp.name,
            "site": site_doc.name,
            "attendance_date": today_str,
            "check_in_time": now_datetime(),
            "check_in_lat": float(latitude),
            "check_in_lng": float(longitude),
            "check_in_distance_m": distance_m,
            "is_geofence_flagged": is_flagged,
            "override_status": override_status,
        }
    )
    doc.insert(ignore_permissions=True)

    if selfie:
        file_url = _save_selfie_file(selfie, doc.name, "checkin")
        if file_url:
            doc.check_in_selfie = file_url
            doc.save(ignore_permissions=True)

    frappe.db.commit()
    res = doc.as_dict()
    res["permitted_radius_m"] = radius_m
    return res


@frappe.whitelist()
def check_out(attendance_name=None, latitude=None, longitude=None, selfie=None):
    emp = _get_current_employee(require_active=True)
    if emp.system_role not in ("Field Employee", "Supervisor"):
        frappe.throw("Only Field Employees and Supervisors can punch site attendance.")

    if attendance_name:
        if not frappe.db.exists("WF Attendance", attendance_name):
            frappe.throw("Attendance record not found.", frappe.DoesNotExistError)
        doc = frappe.get_doc("WF Attendance", attendance_name)
        if doc.employee != emp.name:
            frappe.throw("You can only check out of your own attendance record.", frappe.PermissionError)
    else:
        open_name = _get_open_attendance(emp.name)
        if not open_name:
            frappe.throw("No active check-in found.")
        doc = frappe.get_doc("WF Attendance", open_name)

    if doc.check_out_time:
        frappe.throw("You have already checked out for this shift.")
    if doc.check_in_time and get_datetime(doc.check_in_time) < add_to_date(now_datetime(), hours=-MAX_SHIFT_HOURS):
        frappe.throw("This shift is too old to check out of. Ask your supervisor to close it.")

    site_doc = frappe.get_doc("WF Project Site", doc.site)
    checkout_dt = now_datetime()
    doc.check_out_time = checkout_dt

    if latitude is not None and longitude is not None:
        doc.check_out_lat = float(latitude)
        doc.check_out_lng = float(longitude)
        out_dist = round(
            haversine_distance_m(latitude, longitude, site_doc.latitude, site_doc.longitude),
            2,
        )
        doc.check_out_distance_m = out_dist
        radius_m = float(site_doc.geofence_radius_m or 150)
        if out_dist > radius_m and not doc.is_geofence_flagged:
            doc.is_geofence_flagged = 1
            doc.override_status = "Pending Review"

    if doc.check_in_time:
        seconds = (get_datetime(checkout_dt) - get_datetime(doc.check_in_time)).total_seconds()
        doc.total_working_hours = round(max(0.0, seconds / 3600.0), 2)

    if selfie:
        file_url = _save_selfie_file(selfie, doc.name, "checkout")
        if file_url:
            doc.check_out_selfie = file_url

    doc.save(ignore_permissions=True)
    frappe.db.commit()
    res = doc.as_dict()
    res["permitted_radius_m"] = float(site_doc.geofence_radius_m or 150)
    return res


@frappe.whitelist()
def get_checkout_warnings(attendance_date=None):
    emp = _get_current_employee(require_active=False)
    target_date = attendance_date or nowdate()
    warnings = []

    if frappe.db.exists("DocType", "WF Daily Work Log"):
        logs = frappe.get_all(
            "WF Daily Work Log",
            filters={"employee": emp.name, "work_date": target_date},
            fields=["name", "status"],
        )
        drafts = [l for l in logs if l.status == "Draft"]
        corrections = [l for l in logs if l.status == "Correction Required"]
        if not logs:
            warnings.append("No daily work log has been logged for today.")
        else:
            if drafts:
                warnings.append(f"You have {len(drafts)} draft daily work log(s) not yet submitted.")
            if corrections:
                warnings.append(
                    f"You have {len(corrections)} daily work log(s) marked 'Correction Required' awaiting resubmission."
                )
        return {
            "has_warning": len(warnings) > 0,
            "warnings": warnings,
            "missing_work_entry": len(logs) == 0,
            "unsubmitted_count": len(drafts) + len(corrections),
        }

    return {
        "has_warning": True,
        "warnings": ["No daily work entry has been submitted for today."],
        "missing_work_entry": True,
        "unsubmitted_count": 0,
    }


@frappe.whitelist()
def get_my_attendance(limit=15):
    _require_authenticated()
    emp_name = frappe.db.get_value("WF Employee", {"user": frappe.session.user}, "name")
    if not emp_name:
        return {
            "employee": None,
            "assigned_sites": [],
            "today_record": None,
            "recent_records": [],
        }

    emp_doc = frappe.get_doc("WF Employee", emp_name)
    site_ids = [row.site for row in (emp_doc.assigned_sites or []) if row.site]
    if site_ids:
        assigned_sites = frappe.get_all(
            "WF Project Site",
            filters={"name": ["in", site_ids], "status": "Active"},
            fields=["name", "site_name", "project", "latitude", "longitude", "geofence_radius_m", "address"],
            order_by="site_name asc",
        )
    else:
        assigned_sites = frappe.get_all(
            "WF Project Site",
            filters={"status": "Active"},
            fields=["name", "site_name", "project", "latitude", "longitude", "geofence_radius_m", "address"],
            order_by="site_name asc",
        )

    site_radius_map = {s["name"]: float(s.get("geofence_radius_m") or 150) for s in assigned_sites}

    records = frappe.get_all(
        "WF Attendance",
        filters={"employee": emp_doc.name},
        fields=[
            "name", "employee", "employee_name", "site", "site_name", "attendance_date",
            "check_in_time", "check_in_lat", "check_in_lng", "check_in_selfie", "check_in_distance_m",
            "is_geofence_flagged", "check_out_time", "check_out_lat", "check_out_lng",
            "check_out_selfie", "check_out_distance_m", "total_working_hours",
            "override_status", "override_by", "override_remarks", "override_at",
        ],
        order_by="attendance_date desc, check_in_time desc",
        limit_page_length=int(limit or 15),
    )

    for r in records:
        if r["site"] not in site_radius_map and frappe.db.exists("WF Project Site", r["site"]):
            site_radius_map[r["site"]] = float(
                frappe.db.get_value("WF Project Site", r["site"], "geofence_radius_m") or 150
            )
        r["permitted_radius_m"] = site_radius_map.get(r["site"], 150)

    today_str = nowdate()
    open_name = _get_open_attendance(emp_doc.name)
    today_record = next((r for r in records if r["name"] == open_name), None) or next((r for r in records if str(r["attendance_date"]) == today_str), None)

    return {
        "employee": {
            "name": emp_doc.name,
            "employee_code": emp_doc.employee_code,
            "full_name": emp_doc.full_name,
            "status": emp_doc.status,
            "system_role": emp_doc.system_role,
        },
        "assigned_sites": assigned_sites,
        "today_record": today_record,
        "recent_records": records,
    }


@frappe.whitelist()
def get_team_attendance(date=None, filter_mode="all"):
    _require_supervisor_or_above()
    target_date = date or nowdate()

    all_records = frappe.get_all(
        "WF Attendance",
        filters={"attendance_date": target_date},
        fields=[
            "name", "employee", "employee_name", "site", "site_name", "attendance_date",
            "check_in_time", "check_in_lat", "check_in_lng", "check_in_selfie", "check_in_distance_m",
            "is_geofence_flagged", "check_out_time", "check_out_lat", "check_out_lng",
            "check_out_selfie", "check_out_distance_m", "total_working_hours",
            "override_status", "override_by", "override_remarks", "override_at",
        ],
        order_by="is_geofence_flagged desc, check_in_time desc",
    )

    emp_ids = list({r["employee"] for r in all_records if r.get("employee")})
    site_ids = list({r["site"] for r in all_records if r.get("site")})

    emp_map = {}
    if emp_ids:
        for e in frappe.get_all(
            "WF Employee",
            filters={"name": ["in", emp_ids]},
            fields=["name", "employee_code", "trade_roles", "mobile_number", "system_role"],
        ):
            emp_map[e["name"]] = e

    all_records = [
        r
        for r in all_records
        if emp_map.get(r.get("employee"), {}).get("system_role") in ("Field Employee", "Supervisor")
    ]

    site_map = {}
    if site_ids:
        for s in frappe.get_all(
            "WF Project Site",
            filters={"name": ["in", site_ids]},
            fields=["name", "site_name", "geofence_radius_m"],
        ):
            site_map[s["name"]] = s

    summary = {
        "total_present": len(all_records),
        "active_on_site": sum(1 for r in all_records if not r.get("check_out_time")),
        "checked_out": sum(1 for r in all_records if r.get("check_out_time")),
        "flagged_count": sum(1 for r in all_records if r.get("is_geofence_flagged")),
        "pending_review": sum(
            1 for r in all_records if r.get("is_geofence_flagged") and r.get("override_status") == "Pending Review"
        ),
        "approved_count": sum(1 for r in all_records if r.get("override_status") == "Approved"),
        "rejected_count": sum(1 for r in all_records if r.get("override_status") == "Rejected"),
    }

    for r in all_records:
        emp_info = emp_map.get(r["employee"], {})
        site_info = site_map.get(r["site"], {})
        r["employee_code"] = emp_info.get("employee_code") or r["employee"]
        r["trade_roles"] = emp_info.get("trade_roles") or ""
        r["mobile_number"] = emp_info.get("mobile_number") or ""
        r["permitted_radius_m"] = float(site_info.get("geofence_radius_m") or 150)

    filtered = (
        [r for r in all_records if r.get("is_geofence_flagged")]
        if filter_mode == "flagged"
        else all_records
    )

    return {
        "date": target_date,
        "summary": summary,
        "records": filtered,
    }


@frappe.whitelist()
def review_geofence_exception(attendance_name, action, remarks):
    _require_supervisor_or_above()

    if action not in ("Approved", "Rejected"):
        frappe.throw("Action must be either 'Approved' or 'Rejected'.")

    clean_remarks = (remarks or "").strip()
    if not clean_remarks:
        frappe.throw("Supervisor remarks are mandatory when reviewing a geofence exception.")

    if not attendance_name or not frappe.db.exists("WF Attendance", attendance_name):
        frappe.throw("Attendance record not found.", frappe.DoesNotExistError)

    doc = frappe.get_doc("WF Attendance", attendance_name)
    if not doc.is_geofence_flagged:
        frappe.throw("This attendance record has no geofence exception to review.")
    doc.override_status = action
    doc.override_by = frappe.session.user
    doc.override_remarks = clean_remarks
    doc.override_at = now_datetime()
    doc.save(ignore_permissions=True)
    frappe.db.commit()

    return doc.as_dict()


@frappe.whitelist()
def close_open_shift(attendance_name, check_out_time, remarks):
    """Let a supervisor close a shift whose employee forgot to check out."""
    _require_supervisor_or_above()

    clean_remarks = (remarks or "").strip()
    if not clean_remarks:
        frappe.throw("Remarks are required when closing a shift for an employee.")
    if not attendance_name or not frappe.db.exists("WF Attendance", attendance_name):
        frappe.throw("Attendance record not found.", frappe.DoesNotExistError)

    doc = frappe.get_doc("WF Attendance", attendance_name)
    if doc.check_out_time:
        frappe.throw("This shift is already checked out.")
    if not doc.check_in_time:
        frappe.throw("This record has no check-in time.")

    out_time = get_datetime(check_out_time)
    if not out_time:
        frappe.throw("Please enter a valid check-out time.")
    hours = (out_time - get_datetime(doc.check_in_time)).total_seconds() / 3600.0
    if hours <= 0:
        frappe.throw("Check-out must be after check-in.")
    if hours > MAX_SHIFT_HOURS:
        frappe.throw(f"A shift cannot be longer than {MAX_SHIFT_HOURS} hours.")
    if out_time > now_datetime():
        frappe.throw("Check-out cannot be in the future.")

    doc.check_out_time = out_time
    doc.total_working_hours = round(hours, 2)
    note = f"Shift closed by supervisor: {clean_remarks}"
    doc.override_remarks = f"{doc.override_remarks} | {note}" if doc.override_remarks else note
    doc.override_by = frappe.session.user
    doc.override_at = now_datetime()
    doc.save(ignore_permissions=True)
    frappe.db.commit()
    return doc.as_dict()
