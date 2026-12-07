let currentAddress = null;

(async function init() {
  const user = await requireSession(['control', 'admin']);
  if (!user) return;
  document.getElementById('queueScanBtn').addEventListener('click', () => openAddress(document.getElementById('queueScanInput').value.trim()));
  document.getElementById('queueScanInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') openAddress(e.target.value.trim()); });
  await loadQueue();
})();

async function loadQueue() {
  const data = await apiGet('/api/control/queue.php');
  const recount = data.recount || [];
  document.getElementById('recountSection').style.display = recount.length ? 'block' : 'none';
  document.getElementById('recountTitle').textContent = `SENT BACK FOR RECOUNT — ${recount.length} (waiting for the counter)`;
  document.getElementById('recountList').innerHTML = recount.map(a => `
    <div class="list-item" onclick="openAddress('${escapeHtml(a.code)}')">
      <span><span class="code">${escapeHtml(a.code)}</span><br><span class="meta">${escapeHtml(a.note)}</span></span>
      <span class="meta">${escapeHtml(String(a.at || '').slice(5, 16))}</span>
    </div>`).join('');
  document.getElementById('queueTitle').textContent = `CONTROL REQUIRED — ${data.count} ADDRESS${data.count === 1 ? '' : 'ES'}`;
  const list = document.getElementById('queueList');
  if (!data.count) {
    list.innerHTML = '<div class="card center text-muted">No addresses currently require control. 🎉</div>';
    return;
  }
  list.innerHTML = data.addresses.map(a => `
    <div class="list-item" onclick="openAddress('${escapeHtml(a.code)}')">
      <span><span class="code">${escapeHtml(a.code)}</span><br><span class="meta">${escapeHtml(a.issue_label)}</span></span>
      <span class="meta">${a.issues} issue${a.issues === 1 ? '' : 's'}</span>
    </div>`).join('');
}

async function openAddress(code) {
  if (!code) return;
  try {
    const data = await apiGet('/api/control/address.php?code=' + encodeURIComponent(code));
    currentAddress = data.address.code;
    document.getElementById('queueView').style.display = 'none';
    document.getElementById('addressView').style.display = 'block';
    document.getElementById('addrTitle').textContent = 'ADDRESS: ' + data.address.code;
    document.getElementById('observations').value = data.address.control_observations || '';
    setDetailsVisible(false);
    renderAddressState(data.address);
    renderLines(data.lines, data.summary);
  } catch (e) {
    alert(e.message);
  }
}

// Finished addresses are read-only until reopened; addresses sent back for
// recount wait for the counter. Anything else can be corrected here.
let addressState = { finished: false, recount: false };
const STATE_TEXT = {
  NOT_STARTED: 'Not counted yet', IN_PROGRESS: 'Counting in progress',
  COMPLETED_OK: 'Completed OK (no control needed)', COMPLETED_CONTROL_REQUIRED: 'Waiting for Control',
  CONTROL_IN_PROGRESS: 'Control in progress', CONTROLLED: 'Controlled',
};

function renderAddressState(a) {
  addressState = { finished: !!a.finished, recount: !!a.recount_note };
  const note = document.getElementById('addrStatusNote');
  const when = (v) => escapeHtml(String(v || '').slice(0, 16));
  if (a.finished) {
    const who = a.status === 'CONTROLLED'
      ? `Controlled by ${escapeHtml(a.controlled_by || '?')} · ${when(a.controlled_at)}`
      : `Completed by ${escapeHtml(a.completed_by || '?')} · ${when(a.completed_at)}`;
    note.innerHTML = `<div class="banner ok" style="margin-top:10px;font-weight:500;font-size:.95rem;text-align:left">
        <b>${escapeHtml(STATE_TEXT[a.status])}</b> — ${who}<br>
        This address is finished. To change it, reopen it first.
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
          <button class="btn-primary btn-sm" onclick="reopenAddress('correct')">✎ Reopen for correction</button>
          <button class="btn-secondary btn-sm" onclick="reopenAddress('recount')">↩ Send back for recount</button>
        </div></div>`;
  } else if (a.recount_note) {
    note.innerHTML = `<div class="banner warn" style="margin-top:10px;font-weight:500;font-size:.95rem;text-align:left">
        <b>Sent back for recount</b> · ${when(a.recount_at)}<br>${escapeHtml(a.recount_note)}<br>
        <span class="hint">Waiting for the counter to complete it again.</span></div>`;
  } else {
    note.innerHTML = `<div class="hint">Status: ${escapeHtml(STATE_TEXT[a.status] || a.status)}</div>`;
  }
  const editable = !a.finished && !a.recount_note;
  document.getElementById('addCard').style.display = a.finished ? 'none' : 'block';
  document.getElementById('validateCard').style.display = editable ? 'block' : 'none';
  document.getElementById('recountBtn').style.display =
    ['COMPLETED_CONTROL_REQUIRED', 'CONTROL_IN_PROGRESS'].includes(a.status) ? 'block' : 'none';
}

