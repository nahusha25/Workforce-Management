import frappe
from frappe.utils import add_days, flt, fmt_money, getdate, nowdate
from workforce_management.api.master_data import _require_authenticated
from workforce_management.api.payroll import _require_finance_access


def _get_user_scope():
    """Return (is_admin_or_director, is_supervisor, emp_name, assigned_sites) for current user."""
    _require_authenticated()
    user = frappe.session.user
    roles = set(frappe.get_roles(user))
    is_admin_or_director = user == "Administrator" or bool(
        roles & {"Administrator", "System Manager", "Director"}
    )
    is_supervisor = (not is_admin_or_director) and ("Supervisor" in roles)
    emp_name = frappe.db.get_value("WF Employee", {"user": user}, "name")
    assigned_sites = []
    if emp_name:
        assigned_sites = frappe.get_all(
            "WF Employee Site", filters={"parent": emp_name}, pluck="site"
        )
    return is_admin_or_director, is_supervisor, emp_name, assigned_sites


@frappe.whitelist()
def get_sidebar_badges():
    """Return role-aware action badge counts for the sidebar navigation."""
    is_admin_or_director, is_supervisor, _emp_name, assigned_sites = _get_user_scope()

    if not is_admin_or_director and not is_supervisor:
        return {
            "pending_verifications": 0,
            "low_stock_items": 0,
            "unpaid_invoices": 0,
        }

    if is_supervisor and not assigned_sites:
        return {
            "pending_verifications": 0,
            "low_stock_items": 0,
            "unpaid_invoices": 0,
        }

    verif_filters = {
        "day_verified": 0,
        "status": ["in", ["Submitted", "Correction Required"]],
    }
    stock_filters = {"is_low_stock": 1}

    if is_supervisor:
        verif_filters["site"] = ["in", assigned_sites]
        stock_filters["site"] = ["in", assigned_sites]

    pending_verifications = frappe.db.count("WF Daily Work Log", filters=verif_filters)
    low_stock_items = frappe.db.count("WF Site Stock", filters=stock_filters)

    unpaid_invoices = 0
    if is_admin_or_director:
        unpaid_invoices = frappe.db.count(
            "WF Client Invoice",
            filters={"status": ["in", ["Issued", "Partially Paid"]], "balance_due": [">", 0]},
        )

    return {
        "pending_verifications": int(pending_verifications or 0),
        "low_stock_items": int(low_stock_items or 0),
        "unpaid_invoices": int(unpaid_invoices or 0),
    }


