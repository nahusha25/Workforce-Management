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

        frappe.local.login_manager = SimpleNamespace(login_as=lambda u: frappe.set_user(u))
        frappe.local.session_obj = SimpleNamespace(data=frappe._dict(), update=lambda force=False: None)
    res2 = auth.request_mobile_otp("9999900002")
    ctx = auth.verify_mobile_otp("9999900002", res2["dev_otp"])
    assert ctx["user"] == sup_user
    print("[PASS] Dev OTP Toast login verified")

    frappe.set_user("Administrator")
    print("\nALL PHASE 6 VERIFICATION CHECKS PASSED!")
