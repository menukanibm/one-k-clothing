'use client';

import { formatDateTime, formatLKR } from '@/lib/format';
import { printThermalReceipt } from '@/lib/printReceipt';

export function ThermalReceipt({ receipt, store = {} }) {
  if (!receipt) return null;

  const storeAddress = store.Address || 'Kurunegala, Sri Lanka';
  const storePhone = store.Phone || '';
  const footerNote =
    store.ReceiptFooter || 'Thank you for shopping at ONE-K! Imported from Bangkok.';

  return (
    <div
      id="thermal-receipt"
      className="mx-auto w-full max-w-[302px] rounded-md border border-dashed border-neutral-400 bg-white p-4 font-mono text-[11px] leading-snug text-black"
    >
      <div className="text-center">
        <div className="text-lg font-bold tracking-[0.22em]">ONE-K</div>
        <div className="mt-0.5 text-[10px] break-words">{storeAddress}</div>
        {storePhone && <div className="text-[10px]">Tel: {storePhone}</div>}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      <div className="space-y-0.5 text-[10px]">
        <div className="flex justify-between gap-2">
          <span>Invoice #:</span>
          <span className="font-bold text-right">
            OK-{String(receipt.OrderID).padStart(5, '0')}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Date:</span>
          <span className="text-right">{formatDateTime(receipt.OrderDate)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Type:</span>
          <span className="text-right">{receipt.OrderType}</span>
        </div>
        {receipt.CashierName && (
          <div className="flex justify-between gap-2">
            <span>Cashier:</span>
            <span className="text-right break-words">{receipt.CashierName}</span>
          </div>
        )}
        {receipt.CustomerName && (
          <div className="flex justify-between gap-2">
            <span>Customer:</span>
            <span className="text-right break-words">{receipt.CustomerName}</span>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <span>Payment:</span>
          <span className="text-right">{receipt.PaymentMethod}</span>
        </div>
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      <div className="space-y-1.5">
        <div className="flex justify-between text-[10px] font-bold">
          <span>ITEM</span>
          <span>AMOUNT</span>
        </div>
        {(receipt.items || []).map((item, idx) => {
          const lineTotal = Number(item.Quantity) * Number(item.UnitPrice);
          return (
            <div key={item.OrderItemID || idx} className="space-y-0.5">
              <div className="font-semibold break-words">
                {item.ProductName}
                {(item.Size || item.Color) && (
                  <span className="font-normal">
                    {' '}
                    ({[item.Size, item.Color].filter(Boolean).join('/')})
                  </span>
                )}
              </div>
              <div className="flex items-start justify-between gap-2 text-[10px]">
                <span className="min-w-0 flex-1 break-words">
                  {item.Quantity} x {formatLKR(item.UnitPrice)}
                  {item.SKU ? ` [${item.SKU}]` : ''}
                </span>
                <span className="shrink-0 whitespace-nowrap text-right tabular-nums">
                  {formatLKR(lineTotal)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      <div className="space-y-0.5 text-[11px]">
        <div className="flex justify-between gap-2">
          <span>Subtotal</span>
          <span className="whitespace-nowrap text-right tabular-nums">
            {formatLKR(receipt.SubTotal)}
          </span>
        </div>
        {Number(receipt.Discount) > 0 && (
          <div className="flex justify-between gap-2">
            <span>Discount</span>
            <span className="whitespace-nowrap text-right tabular-nums">
              -{formatLKR(receipt.Discount)}
            </span>
          </div>
        )}
        <div className="flex justify-between gap-2 border-t border-black pt-1 text-xs font-bold">
          <span>TOTAL</span>
          <span className="whitespace-nowrap text-right tabular-nums">
            {formatLKR(receipt.TotalAmount)}
          </span>
        </div>
        {receipt.PaymentMethod === 'Cash' && Number(receipt.CashTendered) > 0 && (
          <>
            <div className="flex justify-between gap-2 pt-0.5 text-[10px]">
              <span>Cash Tendered</span>
              <span className="whitespace-nowrap text-right tabular-nums">
                {formatLKR(receipt.CashTendered)}
              </span>
            </div>
            <div className="flex justify-between gap-2 text-[10px] font-semibold">
              <span>Change</span>
              <span className="whitespace-nowrap text-right tabular-nums">
                {formatLKR(
                  Math.max(
                    0,
                    Number(receipt.CashTendered) - Number(receipt.TotalAmount)
                  )
                )}
              </span>
            </div>
          </>
        )}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      <div className="text-center text-[10px] leading-snug break-words">
        <p>{footerNote}</p>
        <p className="mt-1">Exchanges only within 7 days (no refunds) with receipt &amp; tags.</p>
      </div>
    </div>
  );
}

export function triggerReceiptPrint(receipt, store = {}) {
  return printThermalReceipt(receipt, store);
}