async function reopenAddress(mode) {
  const question = mode === 'recount'
    ? 'SEND BACK FOR RECOUNT\nWhat must the counter check or recount? (shown to the counter)'
    : 'REOPEN FOR CORRECTION\nWhy are you reopening this address? (kept in the audit trail)';
  const reason = prompt(question, '');
  if (reason === null) return;
  if (reason.trim().length < 3) { alert('Please give a reason.'); return; }
  try {
    await apiPost('/api/control/reopen.php', { address_code: currentAddress, mode, reason: reason.trim() });
    if (mode === 'recount') {
      alert(`Address ${currentAddress} sent back to counting. The counter sees your note in "My addresses".`);
      backToQueue();
    } else {
      await openAddress(currentAddress);
    }
  } catch (e) {
    alert(e.message);
  }
}

function backToQueue() {
  document.getElementById('addressView').style.display = 'none';
  document.getElementById('queueView').style.display = 'block';
  document.getElementById('queueScanInput').value = '';
  currentAddress = null;
  loadQueue();
}

const STATUS_BADGES = {
  MATCH: ['badge-match', 'MATCH'],
  QUANTITY_DIFFERENCE: ['badge-diff', 'QTY DIFF'],
  PN_DIFFERENCE: ['badge-diff', 'PN DIFF'],
  MISSING: ['badge-missing', 'MISSING'],
  UNEXPECTED: ['badge-unexpected', 'UNEXPECTED'],
  WRONG_LOCATION: ['badge-unexpected', 'WRONG LOCATION'],
  HU_LABEL_MISSING: ['badge-diff', 'NO HU LABEL'],
  IN_PALLET: ['badge-match', 'IN PALLET'],
};

