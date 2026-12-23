'use client';

import { formatDateTime, formatLKR } from '@/lib/format';

export function ThermalReceipt({ receipt, store = {} }) {
  if (!receipt) return null;

  const storeName = store.StoreName || 'ONE-K (K One Clothing)';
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
        <div className="text-base font-bold tracking-[0.2em]">ONE-K</div>
        <div className="text-[10px] font-semibold">{storeName}</div>
        <div className="mt-0.5 text-[10px]">{storeAddress}</div>
        {storePhone && <div className="text-[10px]">Tel: {storePhone}</div>}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      <div className="space-y-0.5 text-[10px]">
        <div className="flex justify-between">
          <span>Invoice #:</span>
          <span className="font-bold">OK-{String(receipt.OrderID).padStart(5, '0')}</span>
        </div>
        <div className="flex justify-between">
          <span>Date:</span>
          <span>{formatDateTime(receipt.OrderDate)}</span>
        </div>
        <div className="flex justify-between">
          <span>Type:</span>
          <span>{receipt.OrderType}</span>
        </div>
        {receipt.CashierName && (
          <div className="flex justify-between">
            <span>Cashier:</span>
            <span>{receipt.CashierName}</span>
          </div>
        )}
        {receipt.CustomerName && (
          <div className="flex justify-between">
            <span>Customer:</span>
            <span>{receipt.CustomerName}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Payment:</span>
          <span>{receipt.PaymentMethod}</span>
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
              <div className="font-semibold">
                {item.ProductName}
                {(item.Size || item.Color) && (
                  <span className="font-normal">
                    {' '}
                    ({[item.Size, item.Color].filter(Boolean).join('/')})
                  </span>
                )}
              </div>
              <div className="flex justify-between text-[10px]">
                <span>
                  {item.Quantity} x {formatLKR(item.UnitPrice)}
                  {item.SKU ? ` [${item.SKU}]` : ''}
                </span>
                <span className="tabular-nums">{formatLKR(lineTotal)}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className="my-2 border-t border-dashed border-black" />

      <div className="space-y-0.5 text-[11px]">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span className="tabular-nums">{formatLKR(receipt.SubTotal)}</span>
        </div>
        {Number(receipt.Discount) > 0 && (
          <div className="flex justify-between">
            <span>Discount</span>
            <span className="tabular-nums">-{formatLKR(receipt.Discount)}</span>
          </div>
        )}
        <div className="flex justify-between border-t border-black pt-1 text-xs font-bold">
          <span>TOTAL</span>
          <span className="tabular-nums">{formatLKR(receipt.TotalAmount)}</span>
        </div>
        {receipt.PaymentMethod === 'Cash' &&
          Number(receipt.CashTendered) > 0 && (
            <>
              <div className="flex justify-between pt-0.5 text-[10px]">
                <span>Cash Tendered</span>
                <span className="tabular-nums">
                  {formatLKR(receipt.CashTendered)}
                </span>
              </div>
              <div className="flex justify-between text-[10px] font-semibold">
                <span>Change</span>
                <span className="tabular-nums">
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

      <div className="text-center text-[10px] leading-snug">
        <p>{footerNote}</p>
        <p className="mt-1">Exchanges within 7 days with receipt & tags.</p>
      </div>
    </div>
  );
}

export function triggerReceiptPrint() {
  document.body.classList.add('printing-receipt');
  const cleanup = () => {
    document.body.classList.remove('printing-receipt');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  // fallback cleanup in case afterprint doesn't fire
  setTimeout(cleanup, 2000);
}
