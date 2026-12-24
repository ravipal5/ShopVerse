-- Existing PostgreSQL installations need the new enum value in their check constraint.
DO $account_security_schema$
BEGIN
    PERFORM pg_advisory_xact_lock(102982418);

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'account_otps'::regclass
          AND conname = 'account_otps_purpose_check'
          AND pg_get_constraintdef(oid) LIKE '%CONTACT_AUTHORIZATION%'
    ) THEN
        ALTER TABLE account_otps DROP CONSTRAINT IF EXISTS account_otps_purpose_check;
        ALTER TABLE account_otps ADD CONSTRAINT account_otps_purpose_check
            CHECK (purpose IN ('EMAIL_CHANGE', 'MOBILE_CHANGE', 'PASSWORD_RESET', 'MOBILE_LOGIN', 'CONTACT_AUTHORIZATION'));
    END IF;
END
$account_security_schema$;
^^^

CREATE TABLE IF NOT EXISTS registration_otps (
    mobile varchar(16) PRIMARY KEY,
    challenge uuid NOT NULL UNIQUE,
    code_digest varchar(64),
    remote_id text,
    full_name varchar(100) NOT NULL,
    email varchar(255) NOT NULL,
    password_hash varchar(255) NOT NULL,
    issued timestamptz NOT NULL,
    window_start timestamptz NOT NULL,
    sends integer NOT NULL,
    attempts integer NOT NULL
);
^^^
