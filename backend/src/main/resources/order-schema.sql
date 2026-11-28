-- Hibernate creates enum checks, but ddl-auto=update does not extend existing ones.
DO $order_schema$
BEGIN
    PERFORM pg_advisory_xact_lock(102982417);

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'customer_orders'::regclass
          AND conname = 'customer_orders_status_check'
          AND pg_get_constraintdef(oid) LIKE '%PENDING_PAYMENT%'
    ) THEN
        ALTER TABLE customer_orders DROP CONSTRAINT IF EXISTS customer_orders_status_check;
        ALTER TABLE customer_orders ADD CONSTRAINT customer_orders_status_check
            CHECK (status IN ('PENDING_PAYMENT', 'PLACED', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'customer_orders'::regclass
          AND conname = 'customer_orders_payment_method_check'
          AND pg_get_constraintdef(oid) LIKE '%CARD_SIMULATION%'
          AND pg_get_constraintdef(oid) LIKE '%UPI_SIMULATION%'
          AND pg_get_constraintdef(oid) LIKE '%QR_SIMULATION%'
    ) THEN
        ALTER TABLE customer_orders DROP CONSTRAINT IF EXISTS customer_orders_payment_method_check;
        ALTER TABLE customer_orders ADD CONSTRAINT customer_orders_payment_method_check
            CHECK (payment_method IN ('CASH_ON_DELIVERY', 'ONLINE_SIMULATION', 'RAZORPAY_TEST',
                'CARD_SIMULATION', 'UPI_SIMULATION', 'QR_SIMULATION'));
    END IF;
END
$order_schema$;
^^^
