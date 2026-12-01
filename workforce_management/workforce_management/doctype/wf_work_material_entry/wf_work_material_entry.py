import frappe
from frappe.model.document import Document


HIGH_VALUE_THRESHOLD = 5000.0


class WFWorkMaterialEntry(Document):
    def validate(self):
        ownership = self.stock_ownership or "Company Owned"
        self.stock_ownership = ownership

        if self.usage_type == "Site Stock" and ownership == "Client Supplied":
            self.unit_cost = 0.0
        elif (self.unit_cost is None or float(self.unit_cost or 0) == 0) and self.material:
            if self.usage_type == "Site Stock":
                self.unit_cost = float(
                    frappe.db.get_value("WF Material", self.material, "standard_unit_cost") or 0
                )

        self.total_cost = round(float(self.quantity or 0) * float(self.unit_cost or 0), 2)
        self.is_high_value = 1 if float(self.total_cost or 0) >= HIGH_VALUE_THRESHOLD else 0
