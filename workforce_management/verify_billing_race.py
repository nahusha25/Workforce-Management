"""Checks that simultaneous requests can't bill the same work twice.

bench --site <your-site> execute workforce_management.verify_billing_race.run

Run on a test site only. Separate connections must see each other's data, so this commits a few
temporary records and deletes them at the end. It uses up some invoice and work log numbers.
"""

import threading

import frappe
from frappe.utils import nowdate

from workforce_management.api import billing, verification

WAIT = 15


def _in_threads(site, *jobs):
    """Run each job on its own database connection. Returns each result, or the exception raised."""
    results = [None] * len(jobs)

    def work(index, job):
        try:
            frappe.init(site)
            frappe.connect()
            frappe.set_user("Administrator")
            results[index] = job()
        except Exception as exc:
            results[index] = exc
        finally:
            if getattr(frappe.local, "db", None):
                frappe.db.rollback()
            frappe.destroy()

    threads = [threading.Thread(target=work, args=pair) for pair in enumerate(jobs)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    return results


def _new(created, doctype, **values):
    doc = frappe.get_doc({"doctype": doctype, **values})
    # The work log's employee is a placeholder, so no user account has to be created.
    doc.flags.ignore_links = True
    doc.insert(ignore_permissions=True)
    created.append((doctype, doc.name))
    return doc.name


def _setup(created):
    tag = frappe.generate_hash(length=8).upper()
    today = nowdate()
    client = _new(created, "WF Client", client_name=f"RACE Client {tag}", status="Active")
    project = _new(created, "WF Project", project_name=f"RACE Project {tag}", client=client, status="In Progress")
    site = _new(
        created, "WF Project Site", site_name=f"RACE Site {tag}", project=project, status="Active",
        latitude=12.97, longitude=77.59, geofence_radius_m=200,
    )
    activity = _new(created, "WF Activity", activity_name=f"RACE Activity {tag}", uom="Metre", standard_rate=100)
    order = _new(
        created, "WF Work Order", work_order_title=f"RACE WO {tag}", project=project, site=site, activity=activity,
        status="In Progress", billing_basis="Unit Rate", target_quantity=100,
    )
    log = _new(
        created, "WF Daily Work Log", employee=f"RACE-{tag}", work_date=today, site=site, status="Approved",
        day_verified=1,
    )
    line = _new(
        created, "WF Work Activity Line", daily_work_log=log, work_order=order, activity=activity,
        review_status="Approved", measurements=[{"start_point": "0", "end_point": "1", "quantity": 10}],
    )
    frappe.db.commit()
    return project, line, {"client": client, "project": project, "billing_start": today, "billing_end": today}


def _cleanup(created):
    frappe.db.rollback()
    projects = [name for doctype, name in created if doctype == "WF Project"]
    if projects:
        invoices = frappe.get_all("WF Client Invoice", filters={"project": ["in", projects]}, pluck="name")
        created += [("WF Client Invoice", name) for name in invoices]
    for doctype, name in reversed(created):
        for table in frappe.get_meta(doctype).get_table_fields():
            frappe.db.delete(table.options, {"parent": name, "parenttype": doctype})
        frappe.db.delete("Version", {"ref_doctype": doctype, "docname": name})
        frappe.db.delete(doctype, {"name": name})
    frappe.db.commit()


def _check_two_invoices(site, created):
    project, line, payload = _setup(created)
    compute = billing._compute_billable_items
    both_have_read = threading.Barrier(2)

    def compute_then_wait(*args, **kwargs):
        result = compute(*args, **kwargs)
        both_have_read.wait(WAIT)
        return result

    billing._compute_billable_items = compute_then_wait
    try:
        results = _in_threads(site, *[lambda: billing.create_client_invoice(dict(payload))] * 2)
    finally:
        billing._compute_billable_items = compute

    frappe.db.rollback()
    invoices = frappe.get_all("WF Client Invoice", filters={"project": project}, pluck="name")
    assert len(invoices) == 1, f"{len(invoices)} invoices were created for the same work: {results}"
    assert frappe.db.get_value("WF Work Activity Line", line, "billed_invoice") == invoices[0]
    errors = [str(r) for r in results if isinstance(r, Exception)]
    assert len(errors) == 1, results
    print(f"[PASS] Two simultaneous requests create one invoice. The other is told: {errors[0]}")


def _check_review_during_billing(site, created):
    _project, line, payload = _setup(created)
    get_doc = frappe.get_doc
    line_loaded, invoiced = threading.Event(), threading.Event()
    reviewer = []

    def get_doc_then_wait(*args, **kwargs):
        # The review loads the line, then its log. Hold it between the two while the invoice is made.
        if threading.get_ident() in reviewer and args[:1] == ("WF Daily Work Log",):
            line_loaded.set()
            invoiced.wait(3)
        return get_doc(*args, **kwargs)

    def review():
        reviewer.append(threading.get_ident())
        return verification.review_work_item("activity", line, "Approved")

    def invoice():
        assert line_loaded.wait(WAIT), "the review never loaded the line"
        try:
            return billing.create_client_invoice(dict(payload))
        finally:
            invoiced.set()

    frappe.get_doc = get_doc_then_wait
    try:
        results = _in_threads(site, review, invoice)
    finally:
        frappe.get_doc = get_doc

    for result in results:
        if isinstance(result, Exception):
            raise result
    frappe.db.rollback()
    billed = frappe.db.get_value("WF Work Activity Line", line, "billed_invoice")
    assert billed == results[1]["invoice"]["name"], f"the review erased the invoice link (now {billed!r})"
    print("[PASS] A review saved during invoicing keeps the invoice link")


def run():
    site = frappe.local.site
    failures = []
    for check in (_check_two_invoices, _check_review_during_billing):
        created = []
        try:
            check(site, created)
        except AssertionError as exc:
            failures.append(check.__name__)
            print(f"[FAIL] {check.__name__}: {str(exc)[:300]}")
        finally:
            _cleanup(created)
    if failures:
        raise AssertionError(f"Failed: {', '.join(failures)}")
    print("ALL BILLING RACE CHECKS PASSED")
