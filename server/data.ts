import type { DemoOrder, PolicyChunk, ProductItem } from '../src/types.ts';

export const DEMO_PRODUCTS: ProductItem[] = [
  {
    sku: 'EAR-BT-101',
    name_en: 'SoundPeak Wireless Earbuds',
    name_bn: 'সাউন্ডপিক ওয়্যারলেস ইয়ারবাডস',
    category: 'Audio',
    description_en: 'Bluetooth 5.3 earbuds with ENC mic, 28-hour total battery, and USB-C fast charge.',
    description_bn: 'ব্লুটুথ ৫.৩, নয়েজ ক্যান্সেলিং মাইক, ২৮ ঘণ্টা ব্যাটারি ব্যাকআপ এবং টাইপ-সি ফাস্ট চার্জিং।',
    price_bdt: 1850,
    stock_qty: 24,
  },
  {
    sku: 'PWR-20K-204',
    name_en: 'VoltCore 20000mAh Power Bank',
    name_bn: 'ভোল্টকোর ২০০০০ এমএএইচ পাওয়ার ব্যাংক',
    category: 'Power',
    description_en: '22.5W fast charging dual-port USB-C/USB-A power bank with LED charge indicator.',
    description_bn: '২২.৫ ওয়াট ফাস্ট চার্জিং ডুয়াল পোর্ট পাওয়ার ব্যাংক এবং এলইডি চার্জ ডিসপ্লে।',
    price_bdt: 2150,
    stock_qty: 16,
  },
  {
    sku: 'KBD-MEC-309',
    name_en: 'KeyCraft Compact Mechanical Keyboard',
    name_bn: 'কীক্রাফট কম্প্যাক্ট মেকানিক্যাল কীবোর্ড',
    category: 'Accessories',
    description_en: '75% tactile brown switch keyboard with detachable braided USB-C cable and white backlight.',
    description_bn: '৭৫% ব্রাউন সুইচ মেকানিক্যাল কীবোর্ড, ডিটাচেবল টাইপ-সি ক্যাবল এবং সাদা ব্যাকলাইট।',
    price_bdt: 3490,
    stock_qty: 9,
  },
  {
    sku: 'BAG-LAP-412',
    name_en: 'UrbanWeave Water-Resistant Laptop Backpack',
    name_bn: 'আরবানউইভ ওয়াটার-রেজিস্ট্যান্ট ল্যাপটপ ব্যাকপ্যাক',
    category: 'Bags',
    description_en: 'Fits up to 15.6-inch laptops, hidden pocket, padded back panel, charcoal gray.',
    description_bn: '১৫.৬ ইঞ্চি ল্যাপটপ সাপোর্ট, হিডেন পকেট এবং আরামদায়ক প্যাডেড ব্যাক প্যানেল।',
    price_bdt: 2400,
    stock_qty: 18,
  },
  {
    sku: 'CHG-GAN-518',
    name_en: 'SwiftCharge 65W GaN Charger',
    name_bn: 'সুইফটচার্জ ৬৫ ওয়াট জিএএন চার্জার',
    category: 'Power',
    description_en: 'Three-port GaN wall adapter compatible with laptops, tablets, and phones (EU/UK plug).',
    description_bn: 'ল্যাপটপ, ট্যাবলেট ও ফোনের জন্য ৩-পোর্ট ৬৫ ওয়াট জিএএন ফাস্ট চার্জার।',
    price_bdt: 2890,
    stock_qty: 12,
  },
  {
    sku: 'LMP-DSK-622',
    name_en: 'LumenDesk Rechargeable Study Lamp',
    name_bn: 'লুমেনডেস্ক রিচার্জেবল স্টাডি ল্যাম্প',
    category: 'Home',
    description_en: 'Eye-care LED desk lamp with 3 color temperatures, touch dimming, and 6-hour battery backup.',
    description_bn: '৩টি কালার মোড, টাচ ডিমিং এবং ৬ ঘণ্টা ব্যাটারি ব্যাকআপসহ চোখের আরামদায়ক স্টাডি ল্যাম্প।',
    price_bdt: 1290,
    stock_qty: 31,
  },
];

