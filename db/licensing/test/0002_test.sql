-- Run only on a disposable PostgreSQL database after 0001 and 0002.
-- All inserted test data are rolled back. No live entitlement or customer data.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL ROLE bbw_app;
DO $seat_test$
DECLARE
  first_user UUID;
  second_user UUID;
  first_instance UUID := gen_random_uuid();
  first_seat UUID;
  selected_seat UUID;
  account_id UUID;
BEGIN
  INSERT INTO users(email, license_key_lookup)
    VALUES ('fixture-a@example.invalid', repeat('c',64)) RETURNING user_id INTO first_user;
  INSERT INTO users(email, license_key_lookup)
    VALUES ('fixture-b@example.invalid', repeat('d',64)) RETURNING user_id INTO second_user;

  -- The application still locks the account row. Migration 0001 permits
  -- UPDATE of available_credits, which supplies the row-lock privilege.
  SELECT user_id INTO STRICT account_id FROM users
    WHERE user_id=first_user AND license_key_lookup=repeat('c',64) FOR UPDATE;
  IF account_id IS DISTINCT FROM first_user THEN
    RAISE EXCEPTION 'account lock did not return exact linked user';
  END IF;
  INSERT INTO commercial_provider_seats(user_id,provider_store_id,provider_license_id,
    provider_order_id,provider_instance_id,installation_id)
    VALUES(first_user,10,20,30,first_instance,repeat('1',32)) RETURNING seat_id INTO first_seat;

  -- Exercise idempotent application insertion plus exact immutable seat lookup
  -- under bbw_app rather than the database owner. No UPDATE privilege is needed.
  INSERT INTO commercial_provider_seats(user_id,provider_store_id,provider_license_id,
    provider_order_id,provider_instance_id,installation_id)
    VALUES(first_user,10,20,30,first_instance,repeat('1',32)) ON CONFLICT DO NOTHING;
  SELECT seat_id INTO STRICT selected_seat FROM commercial_provider_seats
    WHERE user_id=first_user AND provider_store_id=10 AND provider_license_id=20 AND provider_order_id=30
    AND provider_instance_id=first_instance AND installation_id=repeat('1',32);
  IF selected_seat IS DISTINCT FROM first_seat THEN
    RAISE EXCEPTION 'exact existing seat lookup did not preserve immutable binding';
  END IF;
  INSERT INTO commercial_provider_seats(user_id,provider_store_id,provider_license_id,
    provider_order_id,provider_instance_id,installation_id)
    VALUES(second_user,10,20,30,first_instance,repeat('1',32)) ON CONFLICT DO NOTHING;
  IF EXISTS (SELECT seat_id FROM commercial_provider_seats
      WHERE user_id=second_user AND provider_store_id=10 AND provider_license_id=20 AND provider_order_id=30
      AND provider_instance_id=first_instance AND installation_id=repeat('1',32)) THEN
    RAISE EXCEPTION 'different user could look up the same binding as its own';
  END IF;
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
  -- Check actual mutation attempts, not only catalog grants. Each unexpected
  -- success raises a different SQLSTATE, so it cannot satisfy the denial check.
  BEGIN
    UPDATE commercial_provider_seats SET provider_order_id=31 WHERE seat_id=first_seat;
    RAISE EXCEPTION 'application could update provider binding';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    DELETE FROM commercial_provider_seats WHERE seat_id=first_seat;
    RAISE EXCEPTION 'application could delete provider binding';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    TRUNCATE commercial_provider_seats;
    RAISE EXCEPTION 'application could truncate provider bindings';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF NOT has_table_privilege('bbw_app','commercial_provider_seats','SELECT')
     OR NOT has_table_privilege('bbw_app','commercial_provider_seats','INSERT')
     OR has_table_privilege('bbw_app','commercial_provider_seats','UPDATE')
     OR has_table_privilege('bbw_app','commercial_provider_seats','DELETE')
     OR has_table_privilege('bbw_app','commercial_provider_seats','TRUNCATE') THEN
    RAISE EXCEPTION 'application can mutate existing provider bindings';
  END IF;
END;
$seat_test$;
ROLLBACK;
\echo PROVIDER_SEATS_TESTS_PASS
