import json
import os
import sys
import frappe
from frappe.utils import nowdate

BENCH_DIR = "/home/nahusha/Downloads/frappe-bench"
sys.path.insert(0, os.path.join(BENCH_DIR, "apps", "frappe"))
sys.path.insert(0, os.path.join(BENCH_DIR, "apps", "workforce_management"))


def run_verification():
    os.chdir(os.path.join(BENCH_DIR, "sites"))
    frappe.init(site="workforce.localhost")
    frappe.connect()
    frappe.set_user("Administrator")

    try:
        from workforce_management.api import analytics, assets, billing, inventory, payroll, verification

        today = nowdate()
        suffix = frappe.generate_hash(length=6).upper()

        # 1. Setup Master Data
        client = frappe.get_doc({
            "doctype": "WF Client",
            "client_name": f"P5 Client {suffix}",
            "status": "Active",
            "tax_id": "29ABCDE1234F1Z5",
            "billing_address": "100 MG Road, Bengaluru",
        }).insert(ignore_permissions=True)

        project = frappe.get_doc({
            "doctype": "WF Project",
            "project_name": f"P5 Project {suffix}",
            "client": client.name,
            "status": "In Progress",
        }).insert(ignore_permissions=True)

        site = frappe.get_doc({
            "doctype": "WF Project Site",
            "site_name": f"P5 Site {suffix}",
            "project": project.name,
            "status": "Active",
            "latitude": 12.9716,
            "longitude": 77.5946,
            "geofence_radius_m": 200,
        }).insert(ignore_permissions=True)

        activity = frappe.get_doc({
            "doctype": "WF Activity",
            "activity_name": f"P5 Activity {suffix}",
            "uom": "Metre",
            "standard_rate": 250.0,
            "status": "Active",
        }).insert(ignore_permissions=True)

        wo = frappe.get_doc({
            "doctype": "WF Work Order",
            "work_order_title": f"P5 Work Order {suffix}",
            "project": project.name,
            "site": site.name,
            "status": "In Progress",
            "billing_basis": "Unit Rate",
            "activity": activity.name,
            "target_quantity": 100.0,
            "uom": "Metre",
        }).insert(ignore_permissions=True)

        mat = frappe.get_doc({
            "doctype": "WF Material",
            "material_code": f"MAT-P5-{suffix}",
            "material_name": f"P5 Material {suffix}",
            "uom": "Pcs",
            "standard_unit_cost": 600.0,
            "status": "Active",
        }).insert(ignore_permissions=True)

        test_email = f"p5emp_{suffix.lower()}@workforce.localhost"
        user = frappe.get_doc({
            "doctype": "User",
            "email": test_email,
            "first_name": "P5",
            "last_name": f"Emp{suffix}",
            "enabled": 1,
            "roles": [{"role": "Field Employee"}],
        }).insert(ignore_permissions=True)

        emp = frappe.get_doc({
            "doctype": "WF Employee",
            "employee_code": f"EMP-P5-{suffix}",
            "full_name": f"P5 Employee {suffix}",
            "mobile_number": f"98{int(suffix, 16) % 100000000:08d}",
            "email": test_email,
            "user": user.name,
            "system_role": "Field Employee",
            "pay_basis": "Daily",
            "pay_rate": 800.0,
            "status": "Active",
            "assigned_sites": [{"site": site.name}],
        }).insert(ignore_permissions=True)

        # 2. Attendance (10h -> 1.0 day + 2.0h OT) & Daily Work Log
        att = frappe.get_doc({
            "doctype": "WF Attendance",
            "employee": emp.name,
            "site": site.name,
            "attendance_date": today,
            "total_working_hours": 10.0,
            "override_status": "Not Required",
        }).insert(ignore_permissions=True)

        dwl = frappe.get_doc({
            "doctype": "WF Daily Work Log",
            "employee": emp.name,
            "work_date": today,
            "site": site.name,
            "attendance": att.name,
            "status": "Approved",
            "day_verified": 1,
        }).insert(ignore_permissions=True)

        wal = frappe.get_doc({
            "doctype": "WF Work Activity Line",
            "daily_work_log": dwl.name,
            "work_order": wo.name,
            "activity": activity.name,
            "review_status": "Approved",
            "measurements": [{"start_point": "P0", "end_point": "P40", "quantity": 40.0}],
        }).insert(ignore_permissions=True)

        wme = frappe.get_doc({
            "doctype": "WF Work Material Entry",
            "daily_work_log": dwl.name,
            "material": mat.name,
            "usage_type": "Local Purchase",
            "quantity": 2.0,
            "unit_cost": 600.0,
            "total_cost": 1200.0,
            "review_status": "Approved",
        }).insert(ignore_permissions=True)

        frappe.db.commit()

        # 3. Verify Payroll
        prev_pay = payroll.preview_payroll_run(today, today, site.name)
        assert len(prev_pay["employees"]) == 1, f"Expected 1 employee, got {prev_pay['employees']}"
        row = prev_pay["employees"][0]
        assert row["base_pay"] == 800.0, f"Expected base_pay 800, got {row['base_pay']}"
        assert row["overtime_pay"] == 300.0, f"Expected overtime_pay 300, got {row['overtime_pay']}"
        assert row["local_purchase_reimbursement"] == 1200.0, f"Expected reimb 1200, got {row['local_purchase_reimbursement']}"
        assert row["net_pay"] == 2300.0, f"Expected net_pay 2300, got {row['net_pay']}"
        print("[PASS] Payroll preview calculation (Daily + 1.5x OT + Local Purchase reimbursement)")

        run_detail = payroll.create_payroll_run(today, today, site.name, "Phase 5 test run")
        run_name = run_detail["run"]["name"]
        ps_name = run_detail["payslips"][0]["name"]
        assert run_detail["run"]["net_payable"] == 2300.0

        # Adjustment
        adj_detail = payroll.update_payslip_adjustment(ps_name, bonus=500, deductions=100, remarks="Bonus")
        assert adj_detail["payslips"][0]["net_pay"] == 2700.0
        assert adj_detail["run"]["net_payable"] == 2700.0
        print("[PASS] Payslip bonus/deduction adjustment recalculates run totals")

        # Approve
        app_detail = payroll.approve_payroll_run(run_name)
        assert app_detail["run"]["status"] == "Approved"

        # Duplicate period overlap rejection
        overlap_blocked = False
        try:
            payroll.create_payroll_run(today, today, site.name, "Duplicate")
        except Exception:
            overlap_blocked = True
        assert overlap_blocked, "Expected overlapping payroll run to be blocked"
        print("[PASS] Duplicate overlapping Approved/Paid payroll period blocked")

        # Mark Paid & CSV Export
        paid_detail = payroll.mark_payroll_run_paid(run_name)
        assert paid_detail["run"]["status"] == "Paid"
        csv_res = payroll.export_payroll_csv(run_name)
        assert "2700" in csv_res["csv_content"]
        print("[PASS] Payroll approve, mark paid & CSV export")

        # Field Employee get_my_payslips
        frappe.set_user(user.name)
        my_ps = payroll.get_my_payslips()
        assert len(my_ps["payslips"]) == 1
        assert my_ps["payslips"][0]["net_pay"] == 2700.0
        assert len(my_ps["payslips"][0]["reimbursement_items"]) == 1
        frappe.set_user("Administrator")
        print("[PASS] Field employee get_my_payslips() returns Paid payslip & reimbursement items")

        # 4. Verify Client Billing
        prev_bill = billing.preview_client_billing(client.name, project.name, today, today, site.name)
        assert len(prev_bill["items"]) == 1
        assert prev_bill["subtotal"] == 10000.0
        assert prev_bill["gst_amount"] == 1800.0
        assert prev_bill["grand_total"] == 11800.0
        print("[PASS] Client billing preview (verified qty * rate + 18% GST)")

        inv_det = billing.create_client_invoice({
            "client": client.name,
            "project": project.name,
            "project_site": site.name,
            "billing_start": today,
            "billing_end": today,
        })
        inv_name = inv_det["invoice"]["name"]
        assert inv_det["client_details"]["tax_id"] == "29ABCDE1234F1Z5"

        # Double-billing prevention
        re_prev = billing.preview_client_billing(client.name, project.name, today, today, site.name)
        assert len(re_prev["items"]) == 0, "Expected empty preview after invoicing"
        print("[PASS] Double-billing prevention verified")

        # Issue & Partial -> Full Payment
        billing.issue_client_invoice(inv_name)
        p1 = billing.record_invoice_payment(inv_name, 5000.0, "NEFT-001")
        assert p1["invoice"]["status"] == "Partially Paid"
        assert p1["invoice"]["balance_due"] == 6800.0
        p2 = billing.record_invoice_payment(inv_name, 6800.0, "NEFT-002")
        assert p2["invoice"]["status"] == "Paid"
        assert p2["invoice"]["balance_due"] == 0.0
        print("[PASS] Invoice payment recording (Partially Paid -> Paid)")

        # Cancel Invoice releases work line
        wal2 = frappe.get_doc({
            "doctype": "WF Work Activity Line",
            "daily_work_log": dwl.name,
            "work_order": wo.name,
            "activity": activity.name,
            "review_status": "Approved",
            "measurements": [{"start_point": "P40", "end_point": "P50", "quantity": 10.0}],
        }).insert(ignore_permissions=True)
        frappe.db.commit()

        inv2 = billing.create_client_invoice({
            "client": client.name,
            "project": project.name,
            "project_site": site.name,
            "billing_start": today,
            "billing_end": today,
        })
        billing.cancel_client_invoice(inv2["invoice"]["name"])
        re_prev2 = billing.preview_client_billing(client.name, project.name, today, today, site.name)
        assert len(re_prev2["items"]) == 1 and re_prev2["items"][0]["verified_qty"] == 10.0
        print("[PASS] Invoice cancellation releases work lines back to unbilled")

        # 5. Executive Analytics
        dash = analytics.get_executive_dashboard(today, today, project.name, site.name)
        assert dash["kpis"]["verified_billable_value"] == 12500.0
        assert dash["kpis"]["material_spend"] == 1200.0
        assert len(dash["daily_trend"]) == 14
        assert len(dash["work_order_progress"]) >= 1
        wo_prog = [w for w in dash["work_order_progress"] if w["work_order"] == wo.name][0]
        assert wo_prog["completion_pct"] == 50.0
        assert len(dash["site_financials"]) == 1
        print("[PASS] Executive Analytics API (KPIs, 14-day trend, WO progress, site financials, alerts)")

        # 6. Phase 3 & 4 Regression Checks
        verification.get_daily_verification_queue(date=today, site=site.name)
        inventory.get_inventory_dashboard(site=site.name)
        assets.get_assets(site=site.name)
        print("[PASS] Phase 3 & 4 regression checks passed")

        # Cleanup test records
        frappe.db.sql("DELETE FROM `tabWF Client Invoice` WHERE project = %s", (project.name,))
        frappe.db.sql("DELETE FROM `tabWF Payslip` WHERE payroll_run = %s", (run_name,))
        frappe.db.sql("DELETE FROM `tabWF Payroll Run` WHERE name = %s", (run_name,))
        frappe.db.sql("DELETE FROM `tabWF Work Material Entry` WHERE daily_work_log = %s", (dwl.name,))
        frappe.db.sql("DELETE FROM `tabWF Work Activity Line` WHERE daily_work_log = %s", (dwl.name,))
        frappe.db.sql("DELETE FROM `tabWF Daily Work Log` WHERE name = %s", (dwl.name,))
        frappe.db.sql("DELETE FROM `tabWF Attendance` WHERE name = %s", (att.name,))
        frappe.delete_doc("WF Employee", emp.name, force=True, ignore_permissions=True)
        frappe.delete_doc("User", user.name, force=True, ignore_permissions=True)
        frappe.delete_doc("WF Material", mat.name, force=True, ignore_permissions=True)
        frappe.delete_doc("WF Work Order", wo.name, force=True, ignore_permissions=True)
        frappe.delete_doc("WF Activity", activity.name, force=True, ignore_permissions=True)
        frappe.delete_doc("WF Project Site", site.name, force=True, ignore_permissions=True)
        frappe.delete_doc("WF Project", project.name, force=True, ignore_permissions=True)
        frappe.delete_doc("WF Client", client.name, force=True, ignore_permissions=True)
        frappe.db.commit()
        print("\nALL PHASE 5 & REGRESSION CHECKS PASSED!")
    finally:
        frappe.destroy()


if __name__ == "__main__":
    run_verification()
