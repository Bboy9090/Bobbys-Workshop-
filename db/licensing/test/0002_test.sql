-- Run only on a disposable PostgreSQL database after 0001 and 0002.
-- All inserted test data are rolled back. No live entitlement or customer data.
\set ON_ERROR_STOP on
BEGIN;
DO $$
DECLARE
  first_user UUID;
  second_user UUID;
  first_instance UUID := gen_random_uuid();
BEGIN
  INSERT INTO users(email, license_key_lookup)
    VALUES ('fixture-a@example.invalid', repeat('a',64)) RETURNING user_id INTO first_user;
  INSERT INTO users(email, license_key_lookup)
    VALUES ('fixture-b@example.invalid', repeat('b',64)) RETURNING user_id INTO second_user;
  INSERT INTO commercial_provider_seats(user_id,provider_store_id,provider_license_id,
    provider_order_id,provider_instance_id,installation_id)
    VALUES(first_user,10,20,30,first_instance,repeat('1',32));
  BEGIN
    INSERT INTO commercial_provider_seats(user_id,provider_store_id,provider_license_id,
      provider_order_id,provider_instance_id,installation_id)
      VALUES(second_user,10,20,30,first_instance,repeat('2',32));
    RAISE EXCEPTION 'provider seat could be reassigned';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO commercial_provider_seats(user_id,provider_store_id,provider_license_id,
      provider_order_id,provider_instance_id,installation_id)
      VALUES(first_user,10,20,30,gen_random_uuid(),repeat('1',32));
    RAISE EXCEPTION 'duplicate installation could claim another seat';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  IF has_table_privilege('bbw_app','commercial_provider_seats','UPDATE')
     OR has_table_privilege('bbw_app','commercial_provider_seats','DELETE')
     OR has_table_privilege('bbw_app','commercial_provider_seats','TRUNCATE') THEN
    RAISE EXCEPTION 'application can mutate existing provider bindings';
  END IF;
END $$;
ROLLBACK;
