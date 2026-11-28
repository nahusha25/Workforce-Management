import os
import sys
from unittest.mock import MagicMock, patch
import frappe
from frappe.utils import nowdate

BENCH_DIR = "/home/nahusha/Downloads/frappe-bench"
sys.path.insert(0, os.path.join(BENCH_DIR, "apps", "frappe"))
sys.path.insert(0, os.path.join(BENCH_DIR, "apps", "workforce_management"))


def run_verification():
    os.chdir(os.path.join(BENCH_DIR, "sites"))
    frappe.init(site="workforce.localhost")
    frappe.connect()

    try:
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
            settings,
            verification,
        )

        frappe.set_user("Administrator")
        accounts = setup_roles_users.create_default_accounts()
        admin_user = accounts["admin"]["user"]
        sup_user = accounts["supervisor"]["user"]
        assert admin_user == "admin@workforce.local"
        assert sup_user == "rajesh.supervisor@workforce.local"
        print("[PASS] setup_roles_users.create_default_accounts() created/verified Admin & Supervisor")

        # 1. Non-Administrator Operations Admin RBAC check
        frappe.set_user(admin_user)
        today = nowdate()
        analytics.get_executive_dashboard(today, today)
        payroll.get_payroll_runs()
        billing.get_client_invoices()
        inventory.get_inventory_dashboard()
        assets.get_assets()
        master_data.list_employees()
        sms_cfg = settings.get_sms_settings()
        assert "sms_mode" in sms_cfg
        print("[PASS] Non-Administrator Admin (admin@workforce.local) accessed all Command Center, Finance, Ops & Settings APIs")

        # 2. Site Supervisor RBAC check
        frappe.set_user(sup_user)
        verification.get_daily_verification_queue(date=today)
        attendance.get_team_attendance(date=today)
        inventory.get_inventory_dashboard()
        assets.get_assets()

        for fn_name, fn in [
            ("payroll.get_payroll_runs", payroll.get_payroll_runs),
            ("billing.get_client_invoices", billing.get_client_invoices),
            ("settings.get_sms_settings", settings.get_sms_settings),
            ("master_data.save_client", lambda: master_data.save_client({"client_name": "Blocked"})),
        ]:
            blocked = False
            try:
                fn()
            except frappe.PermissionError:
                blocked = True
            assert blocked, f"Expected PermissionError for Supervisor on {fn_name}"
        print("[PASS] Site Supervisor (rajesh.supervisor@workforce.local) allowed Ops/Verification/Inventory/Assets and blocked from Finance/Settings/Master-Data")

        # 3. Live SMS OTP security & mocked provider dispatch
        frappe.set_user("Administrator")
        cache = frappe.cache()
        cache.delete_value("wf_otp_cooldown:EMP-SUP-01")
        cache.delete_value("wf_otp_rate:EMP-SUP-01")
        cache.delete_value("wf_otp:EMP-SUP-01")

        settings.save_sms_settings({
            "sms_mode": "Live SMS",
            "sms_provider": "Twilio",
            "api_key": "AC_TEST_SID",
            "api_secret": "TEST_TOKEN",
            "sender_id": "+14155552671",
            "otp_expiry_minutes": 5,
            "otp_resend_cooldown_seconds": 60,
        })

        mock_resp = MagicMock()
        mock_resp.status_code = 201
        mock_resp.json.return_value = {"sid": "SM_TEST_123"}

        with patch("workforce_management.services.sms.requests.post", return_value=mock_resp) as mock_post:
            res = auth.request_mobile_otp("9999900002")
            assert res["sent"] is True
            assert res["mode"] == "Live SMS"
            assert "dev_otp" not in res, "dev_otp must NEVER be returned in Live SMS mode"
            assert mock_post.called, "Twilio HTTP POST should have been called"
        print("[PASS] Live SMS mode dispatches via provider and omits dev_otp")

        # Cooldown check
        cooldown_blocked = False
        try:
            auth.request_mobile_otp("9999900002")
        except Exception as exc:
            if "Please wait" in str(exc):
                cooldown_blocked = True
        assert cooldown_blocked, "Expected cooldown to block rapid OTP resend"
        print("[PASS] OTP resend cooldown enforced")

        # Max 5 failed attempts lockout
        for i in range(5):
            try:
                auth.verify_mobile_otp("9999900002", "000000")
            except frappe.AuthenticationError:
                pass
        assert cache.get_value("wf_otp:EMP-SUP-01") is None, "OTP should be invalidated after 5 failed attempts"
        print("[PASS] OTP invalidated after 5 failed verification attempts")

        # Restore Dev Toast mode for local testing
        settings.save_sms_settings({"sms_mode": "Dev Toast"})
        cache.delete_value("wf_otp_cooldown:EMP-SUP-01")
        cache.delete_value("wf_otp_rate:EMP-SUP-01")
        print("\nALL PHASE 6 VERIFICATION CHECKS PASSED!")
    finally:
        frappe.destroy()


if __name__ == "__main__":
    run_verification()
