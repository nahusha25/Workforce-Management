import re
import frappe
from frappe.model.document import Document

WF_ROLES = {"Field Employee", "Supervisor", "Director", "Administrator", "System Manager"}


def _target_frappe_role(system_role):
    if system_role == "Administrator":
        return "System Manager"
    return system_role


class WFEmployee(Document):
    def validate(self):
        self._validate_unique_mobile()

    def _validate_unique_mobile(self):
        """OTP login finds employees by the last 10 digits, so two people can't share them."""
        previous = self.get_doc_before_save()
        if previous and previous.mobile_number == self.mobile_number:
            return
        digits = re.sub(r"\D", "", self.mobile_number or "")[-10:]
        if not digits:
            return
        for other in frappe.get_all(
            "WF Employee",
            filters={"name": ["!=", self.name or ""]},
            fields=["full_name", "employee_code", "mobile_number"],
        ):
            if re.sub(r"\D", "", other.mobile_number or "")[-10:] == digits:
                frappe.throw(
                    f"Mobile number {self.mobile_number} already belongs to "
                    f"{other.full_name} ({other.employee_code})."
                )

    def before_save(self):
        if self.classification != "Contract":
            self.subcontractor = None
        self._ensure_user()

    def on_update(self):
        self._sync_user()

    def on_trash(self):
        if self.user in ("Administrator", "Guest", frappe.session.user):
            frappe.throw("Cannot delete your own employee account or core system accounts.")
        frappe.db.sql("UPDATE `tabWF Employee` SET supervisor = NULL WHERE supervisor = %s", (self.name,))
        if self.user:
            frappe.db.sql(
                "UPDATE `tabWF Project Site` SET assigned_supervisor = NULL WHERE assigned_supervisor = %s",
                (self.user,),
            )

    def after_delete(self):
        if (
            self.user
            and self.user not in ("Administrator", "Guest", frappe.session.user)
            and frappe.db.exists("User", self.user)
            and not frappe.db.exists("WF Employee", {"user": self.user})
        ):
            try:
                frappe.sessions.clear_sessions(user=self.user)
            except Exception:
                pass
            frappe.delete_doc("User", self.user, force=True, ignore_permissions=True)

    def _target_email(self):
        if self.email and self.email.strip():
            return self.email.strip().lower()
        code = (self.employee_code or self.name or "employee").strip().lower().replace(" ", "_")
        return f"{code}@workforce.local"

    def _ensure_user(self):
        if self.user and frappe.db.exists("User", self.user):
            return

        target_email = self._target_email()
        if frappe.db.exists("User", target_email):
            self.user = target_email
            return

        user_type = "System User" if self.system_role == "Administrator" else "Website User"
        user_payload = {
            "doctype": "User",
            "email": target_email,
            "first_name": self.full_name or self.employee_code,
            "mobile_no": self.mobile_number,
            "enabled": 1 if self.status == "Active" else 0,
            "user_type": user_type,
            "send_welcome_email": 0,
        }
        target_role = _target_frappe_role(self.system_role)
        if target_role and frappe.db.exists("Role", target_role):
            user_payload["roles"] = [{"role": target_role}]

        user_doc = frappe.get_doc(user_payload)
        user_doc.flags.ignore_permissions = True
        user_doc.flags.ignore_password_policy = True
        user_doc.insert(ignore_permissions=True)
        self.user = user_doc.name

    def _sync_user(self):
        if not self.user or not frappe.db.exists("User", self.user):
            return

        user_doc = frappe.get_doc("User", self.user)
        dirty = False

        target_enabled = 1 if self.status == "Active" else 0
        if user_doc.enabled != target_enabled:
            user_doc.enabled = target_enabled
            dirty = True

        if self.mobile_number and user_doc.mobile_no != self.mobile_number:
            user_doc.mobile_no = self.mobile_number
            dirty = True

        if self.full_name and user_doc.first_name != self.full_name:
            user_doc.first_name = self.full_name
            dirty = True

        target_user_type = "System User" if self.system_role == "Administrator" else "Website User"
        if user_doc.user_type != target_user_type:
            user_doc.user_type = target_user_type
            dirty = True

        target_role = _target_frappe_role(self.system_role)
        if target_role and frappe.db.exists("Role", target_role):
            existing_wf_roles = {r.role for r in user_doc.roles if r.role in WF_ROLES}
            if existing_wf_roles != {target_role}:
                user_doc.roles = [r for r in user_doc.roles if r.role not in WF_ROLES]
                user_doc.append("roles", {"role": target_role})
                dirty = True

        if dirty:
            user_doc.flags.ignore_permissions = True
            user_doc.save(ignore_permissions=True)
