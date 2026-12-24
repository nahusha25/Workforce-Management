import frappe
from frappe.utils import now_datetime, nowdate
from workforce_management.api.attendance import _require_supervisor_or_above
from workforce_management.api.master_data import _parse_payload
from workforce_management.api.work_log import _save_image_file


VALID_OWNERSHIPS = {"Company Owned", "Client Supplied"}


def _normalize_ownership(stock_ownership):
    if stock_ownership in VALID_OWNERSHIPS:
        return stock_ownership
    return "Company Owned"


def _resolve_site_client(site, explicit_client=None):
    if explicit_client and frappe.db.exists("WF Client", explicit_client):
        return explicit_client
    if not site:
        return None
    project = frappe.db.get_value("WF Project Site", site, "project")
    if project:
        return frappe.db.get_value("WF Project", project, "client")
    return None


def _get_or_create_site_stock(site, material, stock_ownership="Company Owned", reorder_level=None, client=None):
    ownership = _normalize_ownership(stock_ownership)
    name = frappe.db.get_value(
        "WF Site Stock",
        {"site": site, "material": material, "stock_ownership": ownership},
        "name",
    )
    if name:
        doc = frappe.get_doc("WF Site Stock", name, for_update=True)
        if reorder_level is not None and reorder_level != "":
            doc.reorder_level = float(reorder_level)
        if ownership == "Client Supplied" and client and not doc.client:
            doc.client = client
        return doc

    doc = frappe.new_doc("WF Site Stock")
    doc.site = site
    doc.material = material
    doc.stock_ownership = ownership
    if ownership == "Client Supplied" and client:
        doc.client = client
    doc.current_qty = 0.0
    doc.reorder_level = float(reorder_level) if reorder_level not in (None, "") else 0.0
    doc.last_updated = now_datetime()
    return doc


def _create_movement(
    movement_type,
    material,
    quantity,
    from_site=None,
    to_site=None,
    before_qty=0.0,
    after_qty=0.0,
    unit_cost=None,
    reference_log=None,
    reference_material_entry=None,
    challan_or_bill_photo=None,
    remarks="",
    stock_ownership="Company Owned",
    client_handover_ref=None,
    client=None,
):
    ownership = _normalize_ownership(stock_ownership)
    if ownership == "Client Supplied":
        unit_cost = 0.0
    elif unit_cost is None:
        unit_cost = float(frappe.db.get_value("WF Material", material, "standard_unit_cost") or 0)

    mov = frappe.new_doc("WF Material Movement")
    mov.movement_type = movement_type
    mov.stock_ownership = ownership
    if ownership == "Client Supplied" and client:
        mov.client = client
    mov.material = material
    mov.from_site = from_site
    mov.to_site = to_site
    mov.quantity = float(quantity)
    mov.before_qty = float(before_qty)
    mov.after_qty = float(after_qty)
    mov.unit_cost = float(unit_cost)
    mov.total_cost = round(float(quantity) * float(unit_cost), 2)
    mov.reference_log = reference_log
    mov.reference_material_entry = reference_material_entry
    mov.client_handover_ref = (client_handover_ref or "").strip() or None
    mov.remarks = (remarks or "").strip()
    mov.performed_by = frappe.session.user
    mov.movement_date = now_datetime()
    mov.insert(ignore_permissions=True)

    if challan_or_bill_photo:
        saved_url = _save_image_file(
            challan_or_bill_photo, "WF Material Movement", mov.name, "challan"
        )
        if saved_url:
            frappe.db.set_value(
                "WF Material Movement", mov.name, "challan_or_bill_photo", saved_url, update_modified=False
            )
            mov.challan_or_bill_photo = saved_url

    return mov


def _is_consumption_posted(material_entry):
    """True while the entry's stock deduction stands, i.e. it was not reversed afterwards."""
    ref = {"reference_material_entry": material_entry}
    consumed = frappe.db.count("WF Material Movement", {**ref, "movement_type": "Work Consumption"})
    reversed_count = frappe.db.count("WF Material Movement", {**ref, "movement_type": "Adjustment"})
    return consumed > reversed_count


