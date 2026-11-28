import csv
import io
import json
import frappe
from frappe.utils import flt, getdate, now_datetime, nowdate, time_diff_in_hours
from workforce_management.api.attendance import _get_current_employee
from workforce_management.api.master_data import _parse_payload, _require_authenticated

FINANCE_ROLES = {"Director", "Administrator", "System Manager"}


def _require_finance_access():
    _require_authenticated()
    if frappe.session.user == "Administrator":
        return
    roles = set(frappe.get_roles(frappe.session.user))
    if not (roles & FINANCE_ROLES):
        frappe.throw("Director or Administrator access required.", frappe.PermissionError)


def _compute_employee_payroll_rows(period_start, period_end, project_site=None):
    if not period_start or not period_end:
        frappe.throw("Period Start and Period End are required.")
    if str(period_start) > str(period_end):
        frappe.throw("Period Start cannot be after Period End.")

    active_employees = frappe.get_all(
        "WF Employee",
        filters={"status": "Active", "system_role": ["in", ["Field Employee", "Supervisor"]]},
        fields=["name", "employee_code", "full_name", "pay_basis", "pay_rate", "classification"],
        order_by="full_name asc",
    )

    if project_site:
        assigned_emps = set(
            frappe.get_all(
                "WF Employee Site",
                filters={"site": project_site, "parenttype": "WF Employee"},
                pluck="parent",
            )
        )
        attended_emps = set(
            frappe.get_all(
                "WF Attendance",
                filters={
                    "site": project_site,
                    "attendance_date": ["between", [period_start, period_end]],
                },
                pluck="employee",
            )
        )
        allowed_emps = assigned_emps | attended_emps
        active_employees = [e for e in active_employees if e["name"] in allowed_emps]

    rows = []
    for emp in active_employees:
        att_filters = {
            "employee": emp["name"],
            "attendance_date": ["between", [period_start, period_end]],
            "override_status": ["!=", "Rejected"],
        }
        if project_site:
            att_filters["site"] = project_site

        att_records = frappe.get_all(
            "WF Attendance",
            filters=att_filters,
            fields=["name", "attendance_date", "check_in_time", "check_out_time", "total_working_hours"],
        )

        days_worked = 0.0
        total_hours = 0.0
        overtime_hours = 0.0

        for att in att_records:
            hours = flt(att.get("total_working_hours"))
            if hours <= 0 and att.get("check_in_time") and att.get("check_out_time"):
                hours = max(0.0, flt(time_diff_in_hours(att["check_out_time"], att["check_in_time"])))
            if hours >= 4.0:
                days_worked += 1.0
            elif hours > 0:
                days_worked += 0.5

            total_hours += hours
            if hours > 8.0:
                overtime_hours += hours - 8.0

        days_worked = round(days_worked, 2)
        total_hours = round(total_hours, 2)
        overtime_hours = round(overtime_hours, 2)

        dwl_filters = {
            "employee": emp["name"],
            "work_date": ["between", [period_start, period_end]],
            "day_verified": 1,
        }
        if project_site:
            dwl_filters["site"] = project_site
        verified_days = frappe.db.count("WF Daily Work Log", filters=dwl_filters)

        # Approved & unreimbursed Local Purchase entries
        site_condition = "AND dwl.site = %(project_site)s" if project_site else ""
        lp_entries = frappe.db.sql(
            f"""
            SELECT wme.name, wme.material_name, wme.total_cost, dwl.work_date
            FROM `tabWF Work Material Entry` wme
            INNER JOIN `tabWF Daily Work Log` dwl ON dwl.name = wme.daily_work_log
            WHERE dwl.employee = %(employee)s
              AND dwl.work_date BETWEEN %(period_start)s AND %(period_end)s
              AND wme.usage_type = 'Local Purchase'
              AND wme.review_status = 'Approved'
              AND IFNULL(wme.reimbursed_payslip, '') = ''
              {site_condition}
            """,
            {
                "employee": emp["name"],
                "period_start": period_start,
                "period_end": period_end,
                "project_site": project_site,
            },
            as_dict=True,
        )

        local_purchase_reimbursement = round(sum(flt(x["total_cost"]) for x in lp_entries), 2)
        reimbursed_entry_names = [x["name"] for x in lp_entries]

        if days_worked <= 0 and total_hours <= 0 and local_purchase_reimbursement <= 0:
            continue

        pay_basis = emp.get("pay_basis") or "Daily"
        pay_rate = flt(emp.get("pay_rate"))
        base_pay = 0.0
        overtime_pay = 0.0

        if pay_basis == "Daily":
            base_pay = days_worked * pay_rate
            hourly_equiv = pay_rate / 8.0
            overtime_pay = overtime_hours * hourly_equiv * 1.0
        elif pay_basis == "Hourly":
            regular_hours = max(0.0, total_hours - overtime_hours)
            base_pay = regular_hours * pay_rate
            overtime_pay = overtime_hours * pay_rate * 1.0
        elif pay_basis == "Monthly":
            daily_equiv = pay_rate / 30.0
            base_pay = days_worked * daily_equiv
            hourly_equiv = daily_equiv / 8.0
            overtime_pay = overtime_hours * hourly_equiv * 1.0

        base_pay = round(base_pay, 2)
        overtime_pay = round(overtime_pay, 2)
        net_pay = round(base_pay + overtime_pay + local_purchase_reimbursement, 2)

        rows.append(
            {
                "employee": emp["name"],
                "employee_code": emp.get("employee_code") or emp["name"],
                "employee_name": emp.get("full_name") or emp["name"],
                "classification": emp.get("classification") or "Regular",
                "pay_basis": pay_basis,
                "pay_rate": pay_rate,
                "days_worked": days_worked,
                "verified_days": int(verified_days or 0),
                "total_hours": total_hours,
                "overtime_hours": overtime_hours,
                "base_pay": base_pay,
                "overtime_pay": overtime_pay,
                "local_purchase_reimbursement": local_purchase_reimbursement,
                "reimbursed_entries": reimbursed_entry_names,
                "bonus": 0.0,
                "deductions": 0.0,
                "net_pay": net_pay,
            }
        )

    totals = {
        "total_employees": len(rows),
        "total_base_pay": round(sum(r["base_pay"] for r in rows), 2),
        "total_overtime_pay": round(sum(r["overtime_pay"] for r in rows), 2),
        "total_reimbursements": round(sum(r["local_purchase_reimbursement"] for r in rows), 2),
        "total_deductions": 0.0,
        "net_payable": round(sum(r["net_pay"] for r in rows), 2),
    }

    return {
        "period_start": str(period_start),
        "period_end": str(period_end),
        "project_site": project_site or "",
        "employees": rows,
        "totals": totals,
    }


