import frappe
from frappe.model.document import Document

WF_ROLES = {"Field Employee", "Supervisor", "Director", "Administrator"}


class WFEmployee(Document):
    def before_save(self):
        self._ensure_user()

    def on_update(self):
        self._sync_user()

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
        if self.system_role and frappe.db.exists("Role", self.system_role):
            user_payload["roles"] = [{"role": self.system_role}]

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

        if self.system_role and frappe.db.exists("Role", self.system_role):
            existing_wf_roles = {r.role for r in user_doc.roles if r.role in WF_ROLES}
            if existing_wf_roles != {self.system_role}:
                user_doc.roles = [r for r in user_doc.roles if r.role not in WF_ROLES]
                user_doc.append("roles", {"role": self.system_role})
                dirty = True

        if dirty:
            user_doc.flags.ignore_permissions = True
            user_doc.save(ignore_permissions=True)