def post_work_consumption(entry, log_doc):
    """Deduct an approved Site Stock entry from site stock. Safe to call twice."""
    if _is_consumption_posted(entry.name):
        return

    qty = float(entry.quantity or 0)
    ownership = _normalize_ownership(entry.stock_ownership)
    stock_doc = _get_or_create_site_stock(log_doc.site, entry.material, stock_ownership=ownership)
    before_qty = float(stock_doc.current_qty or 0)
    if before_qty < qty:
        frappe.throw(
            f"Insufficient {ownership.lower()} stock for {entry.material_name or entry.material} at "
            f"{log_doc.site_name or log_doc.site}: available {before_qty}, required {qty}."
        )
    if stock_doc.is_new():
        return

    stock_doc.current_qty = round(before_qty - qty, 3)
    stock_doc.last_updated = now_datetime()
    stock_doc.save(ignore_permissions=True)
    _create_movement(
        movement_type="Work Consumption",
        material=entry.material,
        quantity=qty,
        from_site=log_doc.site,
        before_qty=before_qty,
        after_qty=stock_doc.current_qty,
        unit_cost=float(entry.unit_cost or 0),
        reference_log=log_doc.name,
        reference_material_entry=entry.name,
        remarks=f"Auto-deducted on approval of {entry.name}",
        stock_ownership=ownership,
        client=stock_doc.client,
    )


def reverse_work_consumption(entry, log_doc):
    """Put stock back when an approved Site Stock entry is later rejected or sent back."""
    if not _is_consumption_posted(entry.name):
        return
    posted = frappe.get_all(
        "WF Material Movement",
        filters={"reference_material_entry": entry.name, "movement_type": "Work Consumption"},
        fields=["before_qty", "after_qty"],
        order_by="creation desc",
        limit=1,
    )[0]
    if float(posted.before_qty or 0) == float(posted.after_qty or 0):
        # Older entries could be approved at a site with no stock record; nothing was deducted.
        return

    qty = float(entry.quantity or 0)
    ownership = _normalize_ownership(entry.stock_ownership)
    stock_doc = _get_or_create_site_stock(log_doc.site, entry.material, stock_ownership=ownership)
    before_qty = float(stock_doc.current_qty or 0)
    stock_doc.current_qty = round(before_qty + qty, 3)
    stock_doc.last_updated = now_datetime()
    if stock_doc.is_new():
        stock_doc.insert(ignore_permissions=True)
    else:
        stock_doc.save(ignore_permissions=True)
    _create_movement(
        movement_type="Adjustment",
        material=entry.material,
        quantity=qty,
        to_site=log_doc.site,
        before_qty=before_qty,
        after_qty=stock_doc.current_qty,
        unit_cost=float(entry.unit_cost or 0),
        reference_log=log_doc.name,
        reference_material_entry=entry.name,
        remarks=f"Returned to stock: approval of {entry.name} was withdrawn",
        stock_ownership=ownership,
        client=stock_doc.client,
    )


@frappe.whitelist()
def get_inventory_dashboard(site=None, search=None, low_stock_only=False, stock_ownership=None):
    _require_supervisor_or_above()

    filters = {}
    if site:
        filters["site"] = site
    if stock_ownership in VALID_OWNERSHIPS:
        filters["stock_ownership"] = stock_ownership
    if str(low_stock_only).lower() in ("1", "true", "yes"):
        filters["is_low_stock"] = 1

    stock_rows = frappe.get_all(
        "WF Site Stock",
        filters=filters,
        fields=[
            "name",
            "site",
            "site_name",
            "material",
            "material_name",
            "uom",
            "stock_ownership",
            "client",
            "client_name",
            "current_qty",
            "reorder_level",
            "is_low_stock",
            "valuation_amount",
            "last_updated",
        ],
        order_by="is_low_stock desc, site_name asc, material_name asc",
    )

    if search:
        q = search.strip().lower()
        stock_rows = [
            r
            for r in stock_rows
            if q in (r.get("material_name") or "").lower()
            or q in (r.get("material") or "").lower()
            or q in (r.get("site_name") or "").lower()
        ]

    today = nowdate()
    movements_today = frappe.db.count(
        "WF Material Movement",
        filters={"movement_date": [">=", f"{today} 00:00:00"]},
    )

    all_stock = frappe.get_all(
        "WF Site Stock",
        filters={"site": site} if site else {},
        fields=["stock_ownership", "current_qty", "is_low_stock", "valuation_amount"],
    )

    company_rows = [r for r in all_stock if (r.get("stock_ownership") or "Company Owned") == "Company Owned"]
    client_rows = [r for r in all_stock if r.get("stock_ownership") == "Client Supplied"]

    summary = {
        "active_skus": len(all_stock),
        "low_stock_alerts": sum(1 for r in all_stock if r.get("is_low_stock")),
        "company_skus": len(company_rows),
        "company_low_stock_alerts": sum(1 for r in company_rows if r.get("is_low_stock")),
        "client_skus": len(client_rows),
        "client_low_stock_alerts": sum(1 for r in client_rows if r.get("is_low_stock")),
        "movements_today": int(movements_today or 0),
        "estimated_stock_value": round(sum(float(r.get("valuation_amount") or 0) for r in company_rows), 2),
    }

    movements = get_stock_movements(site=site, stock_ownership=stock_ownership, limit=100)

    sites = frappe.get_all(
        "WF Project Site",
        filters={"status": "Active"},
        fields=["name", "site_name", "project"],
        order_by="site_name asc",
    )
    proj_clients = {
        p["name"]: p["client"]
        for p in frappe.get_all("WF Project", fields=["name", "client"])
    }
    clients = frappe.get_all(
        "WF Client",
        filters={"status": "Active"},
        fields=["name", "client_name"],
        order_by="client_name asc",
    )
    client_names = {c["name"]: c["client_name"] for c in clients}
    for s in sites:
        c_id = proj_clients.get(s.get("project")) or ""
        s["client"] = c_id
        s["client_name"] = client_names.get(c_id, c_id) if c_id else ""

    materials = frappe.get_all(
        "WF Material",
        filters={"status": "Active"},
        fields=["name", "material_code", "material_name", "uom", "standard_unit_cost", "category"],
        order_by="material_name asc",
    )

    return {
        "summary": summary,
        "stock": stock_rows,
        "movements": movements,
        "sites": sites,
        "clients": clients,
        "materials": materials,
    }