def _recalculate_run_totals(run_name):
    payslips = frappe.get_all(
        "WF Payslip",
        filters={"payroll_run": run_name},
        fields=["base_pay", "overtime_pay", "local_purchase_reimbursement", "bonus", "deductions", "net_pay"],
    )
    run_doc = frappe.get_doc("WF Payroll Run", run_name)
    run_doc.total_employees = len(payslips)
    run_doc.total_base_pay = round(sum(flt(p["base_pay"]) for p in payslips), 2)
    run_doc.total_overtime_pay = round(sum(flt(p["overtime_pay"]) for p in payslips), 2)
    run_doc.total_reimbursements = round(sum(flt(p["local_purchase_reimbursement"]) for p in payslips), 2)
    run_doc.total_deductions = round(sum(flt(p["deductions"]) for p in payslips), 2)
    # Net payable includes bonuses & deductions via payslip.net_pay
    run_doc.save(ignore_permissions=True)
    exact_net = round(sum(flt(p["net_pay"]) for p in payslips), 2)
    if flt(run_doc.net_payable) != exact_net:
        frappe.db.set_value("WF Payroll Run", run_name, "net_payable", exact_net, update_modified=False)
        run_doc.net_payable = exact_net
    return run_doc


@frappe.whitelist()
def preview_payroll_run(period_start, period_end, project_site=None):
    _require_finance_access()
    return _compute_employee_payroll_rows(period_start, period_end, project_site)


