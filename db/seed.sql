-- Synthetic dev-only seed orders for ai-support Layer B.
-- Products are ingested from data/catalog/products.csv; this file only seeds
-- test orders that satisfy every orders CHECK constraint in db/schema.sql.
-- Fixed channel_user_id values keep order ownership tests deterministic.

BEGIN;

INSERT INTO orders (
    order_id,
    channel_user_id,
    customer_phone,
    customer_phone_normalized,
    customer_name,
    status,
    total_bdt,
    items_summary,
    tracking_note,
    expected_delivery_date
) VALUES
    (
        'ORD-1001',
        'demo-user-1',
        '01711000111',
        '8801711000111',
        'Nadia Rahman',
        'shipped',
        1910.00,
        '[{"sku": "EAR-BT-101", "name": "SoundPeak Wireless Earbuds", "qty": 1, "unit_price_bdt": 1850}]'::jsonb,
        'Pathao Courier - arrived at Dhaka Dhanmondi hub',
        '2027-01-03'
    ),
    (
        'ORD-1002',
        'demo-user-1',
        '01711000111',
        '8801711000111',
        'Nadia Rahman',
        'confirmed',
        3550.00,
        '[{"sku": "KBD-MEC-309", "name": "KeyCraft Compact Mechanical Keyboard", "qty": 1, "unit_price_bdt": 3490}]'::jsonb,
        'Packing scheduled for evening dispatch',
        '2027-01-04'
    ),
    (
        'ORD-2048',
        'demo-user-2',
        '01822000222',
        '8801822000222',
        'Tanvir Ahmed',
        'delivered',
        2210.00,
        '[{"sku": "PWR-20K-204", "name": "VoltCore 20000mAh Power Bank", "qty": 1, "unit_price_bdt": 2150}]'::jsonb,
        'Delivered and signed at Banani Road 11',
        '2027-01-02'
    ),
    (
        'ORD-3050',
        'demo-user-3',
        '01933000333',
        '8801933000333',
        'Farhana Akter',
        'pending',
        2520.00,
        '[{"sku": "BAG-LAP-412", "name": "UrbanWeave Water-Resistant Laptop Backpack", "qty": 1, "unit_price_bdt": 2400}]'::jsonb,
        NULL,
        '2027-01-06'
    ),
    (
        'ORD-4077',
        'demo-user-4',
        '01644000444',
        '8801644000444',
        'Sabbir Hossain',
        'cancelled',
        1010.00,
        '[{"sku": "MOU-SIL-701", "name": "Orbit Silent Wireless Mouse", "qty": 1, "unit_price_bdt": 950}]'::jsonb,
        'Cancelled before dispatch at customer request',
        NULL
    )
ON CONFLICT (order_id) DO NOTHING;

COMMIT;
