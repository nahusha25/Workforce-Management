import frappe
from frappe.utils import nowdate


def run():
    from workforce_management import setup_roles_users
    from workforce_management.api import (
        analytics,
        assets,
        attendance,
        auth,
        billing,
        inventory,
        master_data,
        payroll,
        verification,
    )

    frappe.set_user("Administrator")
    accounts = setup_roles_users.create_default_accounts()
    admin_user = accounts["admin"]["user"]
    sup_user = accounts["supervisor"]["user"]
    assert admin_user == "admin@workforce.local"
    assert sup_user == "rajesh.supervisor@workforce.local"
    print("[PASS] setup_roles_users.create_default_accounts() verified Admin & Supervisor")

    # 1. Non-Administrator Operations Admin RBAC check
    frappe.set_user(admin_user)
    today = nowdate()
    analytics.get_executive_dashboard(today, today)
    payroll.get_payroll_runs()
    billing.get_client_invoices()
    inventory.get_inventory_dashboard()
    assets.get_assets()
    master_data.list_employees()
    print("[PASS] Non-Administrator Admin (admin@workforce.local) accessed Command Center, Finance, Ops & Master Data")

    # 2. Site Supervisor RBAC check
    frappe.set_user(sup_user)
    verification.get_daily_verification_queue(date=today)
    attendance.get_team_attendance(date=today)
    inventory.get_inventory_dashboard()
    assets.get_assets()

    for fn_name, fn in [
        ("payroll.get_payroll_runs", payroll.get_payroll_runs),
        ("billing.get_client_invoices", billing.get_client_invoices),
        ("master_data.save_client", lambda: master_data.save_client({"client_name": "Blocked"})),
    ]:
        blocked = False
        try:
            fn()
        except frappe.PermissionError:
            blocked = True
        assert blocked, f"Expected PermissionError for Supervisor on {fn_name}"
    print("[PASS] Site Supervisor (rajesh.supervisor@workforce.local) allowed Ops/Verification/Inventory/Assets and blocked from Finance/Master-Data")

    # 3. Dev OTP Toast flow & 5-attempt lockout
    frappe.set_user("Guest")
    res = auth.request_mobile_otp("9999900002")
    assert res["sent"] is True
    assert res["mode"] == "Dev Toast"
    otp_code = res.get("dev_otp")
    assert otp_code and len(otp_code) == 6, "Expected 6-digit dev_otp in Dev Toast mode"
    print("[PASS] Dev OTP Toast mode returned 6-digit dev_otp")

    # Verify invalid OTP lockout after 5 attempts
    for _ in range(5):
        try:
            auth.verify_mobile_otp("9999900002", "000000")
        except frappe.AuthenticationError:
            pass
    assert frappe.cache().get_value("wf_otp:EMP-SUP-01", expires=True) is None
    print("[PASS] OTP invalidated after 5 failed verification attempts")

    # Re-request & verify login works cleanly
    if not hasattr(frappe.local, "login_manager"):
        from types import SimpleNamespace

        frappe.local.login_manager = SimpleNamespace(
            login_as=lambda u: frappe.set_user(u),
            logout=lambda user=None: None,
        )
        frappe.local.session_obj = SimpleNamespace(data=frappe._dict(), update=lambda force=False: None)
    res2 = auth.request_mobile_otp("9999900002")
    ctx = auth.verify_mobile_otp("9999900002", res2["dev_otp"])
    assert ctx["user"] == sup_user
    print("[PASS] Dev OTP Toast login verified")

    frappe.set_user("Administrator")

    # 4. Permanent Employee + User delete & mobile number reuse
    for old_emp in ("EMP-DEL-TEST", "EMP-REUSE-TEST"):
        if frappe.db.exists("WF Employee", old_emp):
            master_data.delete_employee(old_emp)
    tmp_mobile = "9900099999"
    master_data.save_employee({
        "employee_code": "EMP-DEL-TEST",
        "full_name": "Delete Test User",
        "mobile_number": tmp_mobile,
        "email": "deltest@workforce.local",
        "system_role": "Field Employee",
        "status": "Active",
    })
    assert frappe.db.exists("WF Employee", "EMP-DEL-TEST")
    assert frappe.db.exists("User", "deltest@workforce.local")

    master_data.delete_employee("EMP-DEL-TEST")
    assert not frappe.db.exists("WF Employee", "EMP-DEL-TEST"), "WF Employee should be deleted"
    assert not frappe.db.exists("User", "deltest@workforce.local"), "Linked User should be deleted"

    master_data.save_employee({
        "employee_code": "EMP-REUSE-TEST",
        "full_name": "Reuse Mobile User",
        "mobile_number": tmp_mobile,
        "email": "reusetest@workforce.local",
        "system_role": "Field Employee",
        "status": "Active",
    })
    assert frappe.db.exists("WF Employee", "EMP-REUSE-TEST")
    master_data.delete_employee("EMP-REUSE-TEST")
    print("[PASS] Permanent employee + user deletion frees mobile number for immediate reuse")

    # 5. Asset custody clearing & Admin separation from Field Workers
    asset_data = assets.get_assets()
    assignable_ids = {e["name"] for e in asset_data["employees"]}
    assert "EMP-ADMIN-01" not in assignable_ids, "Admin must be excluded from assignable asset employees"
    assert "EMP-SUP-01" in assignable_ids, "Supervisor should be included in assignable asset employees"

    admin_blocked_asset = False
    tmp_asset_code = "AST-P6-TEST"
    if not frappe.db.exists("WF Asset", tmp_asset_code):
        frappe.get_doc({
            "doctype": "WF Asset",
            "asset_code": tmp_asset_code,
            "asset_name": "P6 Test Drill",
            "category": "Power Tool",
            "current_status": "Available",
            "condition": "New",
        }).insert(ignore_permissions=True)

    try:
        assets.issue_asset(asset=tmp_asset_code, employee="EMP-ADMIN-01")
    except Exception:
        admin_blocked_asset = True
    assert admin_blocked_asset, "Expected issue_asset to reject Admin employee"

    assets.issue_asset(asset=tmp_asset_code, employee="EMP-SUP-01")
    ret_res = assets.return_asset(asset=tmp_asset_code, condition="Good", site="__WAREHOUSE__")
    assert ret_res["asset"]["current_status"] == "Available"
    assert not ret_res["asset"].get("assigned_employee"), "assigned_employee must be cleared on return"
    assert not ret_res["asset"].get("assigned_employee_name"), "assigned_employee_name must be cleared on return"
    frappe.db.sql("DELETE FROM `tabWF Asset Movement` WHERE asset = %s", (tmp_asset_code,))
    frappe.delete_doc("WF Asset", tmp_asset_code, force=True, ignore_permissions=True)
    print("[PASS] Asset return clears custody and issue_asset blocks Admin assignment")

    # Payroll & Team Attendance exclude Admin
    pay_prev = payroll.preview_payroll_run(today, today)
    pay_emp_ids = {r["employee"] for r in pay_prev["employees"]}
    assert "EMP-ADMIN-01" not in pay_emp_ids, "Admin must be excluded from payroll run"

    team_att = attendance.get_team_attendance(date=today)
    att_emp_ids = {r["employee"] for r in team_att["records"]}
    assert "EMP-ADMIN-01" not in att_emp_ids, "Admin must be excluded from team attendance"
    print("[PASS] Team Attendance & Payroll exclude monitoring Admins")

    # 6. Verification Queue excludes Admin & Admin cannot punch attendance/work log
    vq = verification.get_daily_verification_queue(date=today)
    vq_emp_ids = {r["employee"] for r in vq["records"]}
    assert "EMP-ADMIN-01" not in vq_emp_ids, "Admin must be excluded from verification queue"

    frappe.set_user(admin_user)
    admin_checkin_blocked = False
    try:
        attendance.check_in(site="Izensphere", latitude=12.9716, longitude=77.5946)
    except Exception:
        admin_checkin_blocked = True
    assert admin_checkin_blocked, "Admin must be blocked from punching field attendance"
    frappe.set_user("Administrator")
    print("[PASS] Verification Queue excludes Admin and Admin is blocked from check_in")

    # 7. 10-hour shift -> 2.0 OT hours @ 1x rate
    ot_emp_code = "EMP-OT-P6"
    if frappe.db.exists("WF Employee", ot_emp_code):
        master_data.delete_employee(ot_emp_code)
    frappe.get_doc({
        "doctype": "WF Employee",
        "employee_code": ot_emp_code,
        "full_name": "OT Test Worker",
        "mobile_number": "9900088888",
        "email": "ottest@workforce.local",
        "system_role": "Field Employee",
        "pay_basis": "Daily",
        "pay_rate": 800.0,
        "status": "Active",
    }).insert(ignore_permissions=True)
    ot_att = frappe.get_doc({
        "doctype": "WF Attendance",
        "employee": ot_emp_code,
        "site": frappe.get_all("WF Project Site", filters={"status": "Active"}, pluck="name")[0],
        "attendance_date": today,
        "total_working_hours": 10.0,
        "override_status": "Not Required",
    }).insert(ignore_permissions=True)
    ot_prev = payroll.preview_payroll_run(today, today)
    ot_row = [r for r in ot_prev["employees"] if r["employee"] == ot_emp_code][0]
    assert ot_row["overtime_hours"] == 2.0, f"Expected 2.0 OT hours, got {ot_row['overtime_hours']}"
    assert ot_row["overtime_pay"] == 200.0, f"Expected 200.0 (1x rate), got {ot_row['overtime_pay']}"
    frappe.delete_doc("WF Attendance", ot_att.name, force=True, ignore_permissions=True)
    master_data.delete_employee(ot_emp_code)
    print("[PASS] 10-hour shift produces 2.0 OT hours paid at 1x rate (200.0)")

    # 8. Sidebar Badges & Global Search RBAC
    frappe.set_user(admin_user)
    admin_badges = analytics.get_sidebar_badges()
    assert set(admin_badges.keys()) == {"pending_verifications", "low_stock_items", "unpaid_invoices"}
    admin_search = analytics.global_search("EMP")
    assert isinstance(admin_search.get("results"), list)

    frappe.set_user(sup_user)
    sup_badges = analytics.get_sidebar_badges()
    assert sup_badges["unpaid_invoices"] == 0, "Supervisor must not see unpaid_invoices badge"
    sup_search = analytics.global_search("INV")
    assert all(r["type"] != "invoice" for r in sup_search.get("results", [])), "Supervisor search must exclude invoices"
    assert all(not r["route"].startswith("/admin") for r in sup_search.get("results", [])), "Supervisor search must exclude /admin routes"

    field_emp = frappe.get_all(
        "WF Employee",
        filters={"system_role": "Field Employee", "status": "Active", "user": ["!=", ""]},
        fields=["user"],
        limit=1,
    )
    if field_emp:
        frappe.set_user(field_emp[0]["user"])
        fe_badges = analytics.get_sidebar_badges()
        assert fe_badges == {"pending_verifications": 0, "low_stock_items": 0, "unpaid_invoices": 0}
        fe_search = analytics.global_search("EMP")
        assert all(r["type"] == "asset" and r["route"] == "/field/assets" for r in fe_search.get("results", []))
    frappe.set_user("Administrator")
    print("[PASS] get_sidebar_badges() & global_search() respect Admin, Supervisor, and Field Employee RBAC")

    print("\nALL PHASE 6 VERIFICATION CHECKS PASSED!")