@frappe.whitelist()
def create_payroll_run(period_start, period_end, project_site=None, notes=""):
    _require_finance_access()
    preview = _compute_employee_payroll_rows(period_start, period_end, project_site)
    rows = preview["employees"]
    if not rows:
        frappe.throw("No payable attendance or approved local purchase reimbursements found for this period.")

    # Duplicate period overlap guard against Approved/Paid payslips
    for r in rows:
        overlap = frappe.db.sql(
            """
            SELECT name, payroll_run, period_start, period_end, status
            FROM `tabWF Payslip`
            WHERE employee = %s
              AND status IN ('Approved', 'Paid')
              AND period_start <= %s
              AND period_end >= %s
            LIMIT 1
            """,
            (r["employee"], period_end, period_start),
            as_dict=True,
        )
        if overlap:
            ov = overlap[0]
            frappe.throw(
                f"Overlapping {ov['status']} payslip ({ov['name']}) already exists for "
                f"{r['employee_name']} ({ov['period_start']} to {ov['period_end']})."
            )

    run_doc = frappe.new_doc("WF Payroll Run")
    run_doc.period_start = period_start
    run_doc.period_end = period_end
    run_doc.project_site = project_site or None
    run_doc.status = "Draft"
    run_doc.generated_by = frappe.session.user
    run_doc.notes = (notes or "").strip()
    run_doc.insert(ignore_permissions=True)

    for r in rows:
        ps = frappe.new_doc("WF Payslip")
        ps.payroll_run = run_doc.name
        ps.employee = r["employee"]
        ps.period_start = period_start
        ps.period_end = period_end
        ps.pay_basis = r["pay_basis"]
        ps.pay_rate = r["pay_rate"]
        ps.days_worked = r["days_worked"]
        ps.verified_days = r["verified_days"]
        ps.total_hours = r["total_hours"]
        ps.overtime_hours = r["overtime_hours"]
        ps.base_pay = r["base_pay"]
        ps.overtime_pay = r["overtime_pay"]
        ps.local_purchase_reimbursement = r["local_purchase_reimbursement"]
        ps.bonus = 0.0
        ps.deductions = 0.0
        ps.status = "Draft"
        ps.reimbursed_entries_json = json.dumps(r["reimbursed_entries"])
        ps.insert(ignore_permissions=True)

        for entry_name in r["reimbursed_entries"]:
            frappe.db.set_value(
                "WF Work Material Entry",
                entry_name,
                "reimbursed_payslip",
                ps.name,
                update_modified=False,
            )

    _recalculate_run_totals(run_doc.name)
    frappe.db.commit()
    return get_payroll_run_detail(run_doc.name)


@frappe.whitelist()
def get_payroll_runs():
    _require_finance_access()
    runs = frappe.get_all(
        "WF Payroll Run",
        fields=[
            "name",
            "period_start",
            "period_end",
            "project_site",
            "status",
            "total_employees",
            "total_base_pay",
            "total_overtime_pay",
            "total_reimbursements",
            "total_deductions",
            "net_payable",
            "generated_by",
            "approved_by",
            "approved_at",
            "paid_at",
            "notes",
            "creation",
        ],
        order_by="creation desc",
    )

    pending_reimbursements = flt(
        frappe.db.sql(
            """
            SELECT IFNULL(SUM(total_cost), 0)
            FROM `tabWF Work Material Entry`
            WHERE usage_type = 'Local Purchase'
              AND review_status = 'Approved'
              AND IFNULL(reimbursed_payslip, '') = ''
            """
        )[0][0]
    )

    total_net_payable = round(sum(flt(r["net_payable"]) for r in runs if r["status"] in ("Draft", "Approved")), 2)
    total_paid_out = round(sum(flt(r["net_payable"]) for r in runs if r["status"] == "Paid"), 2)

    return {
        "runs": runs,
        "summary": {
            "total_runs": len(runs),
            "total_net_payable": total_net_payable,
            "pending_reimbursements": round(pending_reimbursements, 2),
            "total_paid_out": total_paid_out,
        },
    }


