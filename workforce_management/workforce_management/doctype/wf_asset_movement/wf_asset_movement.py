import frappe
from frappe.model.document import Document
from frappe.utils import now_datetime


class WFAssetMovement(Document):
    def validate(self):
        if not self.action_date:
            self.action_date = now_datetime()
        if not self.performed_by:
            self.performed_by = frappe.session.user
