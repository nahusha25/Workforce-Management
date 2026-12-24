import json
import frappe
from frappe.utils import add_days, flt, getdate, nowdate
from workforce_management.api.master_data import _parse_payload
from workforce_management.api.payroll import _require_finance_access


# A verified day keeps its approved lines billable even when another item that day was
# rejected, which marks the whole log "Rejected". Each line still needs its own approval.


def _compute_billable_items(client, project, billing_start, billing_end, project_site=None):
    if not client or not project or not billing_start or not billing_end:
        frappe.throw("Client, Project, Billing Start, and Billing End are required.")
    if str(billing_start) > str(billing_end):
        frappe.throw("Billing Start cannot be after Billing End.")

    proj_client = frappe.db.get_value("WF Project", project, "client")
    if proj_client != client:
        frappe.throw(f"Project '{project}' does not belong to Client '{client}'.")

    site_cond = "AND dwl.site = %(project_site)s" if project_site else ""
    lines = frappe.db.sql(
        f"""
        SELECT
            wal.name AS line_name,
            wal.work_order,
            wo.work_order_title,
            wal.activity,
            act.activity_name,
            COALESCE(NULLIF(wal.unit_of_measure, ''), act.uom) AS uom,
            wal.total_quantity,
            IFNULL(act.standard_rate, 0) AS unit_rate
        FROM `tabWF Work Activity Line` wal
        INNER JOIN `tabWF Daily Work Log` dwl ON dwl.name = wal.daily_work_log
        INNER JOIN `tabWF Work Order` wo ON wo.name = wal.work_order
        INNER JOIN `tabWF Activity` act ON act.name = wal.activity
        WHERE dwl.status IN ('Approved', 'Rejected')
          AND dwl.day_verified = 1
          AND dwl.work_date BETWEEN %(billing_start)s AND %(billing_end)s
          AND wal.review_status = 'Approved'
          AND IFNULL(wal.billed_invoice, '') = ''
          AND wo.project = %(project)s
          {site_cond}
        ORDER BY wal.work_order ASC, wal.activity ASC
        """,
        {
            "billing_start": billing_start,
            "billing_end": billing_end,
            "project": project,
            "project_site": project_site,
        },
        as_dict=True,
    )

    grouped = {}
    for ln in lines:
        key = (ln["work_order"], ln["activity"])
        if key not in grouped:
            grouped[key] = {
                "work_order": ln["work_order"],
                "work_order_title": ln["work_order_title"],
                "activity": ln["activity"],
                "activity_name": ln["activity_name"],
                "description": f"{ln['activity_name']} ({ln['work_order_title']})",
                "uom": ln["uom"] or "Unit",
                "verified_qty": 0.0,
                "unit_rate": flt(ln["unit_rate"]),
                "amount": 0.0,
                "source_lines": [],
            }
        grouped[key]["verified_qty"] = round(grouped[key]["verified_qty"] + flt(ln["total_quantity"]), 3)
        grouped[key]["source_lines"].append(ln["line_name"])

    items = []
    subtotal = 0.0
    for item in grouped.values():
        item["amount"] = round(item["verified_qty"] * item["unit_rate"], 2)
        subtotal += item["amount"]
        items.append(item)

    subtotal = round(subtotal, 2)
    gst_rate = 18.0
    gst_amount = round(subtotal * (gst_rate / 100.0), 2)
    grand_total = round(subtotal + gst_amount, 2)

    return {
        "client": client,
        "project": project,
        "project_site": project_site or "",
        "billing_start": str(billing_start),
        "billing_end": str(billing_end),
        "items": items,
        "subtotal": subtotal,
        "gst_rate": gst_rate,
        "gst_amount": gst_amount,
        "grand_total": grand_total,
    }


def _lock_unbilled_lines(line_names):
    """Lock the lines until this transaction ends, and stop if another request billed or changed one first."""
    # A locking read sees the latest committed rows, even if they changed after the lines were selected.
    rows = frappe.db.sql(
        """
        SELECT billed_invoice, review_status
        FROM `tabWF Work Activity Line`
        WHERE name IN %s
        ORDER BY name
        FOR UPDATE
        """,
        (tuple(line_names),),
        as_dict=True,
    )
    if len(rows) != len(line_names) or any(r.billed_invoice or r.review_status != "Approved" for r in rows):
        frappe.throw("Some of this work was just invoiced or changed by someone else. Preview the billing again.")