@frappe.whitelist()
def get_payroll_run_detail(run_name):
    _require_finance_access()
    if not run_name or not frappe.db.exists("WF Payroll Run", run_name):
        frappe.throw(f"Payroll Run '{run_name}' not found.", frappe.DoesNotExistError)

    run_doc = frappe.get_doc("WF Payroll Run", run_name).as_dict()
    payslips = frappe.get_all(
        "WF Payslip",
        filters={"payroll_run": run_name},
        fields=[
            "name",
            "payroll_run",
            "employee",
            "employee_name",
            "period_start",
            "period_end",
            "pay_basis",
            "pay_rate",
            "days_worked",
            "verified_days",
            "total_hours",
            "overtime_hours",
            "base_pay",
            "overtime_pay",
            "local_purchase_reimbursement",
            "bonus",
            "deductions",
            "net_pay",
            "status",
            "remarks",
        ],
        order_by="employee_name asc",
    )
    return {"run": run_doc, "payslips": payslips}


@frappe.whitelist()
def update_payslip_adjustment(payslip_name, bonus=0, deductions=0, remarks=""):
    _require_finance_access()
    if not payslip_name or not frappe.db.exists("WF Payslip", payslip_name):
        frappe.throw(f"Payslip '{payslip_name}' not found.", frappe.DoesNotExistError)

    ps = frappe.get_doc("WF Payslip", payslip_name)
    run_status = frappe.db.get_value("WF Payroll Run", ps.payroll_run, "status")
    if ps.status != "Draft" or run_status != "Draft":
        frappe.throw("Adjustments are allowed only while the Payroll Run and Payslip are in Draft status.")

    ps.bonus = max(0.0, flt(bonus))
    ps.deductions = max(0.0, flt(deductions))
    ps.remarks = (remarks or "").strip()
    ps.save(ignore_permissions=True)

    _recalculate_run_totals(ps.payroll_run)
    frappe.db.commit()
    return get_payroll_run_detail(ps.payroll_run)


@frappe.whitelist()
def approve_payroll_run(run_name):
    _require_finance_access()
    if not run_name or not frappe.db.exists("WF Payroll Run", run_name):
        frappe.throw(f"Payroll Run '{run_name}' not found.", frappe.DoesNotExistError)

    run_doc = frappe.get_doc("WF Payroll Run", run_name)
    if run_doc.status != "Draft":
        frappe.throw("Only Draft payroll runs can be approved.")

    # Verify no overlapping Approved/Paid payslips appeared in the meantime
    payslips = frappe.get_all(
        "WF Payslip",
        filters={"payroll_run": run_name},
        fields=["name", "employee", "employee_name", "period_start", "period_end"],
    )
    for ps in payslips:
        overlap = frappe.db.sql(
            """
            SELECT name FROM `tabWF Payslip`
            WHERE employee = %s AND name != %s
              AND status IN ('Approved', 'Paid')
              AND period_start <= %s AND period_end >= %s
            LIMIT 1
            """,
            (ps["employee"], ps["name"], ps["period_end"], ps["period_start"]),
        )
        if overlap:
            frappe.throw(
                f"Cannot approve: {ps['employee_name']} already has an Approved/Paid payslip ({overlap[0][0]}) for an overlapping period."
            )

    run_doc.status = "Approved"
    run_doc.approved_by = frappe.session.user
    run_doc.approved_at = now_datetime()
    run_doc.save(ignore_permissions=True)

    frappe.db.sql(
        "UPDATE `tabWF Payslip` SET status = 'Approved' WHERE payroll_run = %s",
        (run_name,),
    )
    frappe.db.commit()
    return get_payroll_run_detail(run_name)