@frappe.whitelist()
def global_search(query=""):
    """Role-aware global search across permitted Employees, Sites, Work Orders, Assets & Invoices."""
    is_admin_or_director, is_supervisor, emp_name, assigned_sites = _get_user_scope()
    q = (query or "").strip()
    if len(q) < 2:
        return {"results": []}

    like_q = f"%{q}%"
    results = []

    if is_admin_or_director:
        employees = frappe.get_all(
            "WF Employee",
            or_filters=[
                ["full_name", "like", like_q],
                ["employee_code", "like", like_q],
                ["mobile_number", "like", like_q],
            ],
            fields=["name", "full_name", "employee_code", "system_role", "status"],
            limit=5,
        )
        for e in employees:
            results.append(
                {
                    "type": "employee",
                    "id": e["name"],
                    "title": e["full_name"],
                    "subtitle": f"{e['employee_code']} · {e['system_role']} ({e['status']})",
                    "route": "/admin/employees",
                }
            )

        sites = frappe.get_all(
            "WF Project Site",
            or_filters=[
                ["site_name", "like", like_q],
                ["name", "like", like_q],
                ["project", "like", like_q],
            ],
            fields=["name", "site_name", "project", "status"],
            limit=4,
        )
        for s in sites:
            results.append(
                {
                    "type": "site",
                    "id": s["name"],
                    "title": s["site_name"] or s["name"],
                    "subtitle": f"{s['project'] or 'Site'} · {s['status']}",
                    "route": "/admin/sites",
                }
            )

        work_orders = frappe.get_all(
            "WF Work Order",
            or_filters=[
                ["work_order_title", "like", like_q],
                ["name", "like", like_q],
                ["site", "like", like_q],
            ],
            fields=["name", "work_order_title", "site", "status"],
            limit=4,
        )
        for wo in work_orders:
            results.append(
                {
                    "type": "work_order",
                    "id": wo["name"],
                    "title": wo["work_order_title"] or wo["name"],
                    "subtitle": f"{wo['name']} · {wo['site']} ({wo['status']})",
                    "route": "/admin/work-orders",
                }
            )

        assets = frappe.get_all(
            "WF Asset",
            or_filters=[
                ["asset_name", "like", like_q],
                ["asset_code", "like", like_q],
                ["serial_number", "like", like_q],
            ],
            fields=["name", "asset_code", "asset_name", "current_status"],
            limit=4,
        )
        for a in assets:
            results.append(
                {
                    "type": "asset",
                    "id": a["name"],
                    "title": a["asset_name"],
                    "subtitle": f"{a['asset_code']} · {a['current_status']}",
                    "route": "/tools",
                }
            )

        invoices = frappe.get_all(
            "WF Client Invoice",
            or_filters=[
                ["invoice_number", "like", like_q],
                ["client", "like", like_q],
                ["project", "like", like_q],
            ],
            fields=["name", "invoice_number", "client", "status", "grand_total"],
            limit=4,
        )
        for inv in invoices:
            results.append(
                {
                    "type": "invoice",
                    "id": inv["name"],
                    "title": inv["invoice_number"] or inv["name"],
                    "subtitle": f"{inv['client']} · {inv['status']}",
                    "route": "/billing",
                }
            )

    elif is_supervisor:
        if assigned_sites:
            sites = frappe.get_all(
                "WF Project Site",
                filters={"name": ["in", assigned_sites]},
                or_filters=[
                    ["site_name", "like", like_q],
                    ["name", "like", like_q],
                ],
                fields=["name", "site_name", "status"],
                limit=4,
            )
            for s in sites:
                results.append(
                    {
                        "type": "site",
                        "id": s["name"],
                        "title": s["site_name"] or s["name"],
                        "subtitle": f"Assigned Site · {s['status']}",
                        "route": "/inventory",
                    }
                )

            site_emp_names = frappe.get_all(
                "WF Employee Site",
                filters={"site": ["in", assigned_sites]},
                pluck="parent",
            )
            if site_emp_names:
                employees = frappe.get_all(
                    "WF Employee",
                    filters={"name": ["in", list(set(site_emp_names))], "status": "Active"},
                    or_filters=[
                        ["full_name", "like", like_q],
                        ["employee_code", "like", like_q],
                    ],
                    fields=["name", "full_name", "employee_code", "system_role"],
                    limit=4,
                )
                for e in employees:
                    results.append(
                        {
                            "type": "employee",
                            "id": e["name"],
                            "title": e["full_name"],
                            "subtitle": f"{e['employee_code']} · {e['system_role']}",
                            "route": "/supervisor/attendance",
                        }
                    )

            assets = frappe.get_all(
                "WF Asset",
                filters={"current_site": ["in", assigned_sites]},
                or_filters=[
                    ["asset_name", "like", like_q],
                    ["asset_code", "like", like_q],
                ],
                fields=["name", "asset_code", "asset_name", "current_status"],
                limit=4,
            )
            for a in assets:
                results.append(
                    {
                        "type": "asset",
                        "id": a["name"],
                        "title": a["asset_name"],
                        "subtitle": f"{a['asset_code']} · {a['current_status']}",
                        "route": "/tools",
                    }
                )

    else:
        # Field Employee: only their own assigned assets
        if emp_name:
            assets = frappe.get_all(
                "WF Asset",
                filters={"assigned_employee": emp_name},
                or_filters=[
                    ["asset_name", "like", like_q],
                    ["asset_code", "like", like_q],
                ],
                fields=["name", "asset_code", "asset_name", "current_status"],
                limit=5,
            )
            for a in assets:
                results.append(
                    {
                        "type": "asset",
                        "id": a["name"],
                        "title": a["asset_name"],
                        "subtitle": f"{a['asset_code']} · {a['current_status']}",
                        "route": "/field/assets",
                    }
                )

    return {"results": results[:15]}