@frappe.whitelist()
def preview_client_billing(client, project, billing_start, billing_end, project_site=None):
    _require_finance_access()
    return _compute_billable_items(client, project, billing_start, billing_end, project_site)


@frappe.whitelist()
def create_client_invoice(payload):
    _require_finance_access()
    data = _parse_payload(payload)
    client = data.get("client")
    project = data.get("project")
    project_site = data.get("project_site") or None
    billing_start = data.get("billing_start")
    billing_end = data.get("billing_end")
    invoice_date = data.get("invoice_date") or nowdate()
    due_date = data.get("due_date") or add_days(invoice_date, 15)
    gst_rate = flt(data.get("gst_rate") if data.get("gst_rate") is not None else 18.0)
    notes = (data.get("notes") or "").strip()

    preview = _compute_billable_items(client, project, billing_start, billing_end, project_site)
    if not preview["items"]:
        frappe.throw("No unbilled verified work lines found for the selected project and date range.")

    source_line_ids = [line for item in preview["items"] for line in item["source_lines"]]
    _lock_unbilled_lines(source_line_ids)

    inv = frappe.new_doc("WF Client Invoice")
    inv.client = client
    inv.project = project
    inv.project_site = project_site
    inv.billing_start = billing_start
    inv.billing_end = billing_end
    inv.invoice_date = invoice_date
    inv.due_date = due_date
    inv.gst_rate = gst_rate
    inv.status = "Draft"
    inv.notes = notes

    for item in preview["items"]:
        inv.append(
            "items",
            {
                "work_order": item["work_order"],
                "activity": item["activity"],
                "description": item["description"],
                "uom": item["uom"],
                "verified_qty": item["verified_qty"],
                "unit_rate": item["unit_rate"],
                "source_lines_json": json.dumps(item["source_lines"]),
            },
        )

    inv.insert(ignore_permissions=True)

    frappe.db.sql(
        """
        UPDATE `tabWF Work Activity Line`
        SET billed_invoice = %s
        WHERE name IN %s
        """,
        (inv.name, tuple(source_line_ids)),
    )

    frappe.db.commit()
    return get_client_invoice_detail(inv.name)


@frappe.whitelist()
def get_client_invoices(client=None, status=None):
    _require_finance_access()
    filters = {}
    if client:
        filters["client"] = client
    if status:
        filters["status"] = status

    invoices = frappe.get_all(
        "WF Client Invoice",
        filters=filters,
        fields=[
            "name",
            "invoice_number",
            "client",
            "project",
            "project_site",
            "billing_start",
            "billing_end",
            "invoice_date",
            "due_date",
            "status",
            "subtotal",
            "gst_rate",
            "gst_amount",
            "grand_total",
            "amount_paid",
            "balance_due",
            "payment_reference",
            "paid_on",
        ],
        order_by="creation desc",
    )

    today = getdate(nowdate())
    for inv in invoices:
        inv["is_overdue"] = bool(
            inv["status"] in ("Issued", "Partially Paid") and inv["due_date"] and getdate(inv["due_date"]) < today
        )

    all_invoices = frappe.get_all(
        "WF Client Invoice",
        filters={"status": ["!=", "Cancelled"]},
        fields=["grand_total", "amount_paid", "balance_due", "status", "due_date"],
    )
    total_invoiced = round(sum(flt(i["grand_total"]) for i in all_invoices), 2)
    total_collected = round(sum(flt(i["amount_paid"]) for i in all_invoices), 2)
    outstanding_balance = round(
        sum(flt(i["balance_due"]) for i in all_invoices if i["status"] in ("Issued", "Partially Paid")), 2
    )

    overdue = [
        i
        for i in all_invoices
        if i["status"] in ("Issued", "Partially Paid") and i["due_date"] and getdate(i["due_date"]) < today
    ]

    unbilled_verified_work = flt(
        frappe.db.sql(
            """
            SELECT IFNULL(SUM(wal.total_quantity * IFNULL(act.standard_rate, 0)), 0)
            FROM `tabWF Work Activity Line` wal
            INNER JOIN `tabWF Daily Work Log` dwl ON dwl.name = wal.daily_work_log
            INNER JOIN `tabWF Activity` act ON act.name = wal.activity
            WHERE dwl.status IN ('Approved', 'Rejected')
              AND dwl.day_verified = 1
              AND wal.review_status = 'Approved'
              AND IFNULL(wal.billed_invoice, '') = ''
            """
        )[0][0]
    )

    return {
        "invoices": invoices,
        "summary": {
            "total_invoiced": total_invoiced,
            "total_collected": total_collected,
            "outstanding_balance": outstanding_balance,
            "unbilled_verified_work": round(unbilled_verified_work, 2),
            "overdue_count": len(overdue),
            "overdue_balance": round(sum(flt(i["balance_due"]) for i in overdue), 2),
        },
    }