@frappe.whitelist()
def get_stock_movements(site=None, material=None, movement_type=None, stock_ownership=None, limit=100):
    _require_supervisor_or_above()
    filters = {}
    if material:
        filters["material"] = material
    if movement_type:
        filters["movement_type"] = movement_type
    if stock_ownership in VALID_OWNERSHIPS:
        filters["stock_ownership"] = stock_ownership

    or_filters = None
    if site:
        or_filters = [
            ["WF Material Movement", "from_site", "=", site],
            ["WF Material Movement", "to_site", "=", site],
        ]

    rows = frappe.get_all(
        "WF Material Movement",
        filters=filters,
        or_filters=or_filters,
        fields=[
            "name",
            "movement_type",
            "stock_ownership",
            "client",
            "client_name",
            "material",
            "material_name",
            "uom",
            "from_site",
            "from_site_name",
            "to_site",
            "to_site_name",
            "quantity",
            "before_qty",
            "after_qty",
            "unit_cost",
            "total_cost",
            "reference_log",
            "reference_material_entry",
            "client_handover_ref",
            "challan_or_bill_photo",
            "remarks",
            "performed_by",
            "performed_by_name",
            "movement_date",
        ],
        order_by="movement_date desc, creation desc",
        limit_page_length=int(limit or 100),
    )
    return rows


@frappe.whitelist()
def record_stock_inward(
    payload=None,
    site=None,
    material=None,
    quantity=None,
    unit_cost=None,
    reorder_level=None,
    challan_or_bill_photo=None,
    remarks="",
    stock_ownership=None,
    client_handover_ref=None,
    client=None,
):
    _require_supervisor_or_above()
    data = _parse_payload(payload) if payload is not None else {}

    site = site or data.get("site")
    material = material or data.get("material")
    quantity = float(quantity if quantity is not None else (data.get("quantity") or 0))
    unit_cost = unit_cost if unit_cost is not None else data.get("unit_cost")
    reorder_level = reorder_level if reorder_level is not None else data.get("reorder_level")
    challan_or_bill_photo = challan_or_bill_photo or data.get("challan_or_bill_photo")
    remarks = (remarks or data.get("remarks") or "").strip()
    ownership = _normalize_ownership(stock_ownership or data.get("stock_ownership"))
    client_handover_ref = client_handover_ref or data.get("client_handover_ref")
    client = client or data.get("client")

    if not site or not frappe.db.exists("WF Project Site", site):
        frappe.throw("Please select a valid project site.")
    if not material or not frappe.db.exists("WF Material", material):
        frappe.throw("Please select a valid material.")
    if quantity <= 0:
        frappe.throw("Inward quantity must be greater than zero.")

    resolved_client = _resolve_site_client(site, client) if ownership == "Client Supplied" else None

    if ownership == "Client Supplied" and reorder_level in (None, ""):
        reorder_level = 0.0

    stock_doc = _get_or_create_site_stock(
        site, material, stock_ownership=ownership, reorder_level=reorder_level, client=resolved_client
    )
    if ownership == "Client Supplied" and resolved_client:
        stock_doc.client = resolved_client
    before_qty = float(stock_doc.current_qty or 0)
    after_qty = round(before_qty + quantity, 3)
    stock_doc.current_qty = after_qty
    stock_doc.last_updated = now_datetime()

    if stock_doc.is_new():
        stock_doc.insert(ignore_permissions=True)
    else:
        stock_doc.save(ignore_permissions=True)

    if ownership == "Client Supplied":
        resolved_unit_cost = 0.0
    else:
        resolved_unit_cost = (
            float(unit_cost)
            if unit_cost not in (None, "")
            else float(frappe.db.get_value("WF Material", material, "standard_unit_cost") or 0)
        )

    mov = _create_movement(
        movement_type="Inward",
        material=material,
        quantity=quantity,
        to_site=site,
        before_qty=before_qty,
        after_qty=after_qty,
        unit_cost=resolved_unit_cost,
        challan_or_bill_photo=challan_or_bill_photo,
        remarks=remarks or ("Client-supplied stock handover" if ownership == "Client Supplied" else "Stock inward receipt"),
        stock_ownership=ownership,
        client_handover_ref=client_handover_ref,
        client=resolved_client,
    )
    frappe.db.commit()
    return {"stock": stock_doc.as_dict(), "movement": mov.as_dict()}


