import frappe
from frappe.model.document import Document


class WFAsset(Document):
    def validate(self):
        if self.current_site:
            self.location_type = "Project Site"
        elif not self.location_type:
            self.location_type = "Central Warehouse"

        if self.current_status == "Available" or not self.assigned_employee:
            self.assigned_employee = None
            self.assigned_employee_name = ""
