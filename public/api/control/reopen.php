<?php
require_once __DIR__ . '/../../../app/bootstrap.php';

use App\Core\Auth;
use App\Core\Database;
use App\Core\Response;
use App\Services\AddressService;
use App\Services\AuditService;

/**
 * Control / Admin take back an address:
 *  - mode "recount": back to counting (IN_PROGRESS) with a reason the counter sees;
 *    the counter corrects the lines and completes the address again.
 *  - mode "correct": a finished address (CONTROLLED / COMPLETED_OK) goes back to
 *    CONTROL_IN_PROGRESS so Control can fix the lines and validate it again.
 * Existing count lines are kept. A reason is required and goes to the audit trail.
 */

$user = Auth::requireRole('control', 'admin');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    Response::error('Method not allowed', 405);
}

$data = json_body();
require_fields($data, ['address_code', 'mode', 'reason']);
$code = trim((string)$data['address_code']);
$mode = trim((string)$data['mode']);
$reason = trim((string)$data['reason']);

if (!in_array($mode, ['recount', 'correct'], true)) {
    Response::error('Unknown mode.', 422);
}
if (mb_strlen($reason) < 3) {
    Response::error('Give a reason (what is wrong), so the counter and the audit trail know why.', 422);
}
if (mb_strlen($reason) > 500) {
    Response::error('Reason is too long (500 characters maximum).', 422);
}

$address = AddressService::findByCode($code);
if (!$address) {
    Response::error('Address not found.', 404);
}
$addressId = (int)$address['id'];
$status = $address['status'];

if ($mode === 'recount') {
    $allowed = ['COMPLETED_OK', 'COMPLETED_CONTROL_REQUIRED', 'CONTROL_IN_PROGRESS', 'CONTROLLED'];
    if (!in_array($status, $allowed, true)) {
        Response::error($status === 'IN_PROGRESS'
            ? "Address $code is still being counted — nothing to send back."
            : "Address $code has not been counted yet — nothing to send back.", 409);
    }
    // The counter who completed it gets it back in "My addresses".
    AddressService::setStatus($addressId, 'IN_PROGRESS', [
        'recount_note' => $reason,
        'recount_by' => $user['id'],
        'recount_at' => Database::now(),
        'recount_for' => $address['completed_by'],
        'completed_by' => null,
        'completed_at' => null,
        'controlled_by' => null,
        'controlled_at' => null,
    ]);
    $action = 'sent_back_for_recount';
    $newStatus = 'IN_PROGRESS';
} else {
    if (!AddressService::isFinished($address)) {
        Response::error("Address $code is not finished — it can already be corrected in Control.", 409);
    }
    AddressService::setStatus($addressId, 'CONTROL_IN_PROGRESS', [
        'controlled_by' => null,
        'controlled_at' => null,
    ]);
    $action = 'reopened_for_correction';
    $newStatus = 'CONTROL_IN_PROGRESS';
}

AuditService::log('address', $addressId, $action, $user, $address, ['status' => $newStatus], $reason);

Response::ok(['address_code' => $code, 'status' => $newStatus]);
