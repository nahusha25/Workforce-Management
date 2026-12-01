import frappe
from frappe.utils import add_days, now_datetime, nowdate


def _cleanup_test_records():
    """Remove any leftover test records from previous interrupted runs (if any)."""
    frappe.db.sql("DELETE FROM `tabWF Payslip` WHERE employee IN ('EMP-SUB-TEST-1', 'EMP-SUB-TEST-2')")
    frappe.db.sql("DELETE FROM `tabWF Payroll Run` WHERE notes = '__VERIFY_SUB_INV_TEST__'")
    frappe.db.sql("DELETE FROM `tabWF Attendance` WHERE employee IN ('EMP-SUB-TEST-1', 'EMP-SUB-TEST-2')")
    frappe.db.sql("DELETE FROM `tabWF Work Material Entry` WHERE daily_work_log IN (SELECT name FROM `tabWF Daily Work Log` WHERE remarks = '__VERIFY_SUB_INV_TEST__')")
    frappe.db.sql("DELETE FROM `tabWF Daily Work Log` WHERE remarks = '__VERIFY_SUB_INV_TEST__'")
    frappe.db.sql("DELETE FROM `tabWF Material Movement` WHERE remarks LIKE '%__VERIFY_SUB_INV_TEST__%'")
    frappe.db.sql("DELETE FROM `tabWF Site Stock` WHERE site = 'SITE-TEST-IZEN' AND material = 'MAT-TEST-001'")
    for emp in ("EMP-SUB-TEST-1", "EMP-SUB-TEST-2"):
        if frappe.db.exists("WF Employee", emp):
            frappe.delete_doc("WF Employee", emp, force=True, ignore_permissions=True)
    for u in ("subtest1@workforce.local", "subtest2@workforce.local"):
        if frappe.db.exists("User", u):
            frappe.delete_doc("User", u, force=True, ignore_permissions=True)
    if frappe.db.exists("WF Subcontractor", "Sri Balaji Test Manpower"):
        frappe.delete_doc("WF Subcontractor", "Sri Balaji Test Manpower", force=True, ignore_permissions=True)
    if frappe.db.exists("WF Material", "MAT-TEST-001"):
        frappe.delete_doc("WF Material", "MAT-TEST-001", force=True, ignore_permissions=True)
    if frappe.db.exists("WF Project Site", "SITE-TEST-IZEN"):
        frappe.delete_doc("WF Project Site", "SITE-TEST-IZEN", force=True, ignore_permissions=True)
    if frappe.db.exists("WF Project", "PROJ-TEST-IZEN"):
        frappe.delete_doc("WF Project", "PROJ-TEST-IZEN", force=True, ignore_permissions=True)
    if frappe.db.exists("WF Client", "Test Izensphere Client"):
        frappe.delete_doc("WF Client", "Test Izensphere Client", force=True, ignore_permissions=True)
    frappe.db.commit()


