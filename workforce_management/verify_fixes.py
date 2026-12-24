"""Regression checks for payroll, stock, review and access rules.

bench --site <your-site> execute workforce_management.verify_fixes.run

Everything runs in one transaction that is rolled back, so no data is left behind.
"""

import frappe
from frappe.utils import add_days, add_to_date, now_datetime, nowdate


def _expect_error(label, fn, contains=""):
    try:
        fn()
    except Exception as exc:
        assert contains.lower() in str(exc).lower(), f"{label}: unexpected error: {exc}"
        return
    raise AssertionError(f"{label}: expected an error")


def _new(doctype, **values):
    return frappe.get_doc({"doctype": doctype, **values}).insert(ignore_permissions=True)


def run():
    original_commit = frappe.db.commit
    frappe.db.commit = lambda *args, **kwargs: None
    try:
        frappe.set_user("Administrator")
        _run_checks()
        print("ALL REGRESSION CHECKS PASSED")
    finally:
        frappe.set_user("Administrator")
        frappe.db.commit = original_commit
        frappe.db.rollback()


def _run_checks():
    from workforce_management import setup_roles_users
    from workforce_management.api import (
        assets,
        attendance,
        billing,
        inventory,
        master_data,
        payroll,
        verification,
        work_log,
    )

    today = nowdate()
    tag = frappe.generate_hash(length=6).upper()
    client = _new("WF Client", client_name=f"RC Client {tag}", status="Active").name
    project = _new("WF Project", project_name=f"RC Project {tag}", client=client, status="In Progress").name
    site_a, site_b = (
        _new(
            "WF Project Site", site_name=f"RC Site {x} {tag}", project=project, status="Active",
            latitude=12.97, longitude=77.59, geofence_radius_m=200,
        ).name
        for x in "AB"
    )
    activity = _new("WF Activity", activity_name=f"RC Activity {tag}", uom="Metre", standard_rate=100).name
    material = _new(
        "WF Material", material_code=f"RC-{tag}", material_name=f"RC Cable {tag}", uom="Metre", standard_unit_cost=10
    ).name
    orders = {
        s: _new(
            "WF Work Order", work_order_title=f"RC WO {s}", project=project, site=s, activity=activity,
            status="In Progress", billing_basis="Unit Rate", target_quantity=100,
        ).name
        for s in (site_a, site_b)
    }
    mobile = f"97{int(tag, 36) % 100000000:08d}"
    emp = _new(
        "WF Employee", employee_code=f"RC-{tag}", full_name=f"RC Worker {tag}", mobile_number=mobile,
        email=f"rc_{tag.lower()}@workforce.local", system_role="Field Employee", pay_basis="Daily", pay_rate=800,
        status="Active", assigned_sites=[{"site": site_a}, {"site": site_b}],
    )

    # Two half-day punches on one date are one day, and overtime uses the day's total.
    day = add_days(today, -3)
    for site, hours in ((site_a, 5), (site_b, 5)):
        _new("WF Attendance", employee=emp.name, site=site, attendance_date=day, total_working_hours=hours)
    row = next(r for r in payroll.preview_payroll_run(day, day)["employees"] if r["employee"] == emp.name)
    assert (row["days_worked"], row["overtime_hours"], row["net_pay"]) == (1.0, 2.0, 1000.0), row
    print("[PASS] Two punches in a day pay one day plus overtime")

    # Discarding a draft run removes it and frees its records.
    run_name = payroll.create_payroll_run(day, day, site_a)["run"]["name"]
    payroll.discard_payroll_run(run_name)
    assert not frappe.db.exists("WF Payroll Run", run_name)
    assert not frappe.db.exists("WF Payslip", {"payroll_run": run_name})
    print("[PASS] Draft payroll run can be discarded")

    # A shift started before midnight can still be checked out; a forgotten one needs a supervisor.
    started = add_to_date(now_datetime(), hours=-17)
    night = _new(
        "WF Attendance", employee=emp.name, site=site_a, attendance_date=started.date(), check_in_time=started
    )
    stale_start = add_to_date(now_datetime(), days=-5)
    stale = _new(
        "WF Attendance", employee=emp.name, site=site_a, attendance_date=stale_start.date(), check_in_time=stale_start
    )
    frappe.set_user(emp.user)
    assert attendance.get_my_attendance()["today_record"]["name"] == night.name
    _expect_error("double check-in", lambda: attendance.check_in(site_a, 12.97, 77.59), "active check-in")
    assert attendance.check_out(latitude=12.97, longitude=77.59)["total_working_hours"] >= 17
    _expect_error("stale check-out", lambda: attendance.check_out(stale.name), "supervisor")
    frappe.set_user("Administrator")
    closed = attendance.close_open_shift(stale.name, str(add_to_date(stale_start, hours=8)), "Forgot to check out")
    assert closed["total_working_hours"] == 8
    print("[PASS] Overnight check-out and supervisor close of a forgotten shift")

    # Two sites on one day: both logs are loadable and both reach the queue.
    inventory.record_stock_inward(site=site_a, material=material, quantity=50, reorder_level=5)

    def line(site, qty=10, **extra):
        return {
            "work_order": orders[site], "activity": activity,
            "measurements": [{"start_point": "0", "end_point": "1", "quantity": qty}], **extra,
        }

    frappe.set_user(emp.user)
    log_a = work_log.save_daily_work_log(
        {
            "site": site_a, "submit": True, "activity_lines": [line(site_a), line(site_a, 5)],
            "material_entries": [{"material": material, "usage_type": "Site Stock", "quantity": 20}],
        }
    )
    assert work_log.get_work_log_form_context(today, site_b)["daily_log"] is None
    log_b = work_log.save_daily_work_log({"site": site_b, "submit": True, "activity_lines": [line(site_b)]})
    _expect_error(
        "future log",
        lambda: work_log.save_daily_work_log({"site": site_a, "work_date": add_days(today, 1)}),
        "future",
    )
    frappe.set_user("Administrator")
    queue = [r for r in verification.get_daily_verification_queue()["records"] if r["employee"] == emp.name]
    assert {r["daily_work_log"]["name"] for r in queue} == {log_a["name"], log_b["name"]}
    detail = verification.get_employee_day_detail(emp.name, today, log_b["name"])
    assert detail["daily_log"]["name"] == log_b["name"]
    print("[PASS] Two site logs on one day are both reviewable")

    # Stock follows the review decision in both directions.
    def stock():
        return work_log.get_site_material_stock(site_a, material)["available_qty"]

    entry = log_a["material_entries"][0]["name"]
    for action, expected in (("Approved", 30), ("Approved", 30), ("Rejected", 50), ("Approved", 30)):
        verification.review_work_item("material", entry, action, "check")
        assert stock() == expected, (action, stock())
    print("[PASS] Withdrawing an approval returns stock; approving again deducts once")

    # A correction round must not change rows that were already approved.
    first, second = (x["name"] for x in log_a["activity_lines"])
    verification.review_work_item("activity", first, "Approved")
    verification.review_work_item("activity", second, "Correction Required", "Re-measure")
    _expect_error(
        "verify with open correction", lambda: verification.complete_day_verification(log_a["name"]), "corrections"
    )
    frappe.set_user(emp.user)
    resent = work_log.save_daily_work_log(
        {"name": log_a["name"], "site": site_a, "submit": True, "activity_lines": [
            line(site_a, 9999, name=first), line(site_a, 7, name=second)], "material_entries": []}
    )
    by_name = {x["name"]: x for x in resent["activity_lines"]}
    assert by_name[first]["total_quantity"] == 10 and by_name[first]["review_status"] == "Approved"
    assert by_name[second]["total_quantity"] == 7 and by_name[second]["review_status"] == "Pending"
    assert len(resent["material_entries"]) == 1
    print("[PASS] Approved rows stay locked during a correction")

    # One rejected row must not make the day's approved work unbillable.
    frappe.set_user("Administrator")
    verification.review_work_item("activity", second, "Rejected", "Not accepted")
    verification.complete_day_verification(log_a["name"])
    preview = billing.preview_client_billing(client, project, today, today)
    assert preview["subtotal"] == 1000, preview
    billing.create_client_invoice(
        {"client": client, "project": project, "billing_start": today, "billing_end": today}
    )
    _expect_error(
        "reject billed line", lambda: verification.review_work_item("activity", first, "Rejected", "x"), "invoice"
    )
    print("[PASS] Approved lines bill on a partly rejected day and lock once invoiced")

    # The return form's condition is honoured.
    asset = assets.save_asset({"asset_code": f"RC-{tag}", "asset_name": "RC Drill", "condition": "New"})["name"]
    assets.issue_asset(payload={"asset": asset, "employee": emp.name})
    returned = assets.return_asset(payload={"asset": asset, "condition": "Damaged", "site": "__WAREHOUSE__"})
    assert returned["asset"]["current_status"] == "Damaged"
    print("[PASS] Asset returned as damaged is recorded as damaged")

    # Field employees cannot read pay rates or bank details, and account setup is not callable over HTTP.
    frappe.set_user(emp.user)
    for fn in (master_data.list_employees, master_data.get_subcontractors, master_data.list_clients,
               inventory.get_stock_movements, lambda: assets.get_asset_history(asset)):
        _expect_error(getattr(fn, "__name__", "history"), fn)
    for fn in (setup_roles_users.create_default_accounts, setup_roles_users.cleanup_orphaned_wf_users,
               setup_roles_users.cleanup_stale_asset_custody):
        assert fn not in frappe.whitelisted, f"{fn.__name__} must not be whitelisted"
    frappe.set_user("Administrator")
    _expect_error(
        "duplicate mobile",
        lambda: _new("WF Employee", employee_code=f"RC2-{tag}", full_name="Dup", mobile_number=f"+91 {mobile}"),
        "already belongs",
    )
    print("[PASS] Access rules and unique mobile numbers")
