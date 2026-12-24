import { Boxes, CircleDot, Coins, Crown, Fuel, Layers, Users, Wheat } from 'lucide-angular';
import { ExpenseCategory, ProductType } from '../models/ledger.models';

export interface ProductStyle {
  /** Solid hex color used for charts (SVG fills, conic gradients). */
  hex: string;
  /** Light tint hex used for chart backdrops / secondary bars. */
  lightHex: string;
  /** Tailwind classes for a small pill/badge. */
  badge: string;
  /** Tailwind classes for a solid dot / bar fill. */
  dot: string;
  /** Tailwind classes for a soft tinted card. */
  card: string;
  /** Tailwind icon box background + text color classes. */
  iconBox: string;
  /** Tailwind text color class. */
  text: string;
  /** Semantic Lucide icon for the product tier. */
  icon: typeof Wheat;
}

const PRODUCT_STYLES: Record<ProductType, ProductStyle> = {
  [ProductType.RASI]: {
    hex: '#f59e0b',
    lightHex: '#fef3c7',
    badge: 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/20',
    dot: 'bg-amber-500',
    card: 'border-amber-200 bg-amber-50/60 hover:bg-amber-50',
    iconBox: 'bg-amber-100 text-amber-700',
    text: 'text-amber-700',
    icon: Wheat,
  },
  [ProductType.SANNA_MEDIUM]: {
    hex: '#0ea5e9',
    lightHex: '#e0f2fe',
    badge: 'bg-sky-50 text-sky-800 ring-1 ring-sky-600/20',
    dot: 'bg-sky-500',
    card: 'border-sky-200 bg-sky-50/60 hover:bg-sky-50',
    iconBox: 'bg-sky-100 text-sky-700',
    text: 'text-sky-700',
    icon: Layers,
  },
  [ProductType.MEDIUM]: {
    hex: '#8b5cf6',
    lightHex: '#ede9fe',
    badge: 'bg-violet-50 text-violet-800 ring-1 ring-violet-600/20',
    dot: 'bg-violet-500',
    card: 'border-violet-200 bg-violet-50/60 hover:bg-violet-50',
    iconBox: 'bg-violet-100 text-violet-700',
    text: 'text-violet-700',
    icon: Boxes,
  },
  [ProductType.BEST_RASI]: {
    hex: '#f43f5e',
    lightHex: '#ffe4e6',
    badge: 'bg-rose-50 text-rose-800 ring-1 ring-rose-600/20',
    dot: 'bg-rose-500',
    card: 'border-rose-200 bg-rose-50/60 hover:bg-rose-50',
    iconBox: 'bg-rose-100 text-rose-700',
    text: 'text-rose-700',
    icon: Crown,
  },
  [ProductType.GOLI]: {
    hex: '#14b8a6',
    lightHex: '#ccfbf1',
    badge: 'bg-teal-50 text-teal-800 ring-1 ring-teal-600/20',
    dot: 'bg-teal-500',
    card: 'border-teal-200 bg-teal-50/60 hover:bg-teal-50',
    iconBox: 'bg-teal-100 text-teal-700',
    text: 'text-teal-700',
    icon: CircleDot,
  },
};

export interface ExpenseStyle {
  hex: string;
  label: string;
  badge: string;
  iconBox: string;
  bar: string;
  icon: typeof Fuel;
}

const EXPENSE_STYLES: Record<ExpenseCategory, ExpenseStyle> = {
  [ExpenseCategory.PETROL]: {
    hex: '#f97316',
    label: 'Petrol',
    badge: 'bg-orange-50 text-orange-800 ring-1 ring-orange-600/20',
    iconBox: 'bg-orange-100 text-orange-700',
    bar: 'bg-orange-500',
    icon: Fuel,
  },
  [ExpenseCategory.LABOUR]: {
    hex: '#0ea5e9',
    label: 'Labour',
    badge: 'bg-sky-50 text-sky-800 ring-1 ring-sky-600/20',
    iconBox: 'bg-sky-100 text-sky-700',
    bar: 'bg-sky-500',
    icon: Users,
  },
  [ExpenseCategory.MISCELLANEOUS]: {
    hex: '#8b5cf6',
    label: 'Miscellaneous',
    badge: 'bg-violet-50 text-violet-800 ring-1 ring-violet-600/20',
    iconBox: 'bg-violet-100 text-violet-700',
    bar: 'bg-violet-500',
    icon: Coins,
  },
};

export function productStyle(productType: ProductType | string): ProductStyle {
  return PRODUCT_STYLES[productType as ProductType] ?? PRODUCT_STYLES[ProductType.RASI];
}

export function expenseStyle(category: ExpenseCategory): ExpenseStyle {
  return EXPENSE_STYLES[category] ?? EXPENSE_STYLES[ExpenseCategory.MISCELLANEOUS];
}
