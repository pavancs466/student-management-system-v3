export const $ = (id) => document.getElementById(id);

export const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function toast(message) {
  $("toast-message").textContent = message;
  bootstrap.Toast.getOrCreateInstance($("app-toast")).show();
}

/** Dates are stored as midnight UTC, so format them in UTC to avoid showing the previous day. */
export const formatDate = (value) => (value ? new Date(value).toLocaleDateString(undefined, { timeZone: "UTC" }) : "");

export const alertHtml = (message, type = "danger") => `<div class="alert alert-${type} mb-0" role="alert">${esc(message)}</div>`;
export const emptyHtml = (message) => `<div class="empty-state">${esc(message)}</div>`;

/* ---------------- form helpers ---------------- */

/**
 * field = { name, label, type?, options?, required?, min?, max?, col?, placeholder?, disabled? }
 * type may be text (default), email, number, date, time, password or select.
 */
export function fieldHtml(field, value = "", prefix = "f") {
  const id = `${prefix}-${field.name}`;
  const attrs = `id="${id}" name="${field.name}" ${field.required ? "required" : ""} ${field.disabled ? "disabled" : ""}`;
  let control;
  if (field.type === "select") {
    const options = (field.options || [])
      .map((o) => {
        const v = typeof o === "object" ? o.value : o;
        const l = typeof o === "object" ? o.label : o;
        return `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(l)}</option>`;
      })
      .join("");
    control = `<select class="form-select" ${attrs}>${options}</select>`;
  } else {
    const extra = [
      field.min !== undefined ? `min="${field.min}"` : "",
      field.max !== undefined ? `max="${field.max}"` : "",
      field.placeholder ? `placeholder="${esc(field.placeholder)}"` : "",
      field.pattern ? `pattern="${esc(field.pattern)}"` : "",
      field.autocomplete ? `autocomplete="${field.autocomplete}"` : 'autocomplete="off"'
    ].join(" ");
    control = `<input class="form-control" type="${field.type || "text"}" value="${esc(value)}" ${attrs} ${extra}>`;
  }
  return `<div class="${field.col || "col-md-3"}"><label class="form-label small mb-1" for="${id}">${esc(field.label)}</label>${control}</div>`;
}

export const fieldsHtml = (fields, values = {}, prefix = "f") =>
  fields.map((f) => fieldHtml(f, values[f.name] ?? "", prefix)).join("");

/** Reads a form into a plain object: numbers are converted, empty values are left out. */
export function readForm(form, fields) {
  const out = {};
  for (const f of fields) {
    const el = form.elements[f.name];
    if (!el || el.disabled) continue;
    const raw = f.type === "password" ? el.value : el.value.trim();
    if (raw === "") continue;
    out[f.name] = f.type === "number" ? Number(raw) : raw;
  }
  return out;
}

/** Opens the shared Bootstrap modal with a form. onSubmit(values) may throw to show an error. */
export function openFormModal({ title, fields, values = {}, submitLabel = "Save", onSubmit }) {
  $("modal-title").textContent = title;
  $("modal-body").innerHTML = `<form id="modal-form" class="row g-3">${fieldsHtml(fields, values, "m")}
    <div class="col-12 text-end">
      <button type="button" class="btn btn-light me-2" data-bs-dismiss="modal">Cancel</button>
      <button class="btn btn-primary">${esc(submitLabel)}</button>
    </div></form><div id="modal-error" class="text-danger small mt-2" role="alert"></div>`;
  const modal = bootstrap.Modal.getOrCreateInstance($("app-modal"));
  modal.show();
  $("modal-form").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    if (!form.checkValidity()) return form.reportValidity();
    try {
      await onSubmit(readForm(form, fields));
      modal.hide();
    } catch (err) {
      $("modal-error").textContent = err.message;
    }
    return undefined;
  };
}

/** Wraps an async click/submit handler so that failures are shown as a toast instead of being lost. */
export const guard = (fn) => async (...args) => {
  try {
    await fn(...args);
  } catch (err) {
    toast(err.message);
  }
};

/* ---------------- pager ---------------- */

export function pagerHtml(page, pages, total) {
  if (pages <= 1) return total !== undefined ? `<div class="small text-secondary mt-2">${total} record(s)</div>` : "";
  return `<div class="d-flex justify-content-between align-items-center mt-3">
    <span class="small text-secondary">Page ${page} of ${pages} · ${total} record(s)</span>
    <div class="btn-group btn-group-sm">
      <button type="button" class="btn btn-outline-secondary" data-page="${page - 1}" ${page <= 1 ? "disabled" : ""}>Previous</button>
      <button type="button" class="btn btn-outline-secondary" data-page="${page + 1}" ${page >= pages ? "disabled" : ""}>Next</button>
    </div></div>`;
}

export function bindPager(container, onPage) {
  container.querySelectorAll("[data-page]").forEach((b) => (b.onclick = () => onPage(Number(b.dataset.page))));
}

/** Shows the sign-in ID and default password of a newly created or reset account. */
export function loginBoxHtml(login, intro) {
  return `<div class="alert alert-success">${esc(intro)} Sign-in ID: <b>${esc(login.username || login.email)}</b> ·
    Password: <b class="password-box">${esc(login.password)}</b>
    <div class="small mt-1">This is the default password. It can be changed any time in My Profile.</div></div>`;
}

/* ---------------- time / attendance display helpers ---------------- */

/** 60 -> "1 h", 120 -> "2 h", 90 -> "1 h 30 min". */
export function fmtDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} h` : "", m ? `${m} min` : ""].filter(Boolean).join(" ") || "0 min";
}

/** Total minutes as decimal hours: 330 -> "5.5 h". */
export const fmtHours = (minutes) => `${Math.round((minutes / 60) * 10) / 10} h`;

export const fmtClock = (value) =>
  value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";

export const fmtDateTime = (value) =>
  value ? new Date(value).toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

/** Progress bar coloured by the attendance threshold (red below 75, amber below 85, green otherwise). */
export function progressHtml(percentage, threshold = 75) {
  if (percentage === null || percentage === undefined) return '<span class="text-secondary">—</span>';
  const colour = percentage < threshold ? "danger" : percentage < threshold + 10 ? "warning" : "success";
  return `<div class="progress" role="progressbar" aria-label="Attendance" aria-valuenow="${percentage}" aria-valuemin="0" aria-valuemax="100" style="min-width:110px">
    <div class="progress-bar bg-${colour}" style="width:${Math.min(percentage, 100)}%">${percentage}%</div></div>`;
}

/** Shows read-only content in the shared modal. */
export function openInfoModal(title, html) {
  $("modal-title").textContent = title;
  $("modal-body").innerHTML = html;
  bootstrap.Modal.getOrCreateInstance($("app-modal")).show();
}
