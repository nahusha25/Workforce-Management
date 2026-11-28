import frappe
from frappe.utils import nowdate
from workforce_management.api.inventory import (
    adjust_site_stock,
    get_inventory_dashboard,
    get_stock_movements,
    record_stock_inward,
    transfer_site_stock,
)
from workforce_management.api.assets import (
    get_asset_history,
    get_assets,
    get_my_assigned_assets,
    issue_asset,
    log_asset_issue,
    return_asset,
    save_asset,
)
from workforce_management.api.work_log import get_site_material_stock, save_daily_work_log
from workforce_management.api.verification import review_work_item


def _ensure_test_master_data():
    cli_name = frappe.db.get_value("WF Client", {"client_name": "Phase4 Test Client"}, "name")
    if not cli_name:
        cli_name = frappe.get_doc({"doctype": "WF Client", "client_name": "Phase4 Test Client", "status": "Active"}).insert(ignore_permissions=True).name

    proj_name = frappe.db.get_value("WF Project", {"project_name": "Phase4 Test Project"}, "name")
    if not proj_name:
        proj_name = frappe.get_doc({"doctype": "WF Project", "project_name": "Phase4 Test Project", "client": cli_name, "status": "In Progress"}).insert(ignore_permissions=True).name

    site_names = {}
    for code, name in [("TEST-SITE-A", "Site Alpha P4"), ("TEST-SITE-B", "Site Beta P4")]:
        s_name = frappe.db.get_value("WF Project Site", {"site_name": name}, "name")
        if not s_name:
            s_name = frappe.get_doc({
                "doctype": "WF Project Site",
                "site_name": name,
                "project": proj_name,
                "latitude": 12.9716,
                "longitude": 77.5946,
                "geofence_radius_m": 200,
                "status": "Active",
            }).insert(ignore_permissions=True).name
        site_names[code] = s_name

    mat_name = frappe.db.get_value("WF Material", {"material_code": "TEST-MAT-P4"}, "name")
    if not mat_name:
        mat_name = frappe.get_doc({
            "doctype": "WF Material",
            "material_code": "TEST-MAT-P4",
            "material_name": "CAT6 Cable P4",
            "category": "Cabling",
            "uom": "Metre",
            "standard_unit_cost": 50.0,
            "status": "Active",
        }).insert(ignore_permissions=True).name

    act_name = frappe.db.get_value("WF Activity", {"activity_name": "Cable Laying P4"}, "name")
    if not act_name:
        act_name = frappe.get_doc({
            "doctype": "WF Activity",
            "activity_name": "Cable Laying P4",
            "category": "Cabling",
            "uom": "Metre",
            "standard_rate": 100.0,
            "status": "Active",
        }).insert(ignore_permissions=True).name

    wo_name = frappe.db.get_value("WF Work Order", {"work_order_title": "Phase4 Cable Laying"}, "name")
    if not wo_name:
        wo_name = frappe.get_doc({
            "doctype": "WF Work Order",
            "work_order_title": "Phase4 Cable Laying",
            "project": proj_name,
            "site": site_names["TEST-SITE-A"],
            "activity": act_name,
            "target_quantity": 500,
            "status": "In Progress",
        }).insert(ignore_permissions=True).name

    # Ensure test user & employee
    test_email = "p4worker@workforce.localhost"
    if not frappe.db.exists("User", test_email):
        u = frappe.get_doc({
            "doctype": "User",
            "email": test_email,
            "first_name": "Phase4",
            "last_name": "Worker",
            "enabled": 1,
            "send_welcome_email": 0,
        })
        u.insert(ignore_permissions=True)
        u.add_roles("Field Employee")

    emp_name = frappe.db.get_value("WF Employee", {"employee_code": "EMP-P4-001"}, "name")
    if not emp_name:
        emp = frappe.get_doc({
            "doctype": "WF Employee",
            "employee_code": "EMP-P4-001",
            "full_name": "Phase4 Worker",
            "mobile_number": "9999900004",
            "email": test_email,
            "user": test_email,
            "system_role": "Field Employee",
            "classification": "Regular",
            "status": "Active",
        })
        emp.append("assigned_sites", {"site": site_names["TEST-SITE-A"]})
        emp.insert(ignore_permissions=True)
        emp_name = emp.name

    return emp_name, test_email, site_names["TEST-SITE-A"], site_names["TEST-SITE-B"], mat_name, wo_name, act_name


