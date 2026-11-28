import frappe
from frappe.model.document import Document


class WFAsset(Document):
    def validate(self):
        if self.current_site:
            self.location_type = "Project Site"
        elif not self.location_type:
            self.location_type = "Central Warehouse"
