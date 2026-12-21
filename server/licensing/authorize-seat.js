// Trusted server orchestration; call only after authenticating the account.
// No endpoint, issuer, or provider mutation is exposed by this module.
function requireFreshProviderProof(proof) {
  const now = Math.floor(Date.now()/1000);
  if (!Number.isSafeInteger(proof?.issuedAt) || proof.issuedAt <= 0
      || !Number.isSafeInteger(proof?.expiresAt) || proof.expiresAt <= proof.issuedAt
      || now < proof.issuedAt || now - proof.issuedAt > 60 || now >= proof.expiresAt)
    throw new Error('PROVIDER_PROOF_STALE');
}

export async function authorizeExistingSeat(pool, authority, authenticatedUserId, request) {
  if (typeof authenticatedUserId !== 'string' || !authenticatedUserId.length)
    throw new Error('AUTHENTICATED_ACCOUNT_REQUIRED');
  const proof = await authority.validateSeat(request);
  requireFreshProviderProof(proof);
  const client = await pool.connect();
  let discard;
  let committed = false;
  try {
    await client.query('BEGIN');
    const account = await client.query(
      'SELECT user_id FROM users WHERE user_id = $1 AND license_key_lookup = $2 FOR UPDATE',
      [authenticatedUserId, proof.lookup]);
    if (account.rows.length !== 1) throw new Error('ACCOUNT_LICENSE_MISMATCH');
    // Same instance + installation can be authorized again; neither can be rebound.
    await client.query(`INSERT INTO commercial_provider_seats
      (user_id,provider_store_id,provider_license_id,provider_order_id,provider_instance_id,installation_id)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
      [authenticatedUserId,proof.storeId,proof.providerLicenseId,proof.orderId,proof.instanceId,proof.installationId]);
    // The seat row is immutable to bbw_app (SELECT/INSERT only). A row-locking
    // read would require UPDATE privilege and break least privilege. The unique
    // constraints and INSERT ... ON CONFLICT DO NOTHING resolve concurrent
    // binding claims before this exact match is accepted.
    const seat = await client.query(`SELECT seat_id FROM commercial_provider_seats
      WHERE user_id=$1 AND provider_store_id=$2 AND provider_license_id=$3 AND provider_order_id=$4
      AND provider_instance_id=$5 AND installation_id=$6`,
      [authenticatedUserId,proof.storeId,proof.providerLicenseId,proof.orderId,proof.instanceId,proof.installationId]);
    if (seat.rows.length !== 1) throw new Error('SEAT_BINDING_CONFLICT');
    requireFreshProviderProof(proof);
    await client.query("INSERT INTO service_audit_log (user_id,action_performed) VALUES ($1,'LICENSE_VERIFY')", [authenticatedUserId]);
    try {
      await client.query('COMMIT');
      committed = true;
    } catch (error) {
      discard = new Error('LICENSING_COMMIT_STATE_UNKNOWN');
      throw error;
    }
    // COMMIT can stall beyond the verification freshness window. The seat binding
    // may be durable, but never return stale positive claims to an issuer. A retry
    // can revalidate the existing binding with a new provider proof.
    requireFreshProviderProof(proof);
    // Internal approved claims, NOT an issued or client-verifiable lease.
    return Object.freeze({licenseId:seat.rows[0].seat_id, edition:proof.edition, features:proof.features,
      installationId:proof.installationId, nonce:proof.nonce, issuedAt:proof.issuedAt, expiresAt:proof.expiresAt});
  } catch (error) {
    if (!committed) {
      try { await client.query('ROLLBACK'); } catch { discard = new Error('LICENSING_TRANSACTION_STATE_UNKNOWN'); }
    }
    // Commit might have succeeded before a connection failure; do not claim success.
    throw error;
  } finally { client.release(discard); }
}
