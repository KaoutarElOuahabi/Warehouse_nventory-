<?php
require_once __DIR__ . '/../../../app/bootstrap.php';

use App\Core\Auth;
use App\Core\Response;
use App\Services\AddressService;
use App\Services\ComparisonService;

Auth::requireRole('control', 'admin');

$addresses = AddressService::controlQueue();
$out = [];
foreach ($addresses as $addr) {
    $cmp = ComparisonService::compareAddress((int)$addr['id']);
    $out[] = [
        'code' => $addr['code'],
        'status' => $addr['status'],
        'issue_label' => ComparisonService::issueLabel($cmp),
        'issues' => $cmp['summary']['issues'],
        'updated_at' => $addr['updated_at'],
    ];
}

// Sent back to counting and not completed again yet (shown so Control can follow up).
$recount = [];
$stmt = \App\Core\Database::connection()->query(
    "SELECT code, recount_note, recount_at FROM addresses
     WHERE status = 'IN_PROGRESS' AND recount_note IS NOT NULL ORDER BY recount_at ASC"
);
foreach ($stmt->fetchAll() as $r) {
    $recount[] = ['code' => $r['code'], 'note' => $r['recount_note'], 'at' => $r['recount_at']];
}

Response::ok(['count' => count($out), 'addresses' => $out, 'recount' => $recount]);