@frappe.whitelist()
def transfer_site_stock(
    payload=None,
    from_site=None,
    to_site=None,
    material=None,
    quantity=None,
    remarks="",
    stock_ownership=None,
):
    _require_supervisor_or_above()
    data = _parse_payload(payload) if payload is not None else {}

    from_site = from_site or data.get("from_site")
    to_site = to_site or data.get("to_site")
    material = material or data.get("material")
    quantity = float(quantity if quantity is not None else (data.get("quantity") or 0))
    remarks = (remarks or data.get("remarks") or "").strip()
    ownership = _normalize_ownership(stock_ownership or data.get("stock_ownership"))

    if ownership == "Client Supplied":
        frappe.throw(
            "Client-supplied stock belongs to its project site and cannot be transferred to another site; use Return to Client instead."
        )

    if not from_site or not frappe.db.exists("WF Project Site", from_site):
        frappe.throw("Please select a valid source site.")
    if not to_site or not frappe.db.exists("WF Project Site", to_site):
        frappe.throw("Please select a valid destination site.")
    if from_site == to_site:
        frappe.throw("Source and destination sites must be different.")
    if not material or not frappe.db.exists("WF Material", material):
        frappe.throw("Please select a valid material.")
    if quantity <= 0:
        frappe.throw("Transfer quantity must be greater than zero.")

    src_name = frappe.db.get_value(
        "WF Site Stock",
        {"site": from_site, "material": material, "stock_ownership": ownership},
        "name",
    )
    if not src_name:
        frappe.throw("No stock record found at the source site for this material.")

    src_doc = frappe.get_doc("WF Site Stock", src_name, for_update=True)
    src_before = float(src_doc.current_qty or 0)
    if src_before < quantity:
        frappe.throw(
            f"Insufficient stock at {src_doc.site_name or from_site}: available {src_before}, requested {quantity}."
        )

    src_after = round(src_before - quantity, 3)
    src_doc.current_qty = src_after
    src_doc.last_updated = now_datetime()
    src_doc.save(ignore_permissions=True)

    dst_doc = _get_or_create_site_stock(to_site, material, stock_ownership=ownership)
    dst_doc.current_qty = round(float(dst_doc.current_qty or 0) + quantity, 3)
    dst_doc.last_updated = now_datetime()
    if dst_doc.is_new():
        dst_doc.insert(ignore_permissions=True)
    else:
        dst_doc.save(ignore_permissions=True)

    mov = _create_movement(
        movement_type="Inter-Site Transfer",
        material=material,
        quantity=quantity,
        from_site=from_site,
        to_site=to_site,
        before_qty=src_before,
        after_qty=src_after,
        remarks=remarks or f"Transferred from {src_doc.site_name or from_site} to {dst_doc.site_name or to_site}",
        stock_ownership=ownership,
    )
    frappe.db.commit()
    return {
        "from_stock": src_doc.as_dict(),
        "to_stock": dst_doc.as_dict(),
        "movement": mov.as_dict(),
    }


