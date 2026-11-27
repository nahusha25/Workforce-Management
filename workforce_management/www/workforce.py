import json
import os
import frappe

no_cache = 1


def get_context(context):
    csrf_token = frappe.sessions.get_csrf_token()
    context.csrf_token = csrf_token

    app_path = frappe.get_app_path("workforce_management")
    manifest_path = os.path.join(app_path, "public", "frontend", ".vite", "manifest.json")

    context.entry_js = None
    context.css_files = []

    if os.path.exists(manifest_path):
        with open(manifest_path, "r") as f:
            manifest = json.load(f)
        entry = manifest.get("index.html") or next(iter(manifest.values()), None)
        if entry:
            base_url = "/assets/workforce_management/frontend/"
            if entry.get("file"):
                context.entry_js = base_url + entry["file"]
            context.css_files = [base_url + c for c in entry.get("css", [])]
