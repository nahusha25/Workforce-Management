import frappe


def execute():
    for doctype in ("WF Site Stock", "WF Material Movement", "WF Work Material Entry"):
        if frappe.db.table_exists(doctype) and frappe.db.has_column(doctype, "stock_ownership"):
            frappe.db.sql(
                f"""
                UPDATE `tab{doctype}`
                SET stock_ownership = 'Company Owned'
                WHERE IFNULL(stock_ownership, '') = ''
                """
            )

    if frappe.db.table_exists("WF Payslip") and frappe.db.has_column("WF Payslip", "payout_recipient"):
        frappe.db.sql(
            """
            UPDATE `tabWF Payslip`
            SET payout_recipient = 'Employee'
            WHERE IFNULL(payout_recipient, '') = ''
            """
        )

    frappe.db.commit()
