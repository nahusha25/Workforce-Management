import frappe

ROLES = [
    {"role_name": "Field Employee", "desk_access": 0},
    {"role_name": "Supervisor", "desk_access": 0},
    {"role_name": "Director", "desk_access": 0},
    {"role_name": "Administrator", "desk_access": 1},
]


def ensure_roles():
    for r in ROLES:
        if not frappe.db.exists("Role", r["role_name"]):
            doc = frappe.get_doc({
                "doctype": "Role",
                "role_name": r["role_name"],
                "desk_access": r["desk_access"],
            })
            doc.insert(ignore_permissions=True)
    frappe.db.commit()


def after_install():
    ensure_roles()


def after_migrate():
    ensure_roles()
