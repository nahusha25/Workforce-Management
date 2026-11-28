import frappe
from frappe.model.document import Document
from frappe.utils import now_datetime


class WFMaterialMovement(Document):
    def validate(self):
        if not self.is_new():
            frappe.throw("WF Material Movement is an immutable ledger and cannot be modified.")
        if not self.movement_date:
            self.movement_date = now_datetime()
        if not self.performed_by:
            self.performed_by = frappe.session.user
        self.total_cost = round(float(self.quantity or 0) * float(self.unit_cost or 0), 2)

    def on_trash(self):
        frappe.throw("WF Material Movement is an immutable ledger and cannot be deleted.")