@frappe.whitelist()
def mark_payroll_run_paid(run_name):
    _require_finance_access()
    if not run_name or not frappe.db.exists("WF Payroll Run", run_name):
        frappe.throw(f"Payroll Run '{run_name}' not found.", frappe.DoesNotExistError)

    run_doc = frappe.get_doc("WF Payroll Run", run_name)
    if run_doc.status != "Approved":
        frappe.throw("Only Approved payroll runs can be marked as Paid.")

    run_doc.status = "Paid"
    run_doc.paid_at = now_datetime()
    run_doc.save(ignore_permissions=True)

    frappe.db.sql(
        "UPDATE `tabWF Payslip` SET status = 'Paid' WHERE payroll_run = %s",
        (run_name,),
    )
    frappe.db.commit()
    return get_payroll_run_detail(run_name)


@frappe.whitelist()
def export_payroll_csv(run_name):
    _require_finance_access()
    detail = get_payroll_run_detail(run_name)
    payslips = detail["payslips"]

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Payslip ID",
        "Employee",
        "Employee Name",
        "Pay Basis",
        "Pay Rate",
        "Days Worked",
        "Verified Days",
        "Total Hours",
        "Overtime Hours",
        "Base Pay",
        "Overtime Pay",
        "Local Purchase Reimbursement",
        "Bonus",
        "Deductions",
        "Net Pay",
        "Status",
        "Remarks",
    ])
    for ps in payslips:
        writer.writerow([
            ps["name"],
            ps["employee"],
            ps["employee_name"],
            ps["pay_basis"],
            ps["pay_rate"],
            ps["days_worked"],
            ps["verified_days"],
            ps["total_hours"],
            ps["overtime_hours"],
            ps["base_pay"],
            ps["overtime_pay"],
            ps["local_purchase_reimbursement"],
            ps["bonus"],
            ps["deductions"],
            ps["net_pay"],
            ps["status"],
            ps.get("remarks") or "",
        ])

    return {
        "filename": f"{run_name}_payroll.csv",
        "csv_content": output.getvalue(),
    }


@frappe.whitelist()
def get_my_payslips():
    emp = _get_current_employee(require_active=False)
    payslips = frappe.get_all(
        "WF Payslip",
        filters={"employee": emp.name, "status": ["in", ["Approved", "Paid"]]},
        fields=[
            "name",
            "payroll_run",
            "period_start",
            "period_end",
            "pay_basis",
            "pay_rate",
            "days_worked",
            "verified_days",
            "total_hours",
            "overtime_hours",
            "base_pay",
            "overtime_pay",
            "local_purchase_reimbursement",
            "bonus",
            "deductions",
            "net_pay",
            "status",
            "remarks",
            "reimbursed_entries_json",
        ],
        order_by="period_end desc, creation desc",
    )

    for ps in payslips:
        entry_names = []
        if ps.get("reimbursed_entries_json"):
            try:
                entry_names = json.loads(ps["reimbursed_entries_json"])
            except Exception:
                entry_names = []
        if entry_names:
            ps["reimbursement_items"] = frappe.get_all(
                "WF Work Material Entry",
                filters={"name": ["in", entry_names]},
                fields=["name", "material_name", "quantity", "uom", "total_cost"],
            )
        else:
            ps["reimbursement_items"] = []
        ps.pop("reimbursed_entries_json", None)

    return {"employee": {"name": emp.name, "full_name": emp.full_name}, "payslips": payslips}
