import type { ProductItem } from '../types';
import prodAudioImg from '../assets/images/prod_audio_studio_1798879514843.jpg';
import prodPowerImg from '../assets/images/prod_power_studio_1798879516054.jpg';
import prodDeskImg from '../assets/images/prod_desk_studio_1798879516389.jpg';
import prodBagImg from '../assets/images/prod_bag_studio_1798879527489.jpg';
import prodHubImg from '../assets/images/prod_hub_studio_1798879527422.jpg';

export type PlaygroundCategory = 'All' | 'Audio' | 'Power' | 'Accessories' | 'Bags' | 'Home';
export type PlaygroundSort = 'featured' | 'price_asc' | 'price_desc' | 'stock_desc';
export type DeliveryZone = 'dhaka' | 'outside_dhaka';

export const PLAYGROUND_CATEGORIES: readonly PlaygroundCategory[] = [
  'All',
  'Audio',
  'Power',
  'Accessories',
  'Bags',
  'Home',
] as const;

export interface PlaygroundProduct extends ProductItem {
  image: string;
  variant: string;
  warranty_label: string;
  highlights: string[];
  is_playground_only?: boolean;
}

export const PLAYGROUND_PROMO_CODES: Record<string, { label: string; pctOff?: number; freeShip?: boolean }> = {
  DHAKA10: { label: '10% off subtotal', pctOff: 10 },
  FREESHIP: { label: 'Free delivery', freeShip: true },
};

const CATEGORY_IMAGE_MAP: Record<string, string> = {
  Audio: prodAudioImg,
  Power: prodPowerImg,
  Accessories: prodHubImg,
  Bags: prodBagImg,
  Home: prodDeskImg,
};

const SKU_IMAGE_OVERRIDES: Record<string, string> = {
  'KBD-MEC-309': prodDeskImg,
  'LMP-DSK-622': prodDeskImg,
  'EAR-BT-101': prodAudioImg,
  'PWR-20K-204': prodPowerImg,
  'CHG-GAN-518': prodPowerImg,
  'BAG-LAP-412': prodBagImg,
};

// Extra mock-only storefront items strictly for the strippable Playground sandbox.
export const PLAYGROUND_EXTRA_PRODUCTS: PlaygroundProduct[] = [
  {
    sku: 'HUB-USC-701',
    name_en: 'DockLine 7-in-1 USB-C Hub',
    name_bn: 'ডকলাইন ৭-ইন-১ ইউএসবি-সি হাব',
    category: 'Accessories',
    description_en: '4K HDMI, 100W PD pass-through, dual USB 3.0, and SD/microSD card readers in anodized aluminum.',
    description_bn: '৪কে এইচডিএমআই, ১০০ ওয়াট পিডি চার্জিং এবং এসডি কার্ড রিডারসহ অ্যালুমিনিয়াম হাব।',
    price_bdt: 2290,
    stock_qty: 19,
    image: prodHubImg,
    variant: 'Space Gray',
    warranty_label: '6-month replacement',
    highlights: ['4K 60Hz HDMI', '100W PD pass-through', 'Braided cable'],
    is_playground_only: true,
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
    image: prodHubImg,
    variant: 'Matte Black',
    warranty_label: '6-month replacement',
    highlights: ['Silent buttons', 'Dual BT + 2.4GHz', 'USB-C charging'],
    is_playground_only: true,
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
    image: prodAudioImg,
    variant: 'Obsidian',
    warranty_label: '6-month replacement',
    highlights: ['Hybrid ANC', '40-hour battery', 'Multipoint pairing'],
    is_playground_only: true,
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
    image: prodBagImg,
    variant: 'Charcoal',
    warranty_label: '7-day return window',
    highlights: ['14-inch fit', 'Water-resistant', 'Accessory pocket'],
    is_playground_only: true,
  },
];

export function buildPlaygroundCatalog(baseProducts: ProductItem[]): PlaygroundProduct[] {
  const mappedBase: PlaygroundProduct[] = baseProducts.map((item) => ({
    ...item,
    image: SKU_IMAGE_OVERRIDES[item.sku] ?? CATEGORY_IMAGE_MAP[item.category] ?? prodHubImg,
    variant: item.category === 'Bags' ? 'Charcoal' : item.category === 'Home' ? 'Brushed Silver' : 'Matte Slate',
    warranty_label: item.category === 'Bags' ? '7-day return window' : '6-month replacement',
    highlights: [item.category, `${item.stock_qty} in stock`, 'COD eligible'],
  }));

  const seenSkus = new Set(mappedBase.map((p) => p.sku));
  const extras = PLAYGROUND_EXTRA_PRODUCTS.filter((p) => !seenSkus.has(p.sku));
  return [...mappedBase, ...extras];
}
