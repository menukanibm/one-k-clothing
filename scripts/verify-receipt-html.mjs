import { buildReceiptDocumentHtml } from '../lib/printReceipt.js';

const sample = {
  OrderID: 42,
  OrderDate: '2026-12-23T14:30:00Z',
  OrderType: 'In-Store',
  CashierName: 'Kasun <script>alert(1)</script>',
  CustomerName: 'Nimal & Sons "VIP"',
  PaymentMethod: 'Cash',
  SubTotal: 25000,
  Discount: 500,
  TotalAmount: 24500,
  CashTendered: 25000,
  items: Array.from({ length: 14 }, (_, i) => ({
    OrderItemID: i + 1,
    ProductName: `Very Long Bangkok Imported Oversized Linen Resort Shirt With Pocket Detail #${i + 1}`,
    Size: 'XL',
    Color: 'Terracotta',
    SKU: `OK-LONG-${i}`,
    Quantity: 2,
    UnitPrice: 1250,
  })),
};

const html = buildReceiptDocumentHtml(
  sample,
  { Address: 'No. 42, Colombo Rd, Kurunegala', Phone: '+94 37 222 0000' },
  240
);

const checks = [
  ['No raw <script>', !html.includes('<script>')],
  ['Escaped &lt;script&gt;', html.includes('&lt;script&gt;')],
  ['Escaped &amp; and &quot;', html.includes('Nimal &amp; Sons &quot;VIP&quot;')],
  ['Exact @page 80mm 240mm', html.includes('@page { size: 80mm 240mm; margin: 0; }')],
  ['No old K One / One K / K-One name', !/\bK[\s-]One\b|\bOne\s+K\b|K\s+ONE\s+CLOTHING/i.test(html)],
  ['Contains ONE-K header', html.includes('<div class="brand">ONE-K</div>')],
  ['Contains all 14 items', html.includes('#14')],
];

let failed = false;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
