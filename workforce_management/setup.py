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


def ensure_desktop_icon():
    """Create or update Frappe v16 Desktop Icon for Workforce when supported."""
    if not frappe.db.exists("DocType", "Desktop Icon"):
        return

    meta = frappe.get_meta("Desktop Icon")
    if not meta.has_field("icon_type"):
        # Frappe v15 uses add_to_apps_screen in hooks.py; v16 adds icon_type/logo_url
        return

    values = {
        "label": "Workforce",
        "icon_type": "App",
        "link_type": "External",
        "link": "/workforce",
        "logo_url": "/assets/workforce_management/images/workforce-logo.svg",
        "app": "workforce_management",
        "standard": 1,
    }

    if frappe.db.exists("Desktop Icon", "Workforce"):
        doc = frappe.get_doc("Desktop Icon", "Workforce")
        for key, val in values.items():
            if meta.has_field(key):
                doc.set(key, val)
        doc.save(ignore_permissions=True)
    else:
        payload = {"doctype": "Desktop Icon", "name": "Workforce"}
        for key, val in values.items():
            if meta.has_field(key):
                payload[key] = val
        doc = frappe.get_doc(payload)
        doc.insert(ignore_permissions=True)

    frappe.db.commit()


def after_install():
    ensure_roles()
    ensure_desktop_icon()


def after_migrate():
    ensure_roles()
    ensure_desktop_icon()
