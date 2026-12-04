async function apiRequest(url, options) {
  let res;
  try {
    res = await fetch(url, options);
  } catch (e) {
    throw new Error('No connection to the server. Check the network, then check the recorded lines before trying again.');
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401 && !url.startsWith('/api/login.php')) {
    alert('Your session has expired. Please log in again.');
    window.location.href = '/';
    throw new Error('Session expired. Please log in again.');
  }
  if (!res.ok || data === null) {
    const err = new Error((data && data.error) || `Server not reachable right now (error ${res.status}). Please try again in a moment.`);
    err.status = res.status;
    err.data = data || {};
    throw err;
  }
  return data;
}

function apiPost(url, body) {
  return apiRequest(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
}

function apiGet(url) {
  return apiRequest(url);
}

async function requireSession(allowedRoles) {
  try {
    const data = await apiGet('/api/session.php');
    if (!data.authenticated) {
      window.location.href = '/';
      return null;
    }
    if (allowedRoles && !allowedRoles.includes(data.user.role)) {
      window.location.href = '/';
      return null;
    }
    return data.user;
  } catch (e) {
    window.location.href = '/';
    return null;
  }
}

async function doLogout() {
  try { await apiPost('/api/logout.php'); } catch (e) {}
  window.location.href = '/';
}

function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

// Mirrors UnitService::parseQuantityText() on the server — keep both in sync.
function parseQuantityText(text) {
  const v = String(text ?? '').trim();
  if (v === '') return { value: null, error: 'Quantity is required.' };
  if (v[0] === '-') return { value: null, error: 'Quantity cannot be negative.' };
  if (/^\d+$/.test(v)) return { value: Number(v), error: null };
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(v) && (v.includes(',') || v.split('.').length > 2)) {
    return { value: Number(v.replace(/\./g, '').replace(',', '.')), error: null };
  }
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(v) && (v.includes('.') || v.split(',').length > 2)) {
    return { value: Number(v.replace(/,/g, '')), error: null };
  }
  const m = v.match(/^(\d+)[.,](\d+)$/);
  if (m) {
    if (m[2].length === 3 && /^[1-9]\d{0,2}$/.test(m[1])) {
      return { value: null, error: `"${v}" is ambiguous (thousands or decimals?). Type it without a thousands separator, e.g. 1500 or 1,5.` };
    }
    return { value: Number(m[1] + '.' + m[2]), error: null };
  }
  return { value: null, error: `"${v}" is not a valid quantity. Use digits only, with one decimal separator if needed (e.g. 12 or 2,5).` };
}

// Shows 2 as "2" (never "2.0000") and 2.2 in the device's own decimal style.
function formatQty(value) {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  return n.toLocaleString(undefined, { useGrouping: false, maximumFractionDigits: 4 });
}

// One row per part number for an address: SAP total vs counted total, from the
// HU comparison lines. Used by the Admin address popup and the Control screen.
function pnSummaryTable(lines) {
  const byPn = new Map();
  const pnRow = (pn, unit) => {
    if (!byPn.has(pn)) byPn.set(pn, { pn, unit, sap: 0, counted: 0 });
    const r = byPn.get(pn);
    if (!r.unit) r.unit = unit;
    return r;
  };
  for (const l of lines) {
    if (l.expected_quantity !== null && l.expected_quantity !== undefined) pnRow(l.expected_part_number, l.expected_unit).sap += Number(l.expected_quantity);
    // IN_PALLET lines are already inside their pallet line's counted total.
    if (!l.in_pallet_total && l.physical_quantity !== null && l.physical_quantity !== undefined) pnRow(l.physical_part_number, l.physical_unit).counted += Number(l.physical_quantity);
  }
  const round = (v) => Math.round(v * 10000) / 10000;
  const rows = [...byPn.values()].map(r => {
    const unit = escapeHtml(r.unit || '');
    const diff = round(r.counted - r.sap);
    const result = diff === 0 ? '<span class="hint-ok">OK</span>'
      : `<b style="color:#fca5a5">${diff > 0 ? '+' : ''}${escapeHtml(formatQty(diff))} ${unit}</b>`;
    return `<tr><td>${escapeHtml(r.pn || '')}</td><td>${escapeHtml(formatQty(round(r.sap)))} ${unit}</td>`
      + `<td>${escapeHtml(formatQty(round(r.counted)))} ${unit}</td><td>${result}</td></tr>`;
  }).join('');
  return `<table><thead><tr><th>Part number</th><th>SAP total</th><th>Counted total</th><th>Difference</th></tr></thead><tbody>${rows}</tbody></table>`;
}

// Short pallet note for an HU line: "Pallet: 41 HU counted (SAP: 40 HU)".
function palletNote(l) {
  if (l.pallet) return `Pallet: ${l.counted_hus} HU counted (SAP: ${l.sap_hus} HU)`;
  if (l.in_pallet_total) return l.pallet_hus ? `Pallet of ${l.pallet_hus} HU` : 'Part of pallet total';
  return '';
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[m]));
}
