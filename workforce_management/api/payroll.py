import csv
import io
import json
import frappe
from frappe.utils import flt, now_datetime, time_diff_in_hours
from workforce_management.api.attendance import _get_current_employee
from workforce_management.api.master_data import _require_authenticated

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
        fields=["name", "employee_code", "full_name", "pay_basis", "pay_rate", "classification", "subcontractor"],
        order_by="full_name asc",
    )
    subcontractor_names = {
        s["name"]: s["company_name"]
        for s in frappe.get_all("WF Subcontractor", fields=["name", "company_name"])
    }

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

        # Add up check-ins per day first: two half-day punches are one working day.
        hours_by_day = {}
        for att in att_records:
            hours = flt(att.get("total_working_hours"))
            if hours <= 0 and att.get("check_in_time") and att.get("check_out_time"):
                hours = max(0.0, flt(time_diff_in_hours(att["check_out_time"], att["check_in_time"])))
            day = str(att["attendance_date"])
            hours_by_day[day] = hours_by_day.get(day, 0.0) + hours

        for hours in hours_by_day.values():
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
            overtime_pay = overtime_hours * hourly_equiv
        elif pay_basis == "Hourly":
            regular_hours = max(0.0, total_hours - overtime_hours)
            base_pay = regular_hours * pay_rate
            overtime_pay = overtime_hours * pay_rate
        elif pay_basis == "Monthly":
            daily_equiv = pay_rate / 30.0
            base_pay = days_worked * daily_equiv
            hourly_equiv = daily_equiv / 8.0
            overtime_pay = overtime_hours * hourly_equiv

        base_pay = round(base_pay, 2)
        overtime_pay = round(overtime_pay, 2)
        net_pay = round(base_pay + overtime_pay + local_purchase_reimbursement, 2)

        sc = emp.get("subcontractor") if (emp.get("classification") == "Contract" and emp.get("subcontractor")) else None
        payout_recipient = "Subcontractor" if sc else "Employee"

        rows.append(
            {
                "employee": emp["name"],
                "employee_code": emp.get("employee_code") or emp["name"],
                "employee_name": emp.get("full_name") or emp["name"],
                "classification": emp.get("classification") or "Regular",
                "subcontractor": sc or "",
                "subcontractor_name": subcontractor_names.get(sc, sc) if sc else "",
                "payout_recipient": payout_recipient,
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
        ps.subcontractor = r.get("subcontractor") or None
        ps.payout_recipient = r.get("payout_recipient") or "Employee"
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
            "subcontractor",
            "payout_recipient",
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
    sc_names = {
        s["name"]: s["company_name"]
        for s in frappe.get_all("WF Subcontractor", fields=["name", "company_name"])
    }
    for ps in payslips:
        sc = ps.get("subcontractor") or ""
        ps["subcontractor_name"] = sc_names.get(sc, sc) if sc else ""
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
    gross = flt(ps.base_pay) + flt(ps.overtime_pay) + flt(ps.local_purchase_reimbursement) + ps.bonus
    if ps.deductions > gross:
        frappe.throw(f"Deductions ({ps.deductions}) cannot be more than gross pay ({round(gross, 2)}).")
    ps.save(ignore_permissions=True)

    _recalculate_run_totals(ps.payroll_run)
    frappe.db.commit()
    return get_payroll_run_detail(ps.payroll_run)


@frappe.whitelist()
def discard_payroll_run(run_name):
    """Delete a Draft run and free its local-purchase entries for the next run."""
    _require_finance_access()
    if not run_name or not frappe.db.exists("WF Payroll Run", run_name):
        frappe.throw(f"Payroll Run '{run_name}' not found.", frappe.DoesNotExistError)
    if frappe.db.get_value("WF Payroll Run", run_name, "status") != "Draft":
        frappe.throw("Only Draft payroll runs can be discarded.")

    payslips = frappe.get_all("WF Payslip", filters={"payroll_run": run_name}, pluck="name")
    if payslips:
        frappe.db.sql(
            "UPDATE `tabWF Work Material Entry` SET reimbursed_payslip = NULL WHERE reimbursed_payslip IN %s",
            (tuple(payslips),),
        )
    for payslip in payslips:
        frappe.delete_doc("WF Payslip", payslip, ignore_permissions=True)
    frappe.delete_doc("WF Payroll Run", run_name, ignore_permissions=True)
    frappe.db.commit()
    return {"discarded": True, "name": run_name}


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


def _csv_text(value):
    """Stop spreadsheets from running user-entered text as a formula."""
    text = str(value or "")
    return f"'{text}" if text[:1] in ("=", "+", "-", "@") else text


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
        "Paid To",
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
            _csv_text(ps["employee_name"]),
            _csv_text(ps["subcontractor_name"] or "Employee"),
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
            _csv_text(ps.get("remarks")),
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
            "subcontractor",
            "payout_recipient",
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

    sc_name = ""
    if getattr(emp, "subcontractor", None):
        sc_name = frappe.db.get_value("WF Subcontractor", emp.subcontractor, "company_name") or emp.subcontractor

    return {
        "employee": {
            "name": emp.name,
            "full_name": emp.full_name,
            "classification": emp.classification,
            "subcontractor": getattr(emp, "subcontractor", None) or "",
            "subcontractor_name": sc_name,
        },
        "payslips": payslips,
    }


@frappe.whitelist()
def get_subcontractor_payouts(payroll_run=None, month=None, subcontractor=None):
    _require_finance_access()
    filters = {"payout_recipient": "Subcontractor"}
    if payroll_run:
        filters["payroll_run"] = payroll_run
    if subcontractor:
        filters["subcontractor"] = subcontractor

    payslips = frappe.get_all(
        "WF Payslip",
        filters=filters,
        fields=[
            "name",
            "payroll_run",
            "employee",
            "employee_name",
            "subcontractor",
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
        order_by="period_end desc, employee_name asc",
    )

    if month:
        payslips = [
            p for p in payslips
            if str(p.get("period_end") or "").startswith(month) or str(p.get("period_start") or "").startswith(month)
        ]

    sc_ids = sorted({p["subcontractor"] for p in payslips if p.get("subcontractor")})
    sc_map = {}
    if sc_ids:
        for sc in frappe.get_all(
            "WF Subcontractor",
            filters={"name": ["in", sc_ids]},
            fields=[
                "name",
                "company_name",
                "contact_person",
                "mobile",
                "email",
                "gstin",
                "bank_details",
                "default_billing_basis",
                "status",
            ],
        ):
            sc_map[sc["name"]] = sc

    grouped = {}
    for p in payslips:
        sc_id = p.get("subcontractor")
        if not sc_id:
            continue
        key = (p["payroll_run"], sc_id)
        if key not in grouped:
            comp = sc_map.get(sc_id, {"name": sc_id, "company_name": sc_id})
            grouped[key] = {
                "payroll_run": p["payroll_run"],
                "period_start": str(p["period_start"]),
                "period_end": str(p["period_end"]),
                "subcontractor": sc_id,
                "company_details": comp,
                "worker_count": 0,
                "total_days": 0.0,
                "total_hours": 0.0,
                "total_overtime_hours": 0.0,
                "total_base_pay": 0.0,
                "total_overtime_pay": 0.0,
                "total_reimbursements": 0.0,
                "total_bonus": 0.0,
                "total_deductions": 0.0,
                "total_payable": 0.0,
                "statuses": set(),
                "workers": [],
            }
        g = grouped[key]
        g["worker_count"] += 1
        g["total_days"] = round(g["total_days"] + flt(p["days_worked"]), 2)
        g["total_hours"] = round(g["total_hours"] + flt(p["total_hours"]), 2)
        g["total_overtime_hours"] = round(g["total_overtime_hours"] + flt(p["overtime_hours"]), 2)
        g["total_base_pay"] = round(g["total_base_pay"] + flt(p["base_pay"]), 2)
        g["total_overtime_pay"] = round(g["total_overtime_pay"] + flt(p["overtime_pay"]), 2)
        g["total_reimbursements"] = round(g["total_reimbursements"] + flt(p["local_purchase_reimbursement"]), 2)
        g["total_bonus"] = round(g["total_bonus"] + flt(p["bonus"]), 2)
        g["total_deductions"] = round(g["total_deductions"] + flt(p["deductions"]), 2)
        g["total_payable"] = round(g["total_payable"] + flt(p["net_pay"]), 2)
        g["statuses"].add(p["status"])
        g["workers"].append(p)

    payouts = []
    for g in grouped.values():
        statuses = g.pop("statuses")
        if statuses == {"Paid"}:
            g["status"] = "Paid"
        elif "Draft" in statuses:
            g["status"] = "Draft"
        else:
            g["status"] = "Approved"
        payouts.append(g)

    payouts.sort(key=lambda x: (x["period_end"], x["payroll_run"], x["subcontractor"]), reverse=True)
    return payouts


@frappe.whitelist()
def mark_subcontractor_payout_paid(payroll_run, subcontractor, payment_reference=None):
    _require_finance_access()
    if not payroll_run or not frappe.db.exists("WF Payroll Run", payroll_run):
        frappe.throw(f"Payroll Run '{payroll_run}' not found.", frappe.DoesNotExistError)
    if not subcontractor or not frappe.db.exists("WF Subcontractor", subcontractor):
        frappe.throw(f"Subcontractor '{subcontractor}' not found.", frappe.DoesNotExistError)

    payslips = frappe.get_all(
        "WF Payslip",
        filters={
            "payroll_run": payroll_run,
            "subcontractor": subcontractor,
            "payout_recipient": "Subcontractor",
        },
        fields=["name", "status", "remarks"],
    )
    if not payslips:
        frappe.throw("No subcontractor payslips found for this payroll run and company.")

    if any(p["status"] == "Draft" for p in payslips):
        frappe.throw("Approve the payroll run before marking subcontractor payouts as Paid.")

    ref = (payment_reference or "").strip()
    for p in payslips:
        if p["status"] == "Paid":
            continue
        new_remarks = p.get("remarks") or ""
        if ref:
            note = f"Subcontractor Payment Ref: {ref}"
            new_remarks = f"{new_remarks} | {note}".strip(" |") if new_remarks else note
        frappe.db.set_value(
            "WF Payslip",
            p["name"],
            {"status": "Paid", "remarks": new_remarks},
            update_modified=True,
        )

    unpaid_count = frappe.db.count(
        "WF Payslip",
        filters={"payroll_run": payroll_run, "status": ["!=", "Paid"]},
    )
    if unpaid_count == 0:
        frappe.db.set_value(
            "WF Payroll Run",
            payroll_run,
            {"status": "Paid", "paid_at": now_datetime()},
            update_modified=True,
        )

    frappe.db.commit()
    return {
        "payroll_run": payroll_run,
        "subcontractor": subcontractor,
        "marked_paid": len(payslips),
        "payment_reference": ref,
    }
