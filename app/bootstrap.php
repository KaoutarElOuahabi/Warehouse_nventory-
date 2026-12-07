<?php
declare(strict_types=1);

error_reporting(E_ALL);
ini_set('display_errors', '0'); // never leak PHP errors to API responses

require_once __DIR__ . '/Core/Config.php';
require_once __DIR__ . '/Core/Database.php';
require_once __DIR__ . '/Core/Auth.php';
require_once __DIR__ . '/Core/Response.php';
require_once __DIR__ . '/Services/AuditService.php';
require_once __DIR__ . '/Services/UnitService.php';
require_once __DIR__ . '/Services/StockLookupService.php';
require_once __DIR__ . '/Services/AddressService.php';
require_once __DIR__ . '/Services/ComparisonService.php';

use App\Core\Auth;
use App\Core\Response;

Auth::start();

set_exception_handler(function ($e) {
    error_log('[inventory-app] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    Response::error('An unexpected server error occurred.', 500);
});

/** Reads and decodes a JSON request body; returns [] if empty/invalid. */
function json_body(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) return [];
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function require_fields(array $data, array $fields): void
{
    foreach ($fields as $f) {
        if (!array_key_exists($f, $data) || $data[$f] === '' || $data[$f] === null) {
            Response::error("Missing required field: $f", 422);
        }
    }
}

/**
 * Handling Units: 300 + 6 digits (e.g. 300660525) or 1000 + 6 digits (e.g. 1000058164).
 * Labels/SAP may add an "H" prefix or a leading 0 (H300660525, 0300660525): those are the
 * same HU and are stored in the short form. Any other 10-digit number is also accepted,
 * so an HU missing from the SAP upload can still be counted. Mirrored in entry.js.
 */
const HU_PATTERN = '/^(300\d{6}|\d{10})$/';

function normalize_hu(string $value): string
{
    $v = strtoupper(preg_replace('/\s+/', '', $value));
    if (strpos($v, 'H') === 0) {
        $v = substr($v, 1);
    }
    if (preg_match('/^0300\d{6}$/', $v)) {
        $v = substr($v, 1);
    }
    return $v;
}

/**
 * Every way the same HU can be written (300…, 0300…, H300…, H0300…), for SQL
 * "hu IN (...)" lookups, so rows saved in any form still match.
 */
function hu_forms(string $hu): array
{
    $short = normalize_hu($hu);
    $forms = [$short, 'H' . $short];
    if (strpos($short, '300') === 0) {
        array_push($forms, '0' . $short, 'H0' . $short);
    }
    return array_values(array_unique($forms));
}

/** "?,?,?" placeholders for hu_forms(). */
function hu_placeholders(array $forms): string
{
    return implode(',', array_fill(0, count($forms), '?'));
}

function is_hu_format(string $value): bool
{
    return (bool)preg_match(HU_PATTERN, normalize_hu($value));
}

/** Returns the HU in its stored (short) form, or stops the request with a clear error. */
function validate_hu_format(string $hu): string
{
    if (!is_hu_format($hu)) {
        Response::error("\"$hu\" is not a Handling Unit. An HU has 10 digits (e.g. 0300747733 or 1000058164; also accepted: 300747733, H0300747733).", 422);
    }
    return normalize_hu($hu);
}

/**
 * Pallet count: how many identical HUs (same part number, same quantity each) one
 * count line stands for. null = a normal single-HU line. The quantity sent with
 * it is per HU; the stored quantity is per HU × pallet_hus.
 */
function read_pallet_hus(array $data): ?int
{
    $raw = $data['pallet_hus'] ?? null;
    if ($raw === null || $raw === '' || (string)$raw === '1') {
        return null;
    }
    if (!preg_match('/^\d+$/', trim((string)$raw)) || (int)$raw < 2 || (int)$raw > 9999) {
        Response::error('Number of HUs on the pallet must be a whole number from 2 to 9999.', 422);
    }
    return (int)$raw;
}

/**
 * Part number + unit for a counted line. A part number from the stock upload uses
 * its known unit. A part number that is not in the upload is still accepted (the
 * goal is to count whatever is found), with the unit the user chose.
 * @return array{part_number: string, unit: string, in_master: bool}
 */
function resolve_part(string $partNumber, string $clientUnit): array
{
    $partNumber = trim($partNumber);
    if ($partNumber === '') {
        Response::error('Part Number is required.', 422);
    }
    $master = \App\Services\StockLookupService::findPartByNumber($partNumber);
    if ($master && ($master['unit'] ?? '') !== '') {
        return ['part_number' => $master['part_number'], 'unit' => $master['unit'], 'in_master' => true];
    }
    if (strlen($partNumber) > 64) {
        Response::error('Part Number is too long.', 422);
    }
    $unit = \App\Services\UnitService::normalize($clientUnit);
    if ($unit === '' || !preg_match('/^[A-Z0-9]{1,10}$/', $unit)) {
        Response::error("Part Number \"$partNumber\" is not in the stock file: choose its unit.", 422);
    }
    return ['part_number' => $master['part_number'] ?? $partNumber, 'unit' => $unit, 'in_master' => false];
}

/** Full name of a user id ('' when none). */
function user_name($id): string
{
    if (!$id) {
        return '';
    }
    $stmt = \App\Core\Database::connection()->prepare('SELECT full_name FROM users WHERE id = ?');
    $stmt->execute([(int)$id]);
    return (string)($stmt->fetchColumn() ?: '');
}