@frappe.whitelist()
def get_executive_dashboard(start_date=None, end_date=None, project=None, project_site=None):
    _require_finance_access()

    today = nowdate()
    end_date = end_date or today
    start_date = start_date or add_days(end_date, -29)
    if getdate(start_date) > getdate(end_date):
        frappe.throw("Start date cannot be after end date.")

    site_filter_list = None
    if project_site:
        site_filter_list = [project_site]
    elif project:
        site_filter_list = frappe.get_all(
            "WF Project Site", filters={"project": project}, pluck="name"
        ) or ["__NONE__"]

    # 1. Active Employees & Today's Attendance (Field Employees & Supervisors only)
    field_workers = set(
        frappe.get_all(
            "WF Employee",
            filters={"status": "Active", "system_role": ["in", ["Field Employee", "Supervisor"]]},
            pluck="name",
        )
    )
    active_employees = len(field_workers)
    att_today_filters = {"attendance_date": today, "override_status": ["!=", "Rejected"]}
    if site_filter_list:
        att_today_filters["site"] = ["in", site_filter_list]
    today_att_emps = frappe.get_all(
        "WF Attendance", filters=att_today_filters, pluck="employee"
    )
    today_attendance_count = len(set(today_att_emps) & field_workers)
    today_attendance_rate = (
        round((today_attendance_count / active_employees) * 100.0, 1)
        if active_employees > 0
        else 0.0
    )

    # 2. Pending Day Verifications
    pending_filters = {"day_verified": 0, "status": ["in", ["Submitted", "Correction Required"]]}
    if site_filter_list:
        pending_filters["site"] = ["in", site_filter_list]
    pending_verifications = frappe.db.count("WF Daily Work Log", filters=pending_filters)

    # 3. Verified Billable Work Value
    site_cond_dwl = "AND dwl.site IN %(sites)s" if site_filter_list else ""
    params = {
        "start_date": start_date,
        "end_date": end_date,
        "sites": tuple(site_filter_list) if site_filter_list else ("",),
    }

    verified_billable_value = flt(
        frappe.db.sql(
            f"""
            SELECT IFNULL(SUM(wal.total_quantity * IFNULL(act.standard_rate, 0)), 0)
            FROM `tabWF Work Activity Line` wal
            INNER JOIN `tabWF Daily Work Log` dwl ON dwl.name = wal.daily_work_log
            INNER JOIN `tabWF Activity` act ON act.name = wal.activity
            WHERE dwl.status IN ('Approved', 'Rejected')
              AND dwl.day_verified = 1
              AND wal.review_status = 'Approved'
              AND dwl.work_date BETWEEN %(start_date)s AND %(end_date)s
              {site_cond_dwl}
            """,
            params,
        )[0][0]
    )

    # 4. Material + Local Purchase Spend
    mat_row = frappe.db.sql(
        f"""
        SELECT
            IFNULL(SUM(wme.total_cost), 0) AS total_spend,
            IFNULL(SUM(CASE WHEN wme.usage_type = 'Local Purchase' THEN wme.total_cost ELSE 0 END), 0) AS lp_spend
        FROM `tabWF Work Material Entry` wme
        INNER JOIN `tabWF Daily Work Log` dwl ON dwl.name = wme.daily_work_log
        WHERE wme.review_status = 'Approved'
          AND dwl.work_date BETWEEN %(start_date)s AND %(end_date)s
          {site_cond_dwl}
        """,
        params,
        as_dict=True,
    )[0]
    material_spend = round(flt(mat_row["total_spend"]), 2)
    local_purchase_spend = round(flt(mat_row["lp_spend"]), 2)

    # 5. Payroll Cost (from Approved/Paid or non-empty Payroll Runs overlapping range)
    pr_site_cond = "AND pr.project_site IN %(sites)s" if site_filter_list else ""
    payroll_cost = round(
        flt(
            frappe.db.sql(
                f"""
                SELECT IFNULL(SUM(ps.base_pay + ps.overtime_pay + ps.bonus - ps.deductions), 0)
                FROM `tabWF Payslip` ps
                INNER JOIN `tabWF Payroll Run` pr ON pr.name = ps.payroll_run
                WHERE ps.period_start <= %(end_date)s
                  AND ps.period_end >= %(start_date)s
                  {pr_site_cond}
                """,
                params,
            )[0][0]
        ),
        2,
    )

    estimated_gross_margin = round(verified_billable_value - material_spend - payroll_cost, 2)
    estimated_margin_pct = (
        round((estimated_gross_margin / verified_billable_value) * 100.0, 1)
        if verified_billable_value > 0
        else 0.0
    )

    # 6. Unbilled Verified Work
    unbilled_verified_work = round(
        flt(
            frappe.db.sql(
                f"""
                SELECT IFNULL(SUM(wal.total_quantity * IFNULL(act.standard_rate, 0)), 0)
                FROM `tabWF Work Activity Line` wal
                INNER JOIN `tabWF Daily Work Log` dwl ON dwl.name = wal.daily_work_log
                INNER JOIN `tabWF Activity` act ON act.name = wal.activity
                WHERE dwl.status IN ('Approved', 'Rejected')
                  AND dwl.day_verified = 1
                  AND wal.review_status = 'Approved'
                  AND IFNULL(wal.billed_invoice, '') = ''
                  {site_cond_dwl}
                """,
                params,
            )[0][0]
        ),
        2,
    )

    # 7. Outstanding Receivables
    inv_filters = {"status": ["in", ["Issued", "Partially Paid"]]}
    if project:
        inv_filters["project"] = project
    if project_site:
        inv_filters["project_site"] = project_site
    outstanding_receivables = round(
        sum(flt(x) for x in frappe.get_all("WF Client Invoice", filters=inv_filters, pluck="balance_due")),
        2,
    )

    # 8. Low Stock Alerts & Asset Counts
    stock_filters = {"is_low_stock": 1}
    if site_filter_list:
        stock_filters["site"] = ["in", site_filter_list]
    low_stock_alerts = frappe.db.count("WF Site Stock", filters=stock_filters)

    asset_filters = {}
    if site_filter_list:
        asset_filters["current_site"] = ["in", site_filter_list]
    all_assets = frappe.get_all("WF Asset", filters=asset_filters, pluck="current_status")
    asset_counts = {
        "total": len(all_assets),
        "available": sum(1 for s in all_assets if s == "Available"),
        "assigned": sum(1 for s in all_assets if s == "Assigned"),
        "maintenance_or_damaged": sum(1 for s in all_assets if s in ("Under Maintenance", "Damaged", "Lost")),
    }

    # 9. Last 14 Days Trend
    trend_start = add_days(end_date, -13)
    trend_params = {
        "trend_start": trend_start,
        "end_date": end_date,
        "sites": params["sites"],
    }
    att_by_day = {
        str(r["d"]): int(r["cnt"])
        for r in frappe.db.sql(
            f"""
            SELECT attendance_date AS d, COUNT(DISTINCT employee) AS cnt
            FROM `tabWF Attendance`
            WHERE attendance_date BETWEEN %(trend_start)s AND %(end_date)s
              AND override_status != 'Rejected'
              {"AND site IN %(sites)s" if site_filter_list else ""}
            GROUP BY attendance_date
            """,
            trend_params,
            as_dict=True,
        )
    }
    work_by_day = {
        str(r["d"]): round(flt(r["val"]), 2)
        for r in frappe.db.sql(
            f"""
            SELECT dwl.work_date AS d, IFNULL(SUM(wal.total_quantity * IFNULL(act.standard_rate, 0)), 0) AS val
            FROM `tabWF Work Activity Line` wal
            INNER JOIN `tabWF Daily Work Log` dwl ON dwl.name = wal.daily_work_log
            INNER JOIN `tabWF Activity` act ON act.name = wal.activity
            WHERE dwl.status IN ('Approved', 'Rejected') AND dwl.day_verified = 1 AND wal.review_status = 'Approved'
              AND dwl.work_date BETWEEN %(trend_start)s AND %(end_date)s
              {site_cond_dwl}
            GROUP BY dwl.work_date
            """,
            trend_params,
            as_dict=True,
        )
    }
    mat_by_day = {
        str(r["d"]): round(flt(r["val"]), 2)
        for r in frappe.db.sql(
            f"""
            SELECT dwl.work_date AS d, IFNULL(SUM(wme.total_cost), 0) AS val
            FROM `tabWF Work Material Entry` wme
            INNER JOIN `tabWF Daily Work Log` dwl ON dwl.name = wme.daily_work_log
            WHERE wme.review_status = 'Approved'
              AND dwl.work_date BETWEEN %(trend_start)s AND %(end_date)s
              {site_cond_dwl}
            GROUP BY dwl.work_date
            """,
            trend_params,
            as_dict=True,
        )
    }

    daily_trend = []
    for offset in range(14):
        d = str(add_days(trend_start, offset))
        dt = getdate(d)
        daily_trend.append(
            {
                "date": d,
                "label": dt.strftime("%d %b"),
                "attendance_count": att_by_day.get(d, 0),
                "verified_work_value": work_by_day.get(d, 0.0),
                "material_spend": mat_by_day.get(d, 0.0),
            }
        )

    # 10. Work Order Progress
    wo_filters = {"status": ["in", ["Open", "In Progress"]]}
    if project:
        wo_filters["project"] = project
    if site_filter_list:
        wo_filters["site"] = ["in", site_filter_list]

    work_orders = frappe.get_all(
        "WF Work Order",
        filters=wo_filters,
        fields=["name", "work_order_title", "site", "target_quantity", "uom", "status"],
        order_by="modified desc",
        limit=12,
    )
    wo_completed_map = {}
    if work_orders:
        wo_names = tuple(w["name"] for w in work_orders)
        for r in frappe.db.sql(
            """
            SELECT wal.work_order, IFNULL(SUM(wal.total_quantity), 0) AS completed_qty
            FROM `tabWF Work Activity Line` wal
            INNER JOIN `tabWF Daily Work Log` dwl ON dwl.name = wal.daily_work_log
            WHERE dwl.status IN ('Approved', 'Rejected') AND wal.review_status = 'Approved'
              AND wal.work_order IN %s
            GROUP BY wal.work_order
            """,
            (wo_names,),
            as_dict=True,
        ):
            wo_completed_map[r["work_order"]] = round(flt(r["completed_qty"]), 2)

    work_order_progress = []
    for wo in work_orders:
        target = flt(wo["target_quantity"])
        completed = wo_completed_map.get(wo["name"], 0.0)
        pct = min(100.0, round((completed / target) * 100.0, 1)) if target > 0 else 0.0
        work_order_progress.append(
            {
                "work_order": wo["name"],
                "title": wo["work_order_title"],
                "site": wo["site"],
                "target_quantity": target,
                "completed_quantity": completed,
                "uom": wo["uom"] or "Unit",
                "completion_pct": pct,
            }
        )

    # 11. Site Financials
    site_list_filters = {"status": "Active"}
    if project:
        site_list_filters["project"] = project
    if project_site:
        site_list_filters["name"] = project_site
    sites = frappe.get_all("WF Project Site", filters=site_list_filters, fields=["name", "site_name"])

    site_billable = {
        r["site"]: round(flt(r["val"]), 2)
        for r in frappe.db.sql(
            """
            SELECT dwl.site, IFNULL(SUM(wal.total_quantity * IFNULL(act.standard_rate, 0)), 0) AS val
            FROM `tabWF Work Activity Line` wal
            INNER JOIN `tabWF Daily Work Log` dwl ON dwl.name = wal.daily_work_log
            INNER JOIN `tabWF Activity` act ON act.name = wal.activity
            WHERE dwl.status IN ('Approved', 'Rejected') AND dwl.day_verified = 1 AND wal.review_status = 'Approved'
              AND dwl.work_date BETWEEN %(start_date)s AND %(end_date)s
            GROUP BY dwl.site
            """,
            {"start_date": start_date, "end_date": end_date},
            as_dict=True,
        )
    }
    site_mat = {
        r["site"]: round(flt(r["val"]), 2)
        for r in frappe.db.sql(
            """
            SELECT dwl.site, IFNULL(SUM(wme.total_cost), 0) AS val
            FROM `tabWF Work Material Entry` wme
            INNER JOIN `tabWF Daily Work Log` dwl ON dwl.name = wme.daily_work_log
            WHERE wme.review_status = 'Approved'
              AND dwl.work_date BETWEEN %(start_date)s AND %(end_date)s
            GROUP BY dwl.site
            """,
            {"start_date": start_date, "end_date": end_date},
            as_dict=True,
        )
    }
    site_payroll = {
        r["site"]: round(flt(r["val"]), 2)
        for r in frappe.db.sql(
            """
            SELECT pr.project_site AS site, IFNULL(SUM(ps.base_pay + ps.overtime_pay + ps.bonus - ps.deductions), 0) AS val
            FROM `tabWF Payslip` ps
            INNER JOIN `tabWF Payroll Run` pr ON pr.name = ps.payroll_run
            WHERE ps.period_start <= %(end_date)s AND ps.period_end >= %(start_date)s
              AND IFNULL(pr.project_site, '') != ''
            GROUP BY pr.project_site
            """,
            {"start_date": start_date, "end_date": end_date},
            as_dict=True,
        )
    }

    site_financials = []
    for s in sites:
        sname = s["name"]
        b_val = site_billable.get(sname, 0.0)
        m_val = site_mat.get(sname, 0.0)
        p_val = site_payroll.get(sname, 0.0)
        site_financials.append(
            {
                "site": sname,
                "site_name": s["site_name"],
                "billable_value": b_val,
                "material_spend": m_val,
                "payroll_cost": p_val,
                "margin": round(b_val - m_val - p_val, 2),
            }
        )

    # 12. Consolidated Actionable Alerts
    alert_items = []
    if pending_verifications > 0:
        alert_items.append(
            {
                "type": "verification",
                "severity": "amber",
                "title": f"{pending_verifications} work {'log' if pending_verifications == 1 else 'logs'} to verify",
                "description": "Waiting for a supervisor to review",
                "route": "/supervisor/verification",
            }
        )
    if low_stock_alerts > 0:
        alert_items.append(
            {
                "type": "low_stock",
                "severity": "rose",
                "title": f"{low_stock_alerts} {'material' if low_stock_alerts == 1 else 'materials'} low on stock",
                "description": "Below the reorder level at a site",
                "route": "/inventory",
            }
        )
    if asset_counts["maintenance_or_damaged"] > 0:
        alert_items.append(
            {
                "type": "assets",
                "severity": "rose",
                "title": f"{asset_counts['maintenance_or_damaged']} {'tool' if asset_counts['maintenance_or_damaged'] == 1 else 'tools'} out of service",
                "description": "Damaged, lost or in maintenance",
                "route": "/tools",
            }
        )
    if unbilled_verified_work > 0:
        alert_items.append(
            {
                "type": "billing",
                "severity": "indigo",
                "title": f"{fmt_money(unbilled_verified_work, precision=0, currency='INR')} ready to invoice",
                "description": "Verified work not billed yet",
                "route": "/billing",
            }
        )

    return {
        "filters": {
            "start_date": str(start_date),
            "end_date": str(end_date),
            "project": project or "",
            "project_site": project_site or "",
        },
        "kpis": {
            "active_employees": active_employees,
            "today_attendance_count": today_attendance_count,
            "today_attendance_rate": today_attendance_rate,
            "pending_verifications": pending_verifications,
            "verified_billable_value": round(verified_billable_value, 2),
            "material_spend": material_spend,
            "local_purchase_spend": local_purchase_spend,
            "payroll_cost": payroll_cost,
            "estimated_gross_margin": estimated_gross_margin,
            "estimated_margin_pct": estimated_margin_pct,
            "unbilled_verified_work": unbilled_verified_work,
            "outstanding_receivables": outstanding_receivables,
            "low_stock_alerts": low_stock_alerts,
            "asset_counts": asset_counts,
        },
        "daily_trend": daily_trend,
        "work_order_progress": work_order_progress,
        "site_financials": site_financials,
        "alerts": {
            "low_stock_count": low_stock_alerts,
            "pending_verifications_count": pending_verifications,
            "maintenance_assets_count": asset_counts["maintenance_or_damaged"],
            "unbilled_work_value": unbilled_verified_work,
            "items": alert_items,
        },
    }
