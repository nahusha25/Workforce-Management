import frappe


def execute():
    if not frappe.db.table_exists("WF Site Stock") or not frappe.db.has_column("WF Site Stock", "client"):
        return

    site_clients = {}
    for row in frappe.db.sql(
        """
        SELECT s.name AS site, p.client AS client
        FROM `tabWF Project Site` s
        INNER JOIN `tabWF Project` p ON p.name = s.project
        WHERE IFNULL(p.client, '') != ''
        """,
        as_dict=True,
    ):
        site_clients[row["site"]] = row["client"]

    for ss in frappe.get_all(
        "WF Site Stock",
        filters={"stock_ownership": "Client Supplied", "client": ["in", ["", None]]},
        fields=["name", "site"],
    ):
        c = site_clients.get(ss["site"])
        if c:
            cname = frappe.db.get_value("WF Client", c, "client_name") or c
            frappe.db.set_value(
                "WF Site Stock",
                ss["name"],
                {"client": c, "client_name": cname},
                update_modified=False,
            )

    if frappe.db.table_exists("WF Material Movement") and frappe.db.has_column("WF Material Movement", "client"):
        for mm in frappe.get_all(
            "WF Material Movement",
            filters={"stock_ownership": "Client Supplied", "client": ["in", ["", None]]},
            fields=["name", "from_site", "to_site"],
        ):
            site_id = mm.get("to_site") or mm.get("from_site")
            c = site_clients.get(site_id)
            if c:
                cname = frappe.db.get_value("WF Client", c, "client_name") or c
                frappe.db.set_value(
                    "WF Material Movement",
                    mm["name"],
                    {"client": c, "client_name": cname},
                    update_modified=False,
                )

    frappe.db.commit()
