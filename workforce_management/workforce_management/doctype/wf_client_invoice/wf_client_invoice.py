import frappe
from frappe.model.document import Document
from frappe.utils import flt


class WFClientInvoice(Document):
    def validate(self):
        if self.billing_start and self.billing_end and str(self.billing_start) > str(self.billing_end):
            frappe.throw("Billing Start cannot be after Billing End.")

        subtotal = 0.0
        for item in self.items or []:
            item.amount = round(flt(item.verified_qty) * flt(item.unit_rate), 2)
            subtotal += item.amount

        self.subtotal = round(subtotal, 2)
        gst_rate = flt(self.gst_rate if self.gst_rate is not None else 18.0)
        self.gst_amount = round(self.subtotal * (gst_rate / 100.0), 2)
        self.grand_total = round(self.subtotal + self.gst_amount, 2)
        self.amount_paid = round(flt(self.amount_paid), 2)
        self.balance_due = max(0.0, round(self.grand_total - self.amount_paid, 2))

    def after_insert(self):
        if not self.invoice_number:
            frappe.db.set_value(
                "WF Client Invoice", self.name, "invoice_number", self.name, update_modified=False
            )
            self.invoice_number = self.name
