import frappe
from frappe.model.document import Document


class WFEmployee(Document):
    def on_update(self):
        self._sync_user_role()

    def _sync_user_role(self):
        if not self.user or not self.system_role:
            return
        if not frappe.db.exists("User", self.user) or not frappe.db.exists("Role", self.system_role):
            return
        user_doc = frappe.get_doc("User", self.user)
        wf_roles = {"Field Employee", "Supervisor", "Director", "Administrator"}
        existing_roles = {r.role for r in user_doc.roles}
        if self.system_role not in existing_roles:
            # Remove other workforce roles and add the selected one
            user_doc.roles = [r for r in user_doc.roles if r.role not in wf_roles]
            user_doc.append("roles", {"role": self.system_role})
            user_doc.save(ignore_permissions=True)
