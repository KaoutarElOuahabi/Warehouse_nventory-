<?php
require_once __DIR__ . '/../../../app/bootstrap.php';

use App\Core\Auth;
use App\Core\Database;
use App\Core\Response;
use App\Services\AuditService;

/**
 * Full reset, admin only: removes all counts AND the uploaded stock (expected
 * stock, part master, addresses) so the app is empty and ready for a new upload.
 * Kept: users, the audit trail, and the history list of past import files
 * (all marked inactive). Requires the admin to type RESET ALL.
 */

$user = Auth::requireRole('admin');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    Response::error('Method not allowed', 405);
}

$data = json_body();
if (trim((string)($data['confirm'] ?? '')) !== 'RESET ALL') {
    Response::error('Type RESET ALL to confirm the full reset.', 422);
}

try {
    $pdo = Database::connection();
    $pdo->beginTransaction();

    $counts = [
        'physical_counts' => (int)$pdo->query('SELECT COUNT(*) c FROM physical_counts')->fetch()['c'],
        'expected_stock' => (int)$pdo->query('SELECT COUNT(*) c FROM expected_stock')->fetch()['c'],
        'addresses' => (int)$pdo->query('SELECT COUNT(*) c FROM addresses')->fetch()['c'],
        'part_numbers' => (int)$pdo->query('SELECT COUNT(*) c FROM part_master')->fetch()['c'],
    ];

    // Children first, so foreign keys never block the delete.
    $pdo->exec('DELETE FROM physical_counts');
    $pdo->exec('DELETE FROM expected_stock');
    $pdo->exec('DELETE FROM addresses');
    $pdo->exec('DELETE FROM part_master');
    $pdo->exec('UPDATE import_batches SET is_active = 0 WHERE is_active = 1');

    $pdo->commit();
} catch (\Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) {
        $pdo->rollBack();
    }
    error_log('[inventory-app] reset_all failed: ' . $e->getMessage());
    Response::error('Reset failed. No changes were saved.', 500);
}

AuditService::log('system', null, 'full_reset', $user, $counts, null,
    'Full reset by admin: counts and uploaded stock removed');

Response::ok(['removed' => $counts]);