@frappe.whitelist()
def return_client_stock(
    payload=None,
    site=None,
    material=None,
    quantity=None,
    client_handover_ref=None,
    remarks="",
):
    _require_supervisor_or_above()
    data = _parse_payload(payload) if payload is not None else {}

    site = site or data.get("site")
    material = material or data.get("material")
    quantity = float(quantity if quantity is not None else (data.get("quantity") or 0))
    client_handover_ref = client_handover_ref or data.get("client_handover_ref")
    remarks = (remarks or data.get("remarks") or "").strip()

    if not site or not frappe.db.exists("WF Project Site", site):
        frappe.throw("Please select a valid project site.")
    if not material or not frappe.db.exists("WF Material", material):
        frappe.throw("Please select a valid material.")
    if quantity <= 0:
        frappe.throw("Return quantity must be greater than zero.")

    stock_name = frappe.db.get_value(
        "WF Site Stock",
        {"site": site, "material": material, "stock_ownership": "Client Supplied"},
        "name",
    )
    if not stock_name:
        frappe.throw("No client-supplied stock record found at this site for the selected material.")

    stock_doc = frappe.get_doc("WF Site Stock", stock_name, for_update=True)
    before_qty = float(stock_doc.current_qty or 0)
    if before_qty < quantity:
        frappe.throw(
            f"Insufficient client-supplied stock at {stock_doc.site_name or site}: available {before_qty}, requested {quantity}."
        )

    after_qty = round(before_qty - quantity, 3)
    stock_doc.current_qty = after_qty
    stock_doc.last_updated = now_datetime()
    stock_doc.save(ignore_permissions=True)

    mov = _create_movement(
        movement_type="Return to Client",
        material=material,
        quantity=quantity,
        from_site=site,
        before_qty=before_qty,
        after_qty=after_qty,
        unit_cost=0.0,
        remarks=remarks or f"Returned unused client-supplied stock from {stock_doc.site_name or site}",
        stock_ownership="Client Supplied",
        client_handover_ref=client_handover_ref,
        client=getattr(stock_doc, "client", None) or _resolve_site_client(site),
    )
    frappe.db.commit()
    return {"stock": stock_doc.as_dict(), "movement": mov.as_dict()}


@frappe.whitelist()
def adjust_site_stock(
    payload=None,
    site=None,
    material=None,
    adjustment_mode=None,
    quantity=None,
    reorder_level=None,
    remarks="",
    stock_ownership=None,
):
    _require_supervisor_or_above()
    data = _parse_payload(payload) if payload is not None else {}

    site = site or data.get("site")
    material = material or data.get("material")
    adjustment_mode = adjustment_mode or data.get("adjustment_mode") or "Set Exact"
    quantity = float(quantity if quantity is not None else (data.get("quantity") or 0))
    reorder_level = reorder_level if reorder_level is not None else data.get("reorder_level")
    remarks = (remarks or data.get("remarks") or "").strip()
    ownership = _normalize_ownership(stock_ownership or data.get("stock_ownership"))

    if not site or not frappe.db.exists("WF Project Site", site):
        frappe.throw("Please select a valid project site.")
    if not material or not frappe.db.exists("WF Material", material):
        frappe.throw("Please select a valid material.")
    if not remarks:
        frappe.throw("Remarks are mandatory for manual stock adjustments.")

    stock_doc = _get_or_create_site_stock(
        site, material, stock_ownership=ownership, reorder_level=reorder_level
    )
    before_qty = float(stock_doc.current_qty or 0)

    if adjustment_mode == "Add":
        if quantity < 0:
            frappe.throw("Adjustment quantity cannot be negative.")
        after_qty = round(before_qty + quantity, 3)
        delta = quantity
    elif adjustment_mode == "Deduct":
        if quantity < 0:
            frappe.throw("Adjustment quantity cannot be negative.")
        if before_qty < quantity:
            frappe.throw(f"Cannot deduct {quantity}; only {before_qty} available.")
        after_qty = round(before_qty - quantity, 3)
        delta = quantity
    else:
        if quantity < 0:
            frappe.throw("Stock quantity cannot be negative.")
        after_qty = round(quantity, 3)
        delta = round(abs(after_qty - before_qty), 3)

    stock_doc.current_qty = after_qty
    stock_doc.last_updated = now_datetime()
    if stock_doc.is_new():
        stock_doc.insert(ignore_permissions=True)
    else:
        stock_doc.save(ignore_permissions=True)

    mov = _create_movement(
        movement_type="Adjustment",
        material=material,
        quantity=delta,
        from_site=site if after_qty < before_qty else None,
        to_site=site if after_qty >= before_qty else None,
        before_qty=before_qty,
        after_qty=after_qty,
        remarks=remarks,
        stock_ownership=ownership,
    )
    frappe.db.commit()
    return {"stock": stock_doc.as_dict(), "movement": mov.as_dict()}