def run():
    from workforce_management.api import inventory, master_data, payroll, verification, work_log

    frappe.set_user("Administrator")
    _cleanup_test_records()

    # Disable commit during test so we can rollback cleanly at the end
    orig_commit = frappe.db.commit
    frappe.db.commit = lambda: None

    try:
        # =========================================================
        # FEATURE 1: SUBCONTRACTING
        # =========================================================
        sc = master_data.create_subcontractor({
            "company_name": "Sri Balaji Test Manpower",
            "contact_person": "Suresh Reddy",
            "mobile": "9888877777",
            "email": "accounts@balajitest.in",
            "gstin": "29ABCDE1234F1Z5",
            "bank_details": "HDFC Bank A/C 1234567890 IFSC HDFC0000123",
            "default_billing_basis": "Daily",
            "status": "Active",
        })
        assert sc["name"] == "Sri Balaji Test Manpower"

        master_data.update_subcontractor({
            "name": sc["name"],
            "notes": "Updated test note",
        })
        all_sc = master_data.get_subcontractors()
        assert any(s["name"] == sc["name"] for s in all_sc)
        print("[PASS] Subcontractor CRUD (create, update, list) verified")

        # Create 2 Contract employees linked to Sri Balaji Test Manpower
        for idx, (code, name, mobile, rate) in enumerate([
            ("EMP-SUB-TEST-1", "Sub Worker One", "9811100001", 800),
            ("EMP-SUB-TEST-2", "Sub Worker Two", "9811100002", 1000),
        ], start=1):
            master_data.save_employee({
                "employee_code": code,
                "full_name": name,
                "mobile_number": mobile,
                "email": f"subtest{idx}@workforce.local",
                "system_role": "Field Employee",
                "classification": "Contract",
                "subcontractor": sc["name"],
                "pay_basis": "Daily",
                "pay_rate": rate,
                "status": "Active",
            })

        # Verify changing classification to Regular clears subcontractor
        master_data.save_employee({
            "name": "EMP-SUB-TEST-1",
            "classification": "Regular",
            "subcontractor": sc["name"],
        })
        assert frappe.db.get_value("WF Employee", "EMP-SUB-TEST-1", "subcontractor") in (None, "")
        # Restore to Contract + Subcontractor
        master_data.save_employee({
            "name": "EMP-SUB-TEST-1",
            "classification": "Contract",
            "subcontractor": sc["name"],
        })
        assert frappe.db.get_value("WF Employee", "EMP-SUB-TEST-1", "subcontractor") == sc["name"]
        print("[PASS] Contract employee linking & auto-clear on Regular verified")

        # Create test Client / Project / Sites first (needed for WF Attendance.site)
        master_data.save_client({"client_name": "Test Izensphere Client", "status": "Active"})
        proj = frappe.new_doc("WF Project")
        proj.project_name = "PROJ-TEST-IZEN"
        proj.client = "Test Izensphere Client"
        proj.status = "In Progress"
        proj.insert(ignore_permissions=True)

        site = frappe.new_doc("WF Project Site")
        site.site_name = "SITE-TEST-IZEN"
        site.project = proj.name
        site.latitude = 12.9716
        site.longitude = 77.5946
        site.status = "Active"
        site.insert(ignore_permissions=True)

        site2 = frappe.new_doc("WF Project Site")
        site2.site_name = "SITE-TEST-IZEN-2"
        site2.project = proj.name
        site2.latitude = 12.9720
        site2.longitude = 77.5950
        site2.status = "Active"
        site2.insert(ignore_permissions=True)

        # Create Attendance for both workers (10 hours each -> 1 day + 2h OT @ 1x)
        test_date = add_days(nowdate(), -2)
        for code in ("EMP-SUB-TEST-1", "EMP-SUB-TEST-2"):
            att = frappe.new_doc("WF Attendance")
            att.employee = code
            att.site = site.name
            att.attendance_date = test_date
            att.check_in_time = f"{test_date} 08:00:00"
            att.check_out_time = f"{test_date} 18:00:00"
            att.total_working_hours = 10.0
            att.override_status = "Approved"
            att.insert(ignore_permissions=True)

        run_detail = payroll.create_payroll_run(
            period_start=test_date,
            period_end=test_date,
            notes="__VERIFY_SUB_INV_TEST__",
        )
        run_name = run_detail["run"]["name"]
        sub_slips = [
            p for p in run_detail["payslips"]
            if p["employee"] in ("EMP-SUB-TEST-1", "EMP-SUB-TEST-2")
        ]
        assert len(sub_slips) == 2
        for p in sub_slips:
            assert p["payout_recipient"] == "Subcontractor"
            assert p["subcontractor"] == sc["name"]

        # Worker 1: 800 + 2 * (800/8) = 1000; Worker 2: 1000 + 2 * (1000/8) = 1250 -> Total = 2250
        payouts = payroll.get_subcontractor_payouts(payroll_run=run_name, subcontractor=sc["name"])
        assert len(payouts) == 1
        payout = payouts[0]
        assert payout["worker_count"] == 2
        assert abs(payout["total_payable"] - 2250.0) < 0.01, f"Expected 2250.0, got {payout['total_payable']}"
        assert payout["status"] == "Draft"

        payroll.approve_payroll_run(run_name)
        paid_res = payroll.mark_subcontractor_payout_paid(
            payroll_run=run_name,
            subcontractor=sc["name"],
            payment_reference="UTR-TEST-9988",
        )
        assert paid_res["marked_paid"] == 2
        payouts_after = payroll.get_subcontractor_payouts(payroll_run=run_name, subcontractor=sc["name"])
        assert payouts_after[0]["status"] == "Paid"
        print("[PASS] Payroll aggregation (2 workers -> 1 Subcontractor = ₹2250.00) & mark_subcontractor_payout_paid verified")

        # =========================================================
        # FEATURE 2: CLIENT-SUPPLIED INVENTORY
        # =========================================================
        mat = frappe.new_doc("WF Material")
        mat.material_code = "MAT-TEST-001"
        mat.material_name = "Test Cat6 Cable"
        mat.uom = "Meter"
        mat.standard_unit_cost = 25.0
        mat.status = "Active"
        mat.insert(ignore_permissions=True)

        # Inward 100 Company Owned and 50 Client Supplied for SAME (site, material)
        inw_comp = inventory.record_stock_inward(
            site=site.name,
            material=mat.name,
            quantity=100,
            stock_ownership="Company Owned",
            remarks="__VERIFY_SUB_INV_TEST__",
        )
        inw_client = inventory.record_stock_inward(
            site=site.name,
            material=mat.name,
            quantity=50,
            unit_cost=999,  # Must be forced to 0 for Client Supplied
            stock_ownership="Client Supplied",
            client_handover_ref="GP-IZEN-001",
            remarks="__VERIFY_SUB_INV_TEST__",
        )
        assert float(inw_comp["stock"]["current_qty"]) == 100.0
        assert float(inw_client["stock"]["current_qty"]) == 50.0
        assert inw_client["stock"]["client"] == "Test Izensphere Client"
        assert float(inw_client["stock"]["valuation_amount"]) == 0.0
        assert float(inw_client["movement"]["unit_cost"]) == 0.0
        assert float(inw_client["movement"]["total_cost"]) == 0.0
        print("[PASS] Dual-bucket isolation (Company=100, Client=50, ₹0 cost) for same site+material verified")

        # Consume 10 from Client Supplied via Work Log + Verification Approval
        dwl = frappe.new_doc("WF Daily Work Log")
        dwl.employee = "EMP-SUB-TEST-1"
        dwl.work_date = test_date
        dwl.site = site.name
        dwl.status = "Submitted"
        dwl.remarks = "__VERIFY_SUB_INV_TEST__"
        dwl.insert(ignore_permissions=True)

        wme = frappe.new_doc("WF Work Material Entry")
        wme.daily_work_log = dwl.name
        wme.material = mat.name
        wme.usage_type = "Site Stock"
        wme.stock_ownership = "Client Supplied"
        wme.quantity = 10
        wme.insert(ignore_permissions=True)
        assert float(wme.unit_cost) == 0.0
        assert float(wme.total_cost) == 0.0

        verification.review_work_item("material", wme.name, "Approved")

        comp_qty = work_log.get_site_material_stock(site.name, mat.name, "Company Owned")["available_qty"]
        client_qty = work_log.get_site_material_stock(site.name, mat.name, "Client Supplied")["available_qty"]
        assert comp_qty == 100.0, f"Company stock should remain 100.0, got {comp_qty}"
        assert client_qty == 40.0, f"Client stock should drop to 40.0, got {client_qty}"
        print("[PASS] Work log consumption deducted only Client Supplied (50 -> 40), Company Owned untouched (100)")

        # Block inter-site transfer on Client Supplied stock
        blocked = False
        try:
            inventory.transfer_site_stock(
                from_site=site.name,
                to_site=site2.name,
                material=mat.name,
                quantity=5,
                stock_ownership="Client Supplied",
            )
        except Exception as exc:
            if "cannot be transferred to another site" in str(exc):
                blocked = True
        assert blocked, "Expected inter-site transfer to be blocked for Client Supplied stock"
        print("[PASS] Inter-site transfer blocked on Client Supplied stock")

        # Return 15 unused Client Supplied stock to client
        ret = inventory.return_client_stock(
            site=site.name,
            material=mat.name,
            quantity=15,
            client_handover_ref="RET-IZEN-001",
            remarks="__VERIFY_SUB_INV_TEST__",
        )
        assert float(ret["stock"]["current_qty"]) == 25.0
        assert ret["movement"]["movement_type"] == "Return to Client"
        assert ret["movement"]["stock_ownership"] == "Client Supplied"
        print("[PASS] Return to Client deducted Client Supplied (40 -> 25) and logged ledger entry")

    finally:
        frappe.db.commit = orig_commit
        frappe.db.rollback()
        print("[CLEANUP] Rolled back all test mutations cleanly (zero dummy data left behind)")