def run():
    frappe.set_user("Administrator")
    emp_name, test_email, site_a, site_b, mat_name, wo_name, act_name = _ensure_test_master_data()

    # Clean up previous test stock/movements/assets if re-running
    for ss in frappe.get_all("WF Site Stock", filters={"material": mat_name}, pluck="name"):
        frappe.delete_doc("WF Site Stock", ss, ignore_permissions=True)
    frappe.db.sql("DELETE FROM `tabWF Material Movement` WHERE material = %s", (mat_name,))
    if frappe.db.exists("WF Asset", "AST-P4-001"):
        frappe.db.sql("DELETE FROM `tabWF Asset Movement` WHERE asset = 'AST-P4-001'")
        frappe.delete_doc("WF Asset", "AST-P4-001", ignore_permissions=True)
    for log_name in frappe.get_all("WF Daily Work Log", filters={"employee": emp_name, "work_date": nowdate()}, pluck="name"):
        for l in frappe.get_all("WF Work Activity Line", filters={"daily_work_log": log_name}, pluck="name"):
            frappe.delete_doc("WF Work Activity Line", l, ignore_permissions=True)
        for m in frappe.get_all("WF Work Material Entry", filters={"daily_work_log": log_name}, pluck="name"):
            frappe.delete_doc("WF Work Material Entry", m, ignore_permissions=True)
        frappe.delete_doc("WF Daily Work Log", log_name, ignore_permissions=True)
    frappe.db.commit()

    # 1. Stock Inward
    inward_res = record_stock_inward(
        site=site_a,
        material=mat_name,
        quantity=100,
        reorder_level=30,
        remarks="Initial inward for Phase 4 test",
    )
    assert float(inward_res["stock"]["current_qty"]) == 100.0
    assert int(inward_res["stock"]["is_low_stock"]) == 0
    print("PASS: Stock Inward created 100 units at Site A")

    # 2. Live get_site_material_stock
    live_stock = get_site_material_stock(site_a, mat_name)
    assert live_stock["tracking_enabled"] is True
    assert float(live_stock["available_qty"]) == 100.0
    assert float(live_stock["reorder_level"]) == 30.0
    assert live_stock["is_low_stock"] is False
    print("PASS: get_site_material_stock returns live balance & tracking_enabled=True")

    # 3. Inter-Site Transfer (valid + insufficient rejection)
    tr_res = transfer_site_stock(
        from_site=site_a,
        to_site=site_b,
        material=mat_name,
        quantity=40,
        remarks="Transfer to Site B",
    )
    assert float(tr_res["from_stock"]["current_qty"]) == 60.0
    assert float(tr_res["to_stock"]["current_qty"]) == 40.0

    insufficient_rejected = False
    try:
        transfer_site_stock(
            from_site=site_a,
            to_site=site_b,
            material=mat_name,
            quantity=999,
            remarks="Should fail",
        )
    except Exception:
        insufficient_rejected = True
    assert insufficient_rejected, "Expected insufficient stock transfer to fail"
    print("PASS: Inter-Site Transfer & insufficient-stock rejection")

    # 4. Phase 3 Integration: Work Log Material Approval -> Auto-Deduct + Idempotency + Low Stock Flag
    frappe.set_user(test_email)
    log = save_daily_work_log({
        "work_date": nowdate(),
        "site": site_a,
        "submit": True,
        "activity_lines": [{
            "work_order": wo_name,
            "activity": act_name,
            "measurements": [{"start_point": "0m", "end_point": "35m", "quantity": 35}],
        }],
        "material_entries": [{
            "material": mat_name,
            "usage_type": "Site Stock",
            "quantity": 35,
        }],
    })
    mat_entry_name = log["material_entries"][0]["name"]

    frappe.set_user("Administrator")
    review_work_item("material", mat_entry_name, "Approved", "Verified site stock consumption")
    # Remaining at Site A should be 60 - 35 = 25 <= reorder_level (30) -> is_low_stock = True
    after_approve = get_site_material_stock(site_a, mat_name)
    assert float(after_approve["available_qty"]) == 25.0, f"Expected 25.0, got {after_approve}"
    assert after_approve["is_low_stock"] is True

    # Idempotency check: re-approve should NOT double-deduct
    review_work_item("material", mat_entry_name, "Approved", "Re-approved idempotency check")
    after_reapprove = get_site_material_stock(site_a, mat_name)
    assert float(after_reapprove["available_qty"]) == 25.0
    print("PASS: Phase 3 approval auto-deducts Site Stock, triggers low_stock, and is idempotent")

    # 5. Stock Adjustment
    adj_res = adjust_site_stock(
        site=site_a,
        material=mat_name,
        adjustment_mode="Add",
        quantity=10,
        remarks="Cycle count correction",
    )
    assert float(adj_res["stock"]["current_qty"]) == 35.0
    assert int(adj_res["stock"]["is_low_stock"]) == 0
    dash = get_inventory_dashboard(site=site_a)
    assert dash["summary"]["active_skus"] >= 1
    movs = get_stock_movements(material=mat_name)
    assert len(movs) >= 4
    print("PASS: Stock Adjustment & Inventory Dashboard/Movements")

    # 6. Physical Asset Lifecycle: Create -> Issue -> Block Double-Issue -> Return -> Maintenance -> History
    asset = save_asset({
        "asset_code": "AST-P4-001",
        "asset_name": "Fluke Cable Tester P4",
        "category": "Testing Equipment",
        "serial_number": "FLK-998877",
        "purchase_cost": 45000,
        "condition": "New",
    })
    assert asset["current_status"] == "Available"

    issued = issue_asset(
        asset="AST-P4-001",
        employee=emp_name,
        site=site_a,
        condition="Good",
        remarks="Issued for testing",
    )
    assert issued["asset"]["current_status"] == "Assigned"
    assert issued["asset"]["assigned_employee"] == emp_name

    # Block double issue
    double_issue_blocked = False
    try:
        issue_asset(asset="AST-P4-001", employee=emp_name, site=site_b)
    except Exception:
        double_issue_blocked = True
    assert double_issue_blocked, "Expected double-issue to be blocked"

    # Field employee can see assigned asset
    frappe.set_user(test_email)
    my_assets = get_my_assigned_assets()
    assert any(a["asset_code"] == "AST-P4-001" for a in my_assets["assets"])

    frappe.set_user("Administrator")
    returned = return_asset(asset="AST-P4-001", condition="Good", remarks="Returned cleanly")
    assert returned["asset"]["current_status"] == "Available"
    assert not returned["asset"]["assigned_employee"]

    maint = log_asset_issue(
        asset="AST-P4-001",
        action_type="Maintenance Start",
        remarks="Annual calibration",
    )
    assert maint["asset"]["current_status"] == "Under Maintenance"

    hist = get_asset_history("AST-P4-001")
    assert len(hist["history"]) == 4  # Registered, Issued, Returned, Maintenance Start
    assets_list = get_assets(search="AST-P4-001")
    assert len(assets_list["assets"]) == 1
    print("PASS: Asset lifecycle (Create -> Issue -> Block Double-Issue -> My Tools -> Return -> Maintenance -> History)")
    print("ALL PHASE 4 VERIFICATION TESTS PASSED!")
