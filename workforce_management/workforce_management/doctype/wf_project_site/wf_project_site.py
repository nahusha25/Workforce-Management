import frappe
from frappe.model.document import Document


class WFProjectSite(Document):
    def validate(self):
        if self.geofence_radius_m is not None and self.geofence_radius_m <= 0:
            frappe.throw("Geofence Radius must be greater than 0 meters.")
