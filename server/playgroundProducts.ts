import type { ProductItem } from '../src/types.ts';

/**
 * Server-side mirror of the 4 mock-only Playground storefront products in
 * src/playground/mockStoreData.ts so read-only AI answers (Ask AI / Compare)
 * return verified price, stock, and warranty facts without trusting client-sent prices.
 * Remove this file alongside src/playground/ when packaging a standalone Control Panel.
 */
export const PLAYGROUND_EXTRA_SERVER_PRODUCTS: ProductItem[] = [
  {
    sku: 'HUB-USC-701',
    name_en: 'DockLine 7-in-1 USB-C Hub',
    name_bn: 'ডকলাইন ৭-ইন-১ ইউএসবি-সি হাব',
    category: 'Accessories',
    description_en: '4K HDMI, 100W PD pass-through, dual USB 3.0, and SD/microSD card readers in anodized aluminum.',
    description_bn: '৪কে এইচডিএমআই, ১০০ ওয়াট পিডি চার্জিং এবং এসডি কার্ড রিডারসহ অ্যালুমিনিয়াম হাব।',
    price_bdt: 2290,
    stock_qty: 19,
  },
  {
    sku: 'MSE-WLS-704',
    name_en: 'GlideSilent Dual-Mode Wireless Mouse',
    name_bn: 'গ্লাইডসাইলেন্ট ডুয়াল-মোড ওয়্যারলেস মাউস',
    category: 'Accessories',
    description_en: 'Quiet tactile clicks, Bluetooth 5.1 + 2.4GHz USB receiver, USB-C rechargeable 45-day battery.',
    description_bn: 'নীরব ক্লিক, ব্লুটুথ ও ২.৪ গিগাহার্টজ ডুয়াল মোড এবং রিচার্জেবল ব্যাটারি।',
    price_bdt: 1150,
    stock_qty: 42,
  },
  {
    sku: 'EAR-NC-712',
    name_en: 'AeroQuiet ANC Over-Ear Headphones',
    name_bn: 'এরোকোয়াইট এএনসি হেডফোন',
    category: 'Audio',
    description_en: 'Hybrid active noise cancellation, memory-foam earcups, 40-hour playback, and foldable travel hinge.',
    description_bn: 'অ্যাক্টিভ নয়েজ ক্যান্সেলিং, ৪০ ঘণ্টা প্লেব্যাক এবং ফোল্ডেবল ট্রাভেল ডিজাইন।',
    price_bdt: 4290,
    stock_qty: 7,
  },
  {
    sku: 'SLV-LAP-719',
    name_en: 'UrbanWeave 14" Padded Laptop Sleeve',
    name_bn: 'আরবানউইভ ১৪" ল্যাপটপ স্লিভ',
    category: 'Bags',
    description_en: 'Water-resistant woven outer shell, microfiber lining, and front magnetic pouch for charger & mouse.',
    description_bn: 'পানি-প্রতিরোধী ফ্যাব্রিক, নরম মাইক্রোফাইবার লাইনিং এবং চার্জার পকেট।',
    price_bdt: 980,
    stock_qty: 28,
  },
];
