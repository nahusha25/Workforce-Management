import frappe
from frappe.model.document import Document
from frappe.utils import flt


class WFPayrollRun(Document):
    def validate(self):
        if self.period_start and self.period_end and str(self.period_start) > str(self.period_end):
            frappe.throw("Period Start cannot be after Period End.")
        self.net_payable = round(
            flt(self.total_base_pay)
            + flt(self.total_overtime_pay)
            + flt(self.total_reimbursements)
            - flt(self.total_deductions),
            2,
        )