@frappe.whitelist()
def get_client_invoice_detail(invoice_name):
    _require_finance_access()
    if not invoice_name or not frappe.db.exists("WF Client Invoice", invoice_name):
        frappe.throw(f"Invoice '{invoice_name}' not found.", frappe.DoesNotExistError)

    inv = frappe.get_doc("WF Client Invoice", invoice_name)
    client_doc = frappe.db.get_value(
        "WF Client",
        inv.client,
        ["client_name", "tax_id", "billing_address", "contact_person", "contact_email", "contact_phone"],
        as_dict=True,
    ) or {}

    return {
        "invoice": inv.as_dict(),
        "client_details": client_doc,
    }


@frappe.whitelist()
def issue_client_invoice(invoice_name):
    _require_finance_access()
    if not invoice_name or not frappe.db.exists("WF Client Invoice", invoice_name):
        frappe.throw(f"Invoice '{invoice_name}' not found.", frappe.DoesNotExistError)

    inv = frappe.get_doc("WF Client Invoice", invoice_name)
    if inv.status != "Draft":
        frappe.throw("Only Draft invoices can be issued.")

    inv.status = "Issued"
    inv.save(ignore_permissions=True)
    frappe.db.commit()
    return get_client_invoice_detail(invoice_name)


@frappe.whitelist()
def record_invoice_payment(invoice_name, amount, payment_reference="", payment_date=None):
    _require_finance_access()
    if not invoice_name or not frappe.db.exists("WF Client Invoice", invoice_name):
        frappe.throw(f"Invoice '{invoice_name}' not found.", frappe.DoesNotExistError)

    inv = frappe.get_doc("WF Client Invoice", invoice_name)
    if inv.status not in ("Issued", "Partially Paid"):
        frappe.throw("Payments can only be recorded against Issued or Partially Paid invoices.")

    pay_amt = round(flt(amount), 2)
    if pay_amt <= 0:
        frappe.throw("Payment amount must be greater than zero.")
    if pay_amt > flt(inv.balance_due) + 0.01:
        frappe.throw(f"Payment amount ({pay_amt}) exceeds balance due ({inv.balance_due}).")

    inv.amount_paid = round(flt(inv.amount_paid) + pay_amt, 2)
    inv.balance_due = max(0.0, round(flt(inv.grand_total) - inv.amount_paid, 2))
    if payment_reference:
        inv.payment_reference = payment_reference.strip()
    inv.paid_on = payment_date or nowdate()
    inv.status = "Paid" if inv.balance_due <= 0.01 else "Partially Paid"
    inv.save(ignore_permissions=True)
    frappe.db.commit()
    return get_client_invoice_detail(invoice_name)


@frappe.whitelist()
def cancel_client_invoice(invoice_name):
    _require_finance_access()
    if not invoice_name or not frappe.db.exists("WF Client Invoice", invoice_name):
        frappe.throw(f"Invoice '{invoice_name}' not found.", frappe.DoesNotExistError)

    inv = frappe.get_doc("WF Client Invoice", invoice_name)
    if inv.status not in ("Draft", "Issued"):
        frappe.throw("Only Draft or Issued invoices can be cancelled.")
    if flt(inv.amount_paid) > 0:
        frappe.throw("Cannot cancel an invoice that already has recorded payments.")

    inv.status = "Cancelled"
    inv.save(ignore_permissions=True)

    frappe.db.sql(
        "UPDATE `tabWF Work Activity Line` SET billed_invoice = NULL WHERE billed_invoice = %s",
        (invoice_name,),
    )
    frappe.db.commit()
    return get_client_invoice_detail(invoice_name)
