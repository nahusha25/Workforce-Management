from frappe.model.document import Document
from frappe.utils import flt


class WFPayslip(Document):
    def validate(self):
        self.net_pay = round(
            flt(self.base_pay)
            + flt(self.overtime_pay)
            + flt(self.local_purchase_reimbursement)
            + flt(self.bonus)
            - flt(self.deductions),
            2,
        )