function badgeFor(status) {
  const [cls, label] = STATUS_BADGES[status] || ['badge-diff', status];
  return `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
}

function qtyCell(pn, qty, unit) {
  if (qty === null || qty === undefined) return '<span class="text-muted">—</span>';
  return `${escapeHtml(pn)} — <b>${escapeHtml(formatQty(qty))}</b> ${escapeHtml(unit)}`;
}

// HU lines are for corrections: hidden by default, and they stay open while
// correcting the same address (refreshes keep the current choice).
function setDetailsVisible(show) {
  document.getElementById('detailsCard').style.display = show ? 'block' : 'none';
  document.getElementById('detailsToggle').textContent = show ? 'Hide HU details' : 'Show HU details (for correction)';
}

function toggleDetails() {
  setDetailsVisible(document.getElementById('detailsCard').style.display === 'none');
}

function renderLines(lines, summary) {
  document.getElementById('addrSummary').textContent =
    `${summary.match} matching · ${summary.issues} issue(s) · ${summary.total} HU line(s)`;
  document.getElementById('pnSummary').innerHTML = lines.length
    ? pnSummaryTable(lines)
    : '<p class="text-muted mt-0">No SAP stock and nothing counted at this address.</p>';
  currentLines = [];
  const body = document.getElementById('linesBody');
  body.innerHTML = lines.map(l => {
    const expected = qtyCell(l.expected_part_number, l.expected_quantity, l.expected_unit)
      + (l.sap_address ? `<div class="hint">SAP address: ${escapeHtml(l.sap_address)}</div>` : '');
    const physical = qtyCell(l.physical_part_number, l.physical_quantity, l.physical_unit)
      + (l.found_at ? `<div class="hint">Counted at: ${escapeHtml(l.found_at)}</div>` : '');
    const rowClass = (l.status === 'MATCH' || l.status === 'IN_PALLET') ? 'match' : '';
    const huLabel = escapeHtml(l.hu || '') + (l.hu_not_available ? `${l.hu ? '<br>' : ''}<span class="hint">(no HU label)</span>` : '') || '—';
    const pNote = palletNote(l);
    let actions = '';
    if (l.status !== 'MATCH' && !addressState.finished) {
      const i = currentLines.push(l) - 1;
      if (l.physical_id) {
        actions += `<button class="btn-secondary btn-sm" data-act="edit" data-i="${i}">Edit</button> `;
        actions += `<button class="btn-danger btn-sm" data-act="remove" data-i="${i}">Remove</button> `;
      }
      if (l.status !== 'IN_PALLET') actions += `<button class="btn-secondary btn-sm" data-act="confirm" data-i="${i}">Confirm real</button>`;
    }
    return `<tr class="${rowClass}">
      <td>${huLabel}${pNote ? `<div class="hint">${escapeHtml(pNote)}</div>` : ''}</td><td>${expected}</td><td>${physical}</td>
      <td>${badgeFor(l.status)}${l.action ? `<div class="hint">${escapeHtml(l.action)}</div>` : ''}</td>
      <td style="white-space:nowrap">${actions}</td>
    </tr>`;
  }).join('');
}

let currentLines = [];
document.getElementById('linesBody').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const l = currentLines[Number(btn.dataset.i)];
  if (!l) return;
  if (btn.dataset.act === 'edit') openCorrect(l);
  if (btn.dataset.act === 'remove') removeLine(l.physical_id);
  if (btn.dataset.act === 'confirm') confirmDifference(l.hu || '(no HU label)');
});

async function refreshCurrentLines() {
  const data = await apiGet('/api/control/address.php?code=' + encodeURIComponent(currentAddress));
  renderLines(data.lines, data.summary);
}

async function openCorrect(line) {
  const hu = prompt('Handling Unit (10 digits):', line.hu || '');
  if (hu === null) return;
  const pn = prompt('Part Number:', line.physical_part_number || '');
  if (pn === null) return;
  const changedPn = pn.trim() !== String(line.physical_part_number || '');
  const unit = changedPn ? await unitForNewPn(pn.trim()) : '';
  if (unit === null) return;
  // A pallet line shows the part number total; the editable row is the scanned HU × N.
  const own = line.pallet ? line.pallet_line_quantity : line.physical_quantity;
  const label = line.pallet_hus ? `Total quantity for the ${line.pallet_hus} HU of this pallet` : 'Quantity';
  const qty = prompt(`${label} (${unit || line.physical_unit}):`, formatQty(own));
  if (qty === null) return;
  const parsed = parseQuantityText(qty);
  if (parsed.error) { alert(parsed.error); return; }
  updateLine('correct', { physical_id: line.physical_id, hu: hu.trim(), part_number: pn.trim(), quantity: qty.trim(), unit });
}

async function removeLine(physicalId) {
  if (!confirm('Remove this physical count line? The original record stays in the audit trail.')) return;
  const note = prompt('Reason (optional):', '') || '';
  await updateLine('remove', { physical_id: physicalId, note });
}

async function confirmDifference(hu) {
  const note = prompt('Observation (optional):', 'Confirmed physical difference is real.') || '';
  await updateLine('confirm_difference', { hu, note });
}

async function addPhysical() {
  const hu = document.getElementById('addHu').value.trim();
  const pn = document.getElementById('addPn').value.trim();
  const qty = document.getElementById('addQty').value.trim();
  if (!pn || !qty) { alert('Part Number and Quantity are required.'); return; }
  const parsed = parseQuantityText(qty);
  if (parsed.error) { alert(parsed.error); return; }
  const unit = await unitForNewPn(pn);
  if (unit === null) return;
  if (await updateLine('add', { hu, part_number: pn, quantity: qty, unit })) {
    document.getElementById('addHu').value = '';
    document.getElementById('addPn').value = '';
    document.getElementById('addQty').value = '';
  }
}

// '' when the part number is in the stock file (its unit is used); the unit typed
// by Control for a part number that is not; null if Control cancelled.
async function unitForNewPn(pn) {
  try {
    const data = await apiPost('/api/entry/lookup_pn.php', { part_number: pn });
    if (data.unit) return '';
  } catch (e) { return ''; } // let the server answer
  const u = prompt(`Part Number "${pn}" is not in the stock file.\nUnit (PCS, KG, M, L, ROLLS…):`, 'PCS');
  return u === null ? null : u.trim().toUpperCase();
}

async function updateLine(action, payload) {
  try {
    const data = await apiPost('/api/control/update_line.php', Object.assign({ address_code: currentAddress, action }, payload));
    renderLines(data.lines, data.summary);
    return true;
  } catch (e) {
    alert(e.message);
    return false;
  }
}

async function validateAddress() {
  const observations = document.getElementById('observations').value.trim();
  try {
    const res = await apiPost('/api/control/validate.php', { address_code: currentAddress, observations });
    alert(res.remaining_issues > 0
      ? `Address validated with ${res.remaining_issues} confirmed/unresolved difference(s) on record.`
      : 'Address validated. All differences resolved.');
    backToQueue();
  } catch (e) {
    alert(e.message);
  }
}
