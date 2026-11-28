import frappe
from frappe.model.document import Document


class WFWorkActivityLine(Document):
    def validate(self):
        if not self.unit_of_measure and self.activity:
            self.unit_of_measure = frappe.db.get_value("WF Activity", self.activity, "uom") or ""
        self.total_quantity = round(
            sum(float(row.quantity or 0) for row in (self.measurements or [])),
            3,
        )
