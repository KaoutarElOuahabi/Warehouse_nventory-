<?php
require_once __DIR__ . '/../app/bootstrap.php';
use App\Core\Auth;
$user = Auth::requireRole('entry', 'control', 'admin');
if (php_sapi_name() !== 'cli') { /* still render for control/admin who may want to test entry too */ }
?>
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<title>Data Entry — Warehouse Inventory</title>
<link rel="stylesheet" href="/assets/css/app.css?v=<?= filemtime(__DIR__ . '/assets/css/app.css') ?>">
</head>
<body>
<div class="topbar">
  <div>
    <div class="title" id="homeTitle" style="cursor:pointer">📦 Inventory Warehouse</div>
    <div class="user"><?= htmlspecialchars($user['full_name']) ?> · Data Entry</div>
  </div>
  <div style="display:flex;gap:6px">
    <button class="logout" id="homeBtn" style="display:none;color:var(--text);border-color:var(--blue)">🏠 Addresses</button>
    <button class="logout" onclick="doLogout()">Log out</button>
  </div>
</div>

<div class="container" id="app">

  <!-- STEP 1: Address -->
  <div class="card" id="addressCard">
    <label class="mt-0">ADDRESS</label>
    <div class="scan-row">
      <input type="text" id="addressInput" placeholder="Type or scan the address" autocomplete="off">
      <button class="btn-secondary" id="scanAddressBtn">📷 Scan</button>
    </div>
    <div id="addressSuggestions"></div>
    <button class="btn-primary btn-block" id="setAddressBtn">Start / Continue</button>
    <div id="addressMsg" class="hint"></div>
  </div>

  <div class="card" id="myAddressesCard" style="display:none">
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px">
      <label class="mt-0" style="margin:0">MY ADDRESSES TODAY</label>
      <span id="myAddressesSummary" class="hint mt-0"></span>
    </div>
    <input type="text" id="myAddressesFilter" placeholder="Filter my addresses" autocomplete="off" style="display:none;margin-top:10px">
    <div id="myAddressesList" style="margin-top:10px"></div>
  </div>

  <!-- STEP 2: HU + PN + Qty (hidden until address set) -->
  <div id="entryCard" style="display:none">
    <div class="card">
      <div class="hint mt-0">ADDRESS</div>
      <div class="readonly-field" id="currentAddress" style="font-size:1.3rem"></div>
      <button class="btn-secondary btn-block" style="margin-top:10px" id="backToListBtn">← BACK TO ADDRESS LIST</button>
      <div id="addressStatusNote"></div>
    </div>

    <div class="card">
      <label class="mt-0">HANDLING UNIT</label>
      <div class="scan-row">
        <input type="text" id="huInput" placeholder="10 digits, e.g. 0300747733" inputmode="numeric" autocomplete="off">
        <button class="btn-secondary" id="scanHuBtn">📷 Scan</button>
      </div>
      <div id="huMsg" class="hint"></div>

      <div class="checkbox-row">
        <input type="checkbox" id="huNotAvailable">
        <label for="huNotAvailable">HU NOT AVAILABLE</label>
      </div>

      <label id="pnLabel">PART NUMBER</label>
      <div id="pnAutoField" class="readonly-field empty">—</div>
      <div class="scan-row" id="pnManualField" style="display:none;position:relative">
        <input type="text" id="pnInput" placeholder="Scan or search Part Number" autocomplete="off">
      </div>
      <div id="pnSuggestions"></div>
      <div id="pnMsg" class="hint hint-err"></div>

      <label>UNIT</label>
      <div class="readonly-field empty" id="unitField">—</div>
      <select id="unitSelect" style="display:none"></select>

      <div class="checkbox-row">
        <input type="checkbox" id="palletMode">
        <label for="palletMode">PALLET: several identical HUs</label>
      </div>
      <div id="palletBox" style="display:none">
        <label class="mt-0">NUMBER OF HUs ON THE PALLET *</label>
        <input type="text" id="palletHusInput" placeholder="e.g. 41" inputmode="numeric" autocomplete="off">
        <div class="hint">Scan one HU above, then count the HUs (bags, boxes…) with the same part number and the same quantity each.</div>
      </div>

      <label id="qtyLabel">QUANTITY *</label>
      <input type="text" id="quantityInput" placeholder="e.g. 12 or 2,5" inputmode="decimal" autocomplete="off">
      <div id="qtyPreview" class="hint"></div>

      <div id="entryBanner"></div>

      <button class="btn-primary btn-block" id="confirmBtn" style="margin-top:18px">CONFIRM</button>
    </div>

    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <span>Lines recorded at this address:</span>
        <strong id="huCount" style="font-size:1.3rem">0</strong>
      </div>
      <div id="recordedList" style="margin-top:12px"></div>
      <button class="btn-success btn-block" id="completeBtn" style="margin-top:14px">COMPLETE ADDRESS</button>
    </div>
  </div>

</div>

<div id="cameraModal" class="modal-backdrop" style="display:none">
  <div class="modal">
    <h3 class="mt-0" id="cameraTitle">Scan</h3>
    <div id="camera-wrap"><div id="qr-reader" style="width:100%"></div></div>
    <button class="btn-secondary btn-block" style="margin-top:12px" onclick="closeCamera()">Cancel</button>
  </div>
</div>

<script src="/assets/vendor/html5-qrcode/html5-qrcode.min.js"></script>
<script src="/assets/js/common.js?v=<?= filemtime(__DIR__ . '/assets/js/common.js') ?>"></script>
<script src="/assets/js/entry.js?v=<?= filemtime(__DIR__ . '/assets/js/entry.js') ?>"></script>
</body>
</html>