export const DEMO_POLICIES: PolicyChunk[] = [
  {
    source_filename: 'refund_policy.md',
    doc_language: 'en',
    chunk_index: 0,
    heading: '7-Day Return & Refund Window',
    content:
      'Customers may request a return or full refund within 7 days of delivery for unopened, unused items in original sealed packaging with the invoice attached. Return shipping fees are waived if the wrong SKU or a defective unit was sent.',
  },
  {
    source_filename: 'refund_policy.md',
    doc_language: 'en',
    chunk_index: 1,
    heading: 'Refund Processing & Damaged Items',
    content:
      'Approved refunds are issued to bKash, Nagad, or the original card within 3 to 5 business days after warehouse inspection. Damaged-on-arrival claims and refund disputes are always handed over to a human support specialist.',
  },
  {
    source_filename: 'delivery_bn.txt',
    doc_language: 'bn',
    chunk_index: 0,
    heading: 'ঢাকা ও সারা দেশে ডেলিভারি চার্জ',
    content:
      'ঢাকার ভিতরে ডেলিভারি চার্জ ৬০ টাকা এবং সময় ২৪ ঘণ্টা। ঢাকার বাইরে সারা দেশে ডেলিভারি চার্জ ১২০ টাকা এবং সময় ২ থেকে ৩ কার্যদিবস।',
  },
  {
    source_filename: 'delivery_bn.txt',
    doc_language: 'bn',
    chunk_index: 1,
    heading: 'ক্যাশ অন ডেলিভারি (COD)',
    content:
      'সারা বাংলাদেশে ক্যাশ অন ডেলিভারি (COD) সুবিধা চালু আছে। পার্সেল রিসিভ করার সময় ডেলিভারি ম্যানের সামনে পণ্য চেক করে মূল্য পরিশোধ করতে পারবেন।',
  },
  {
    source_filename: 'warranty_faq.md',
    doc_language: 'mixed',
    chunk_index: 0,
    heading: 'Warranty Coverage (ওয়ারেন্টি নীতিমালা)',
    content:
      'Electronics carry a 6-month official replacement warranty for manufacturing defects (অফিসিয়াল ৬ মাসের রিপ্লেসমেন্ট ওয়ারেন্টি). Physical damage, water exposure, and burnt adapters from unstable voltage are excluded.',
  },
  {
    source_filename: 'warranty_faq.md',
    doc_language: 'mixed',
    chunk_index: 1,
    heading: 'Exchange & Claim Steps',
    content:
      'To claim warranty or exchange, keep your order invoice and contact support with your ORD number. Verified claims are exchanged within 5 working days (যাচাইকৃত ক্লেইম ৫ কার্যদিবসের মধ্যে পরিবর্তন করা হয়).',
  },
];

// Clearly synthetic dev-only orders for interactive guardrail testing
export const DEMO_ORDERS: DemoOrder[] = [
  {
    order_id: 'ORD-1001',
    channel_user_id: 'demo-user-1',
    customer_phone: '01711000111',
    customer_phone_normalized: '8801711000111',
    customer_name: 'Nadia Rahman',
    status: 'shipped',
    total_bdt: 1910,
    items_summary: [{ sku: 'EAR-BT-101', name: 'SoundPeak Wireless Earbuds', qty: 1, unit_price_bdt: 1850 }],
    tracking_note: 'Pathao Courier — arrived at Dhaka Dhanmondi hub',
    expected_delivery_date: '2026-12-23',
  },
  {
    order_id: 'ORD-1002',
    channel_user_id: 'demo-user-1',
    customer_phone: '01711000111',
    customer_phone_normalized: '8801711000111',
    customer_name: 'Nadia Rahman',
    status: 'confirmed',
    total_bdt: 3610,
    items_summary: [{ sku: 'KBD-MEC-309', name: 'KeyCraft Compact Mechanical Keyboard', qty: 1, unit_price_bdt: 3490 }],
    tracking_note: 'Packing scheduled for evening dispatch',
    expected_delivery_date: '2026-12-25',
  },
  {
    order_id: 'ORD-2048',
    channel_user_id: 'demo-user-2',
    customer_phone: '01822000222',
    customer_phone_normalized: '8801822000222',
    customer_name: 'Tanvir Ahmed',
    status: 'delivered',
    total_bdt: 2210,
    items_summary: [{ sku: 'PWR-20K-204', name: 'VoltCore 20000mAh Power Bank', qty: 1, unit_price_bdt: 2150 }],
    tracking_note: 'Delivered and signed at Banani Road 11',
    expected_delivery_date: '2026-12-20',
  },
];
