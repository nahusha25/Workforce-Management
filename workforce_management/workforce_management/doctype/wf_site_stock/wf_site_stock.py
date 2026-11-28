import frappe
from frappe.model.document import Document
from frappe.utils import now_datetime


class WFSiteStock(Document):
    def validate(self):
        duplicate = frappe.db.get_value(
            "WF Site Stock",
            {"site": self.site, "material": self.material, "name": ["!=", self.name]},
            "name",
        )
        if duplicate:
            frappe.throw(f"Stock record already exists for site '{self.site}' and material '{self.material}'.")

        qty = float(self.current_qty or 0)
        if qty < 0:
            frappe.throw("Current stock quantity cannot be negative.")

        reorder = float(self.reorder_level or 0)
        self.is_low_stock = 1 if qty <= reorder else 0

        unit_cost = float(frappe.db.get_value("WF Material", self.material, "standard_unit_cost") or 0)
        self.valuation_amount = round(qty * unit_cost, 2)
        if not self.last_updated:
            self.last_updated = now_datetime()
