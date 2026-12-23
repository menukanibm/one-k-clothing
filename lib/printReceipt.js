import { formatDateTime, formatLKR } from './format.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildReceiptBodyHtml(receipt, store = {}) {
  const storeAddress = store.Address || 'Kurunegala, Sri Lanka';
  const storePhone = store.Phone || '';
  const footerNote =
    store.ReceiptFooter || 'Thank you for shopping at ONE-K! Imported from Bangkok.';

  const invoiceNo = `OK-${String(receipt.OrderID ?? '').padStart(5, '0')}`;
  const items = Array.isArray(receipt.items) ? receipt.items : [];

  const metaRows = [
    ['Invoice #:', invoiceNo, true],
    ['Date:', formatDateTime(receipt.OrderDate), false],
    ['Type:', receipt.OrderType || '', false],
    ...(receipt.CashierName ? [['Cashier:', receipt.CashierName, false]] : []),
    ...(receipt.CustomerName ? [['Customer:', receipt.CustomerName, false]] : []),
    ['Payment:', receipt.PaymentMethod || '', false],
  ]
    .map(
      ([label, val, bold]) => `
      <div class="row meta-row">
        <span>${escapeHtml(label)}</span>
        <span class="val${bold ? ' bold' : ''}">${escapeHtml(val)}</span>
      </div>`
    )
    .join('');

  const itemRows = items
    .map((item) => {
      const qty = Number(item.Quantity || 0);
      const unitPrice = Number(item.UnitPrice || 0);
      const lineTotal = qty * unitPrice;
      const variantLabel = [item.Size, item.Color].filter(Boolean).join('/');
      const skuText = item.SKU ? ` [${item.SKU}]` : '';

      return `
      <div class="item">
        <div class="item-name">
          <span class="bold">${escapeHtml(item.ProductName || 'Item')}</span>${
            variantLabel ? ` <span class="normal">(${escapeHtml(variantLabel)})</span>` : ''
          }
        </div>
        <div class="row item-sub">
          <span class="item-qty">${escapeHtml(`${qty} x ${formatLKR(unitPrice)}${skuText}`)}</span>
          <span class="amt">${escapeHtml(formatLKR(lineTotal))}</span>
        </div>
      </div>`;
    })
    .join('');

  const discountRow =
    Number(receipt.Discount) > 0
      ? `
      <div class="row">
        <span>Discount</span>
        <span class="amt">-${escapeHtml(formatLKR(receipt.Discount))}</span>
      </div>`
      : '';

  const cashRows =
    receipt.PaymentMethod === 'Cash' && Number(receipt.CashTendered) > 0
      ? `
      <div class="row meta-row" style="margin-top:3px;">
        <span>Cash Tendered</span>
        <span class="amt">${escapeHtml(formatLKR(receipt.CashTendered))}</span>
      </div>
      <div class="row meta-row bold">
        <span>Change</span>
        <span class="amt">${escapeHtml(
          formatLKR(
            Math.max(0, Number(receipt.CashTendered) - Number(receipt.TotalAmount))
          )
        )}</span>
      </div>`
      : '';

  return `
    <main id="receipt-root" class="receipt">
      <header class="center">
        <div class="brand">ONE-K</div>
        <div class="meta-line">${escapeHtml(storeAddress)}</div>
        ${storePhone ? `<div class="meta-line">Tel: ${escapeHtml(storePhone)}</div>` : ''}
      </header>

      <div class="divider"></div>

      <section>${metaRows}</section>

      <div class="divider"></div>

      <section>
        <div class="row cols-head">
          <span>ITEM</span>
          <span>AMOUNT</span>
        </div>
        ${itemRows}
      </section>

      <div class="divider"></div>

      <section class="totals">
        <div class="row">
          <span>Subtotal</span>
          <span class="amt">${escapeHtml(formatLKR(receipt.SubTotal))}</span>
        </div>
        ${discountRow}
        <div class="row total-row">
          <span>TOTAL</span>
          <span class="amt">${escapeHtml(formatLKR(receipt.TotalAmount))}</span>
        </div>
        ${cashRows}
      </section>

      <div class="divider"></div>

      <footer class="center footer">
        <div>${escapeHtml(footerNote)}</div>
        <div style="margin-top:4px;">Exchanges only within 7 days (no refunds) with receipt &amp; tags.</div>
      </footer>
    </main>
  `;
}

function buildReceiptStyles(pageHeightMm = null) {
  const pageRule = pageHeightMm
    ? `@page { size: 80mm ${pageHeightMm}mm; margin: 0; }`
    : `@page { size: 80mm 297mm; margin: 0; }`;

  return `
    ${pageRule}
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 80mm;
      background: #ffffff;
      color: #000000;
      font-family: "Courier New", Courier, ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      line-height: 1.35;
    }
    .receipt {
      width: 80mm;
      padding: 4mm 4mm 5mm 4mm;
      background: #ffffff;
      color: #000000;
    }
    .center {
      text-align: center;
    }
    .brand {
      font-size: 18px;
      font-weight: 700;
      letter-spacing: 0.22em;
      margin-bottom: 2px;
    }
    .meta-line {
      font-size: 10px;
      word-break: break-word;
    }
    .divider {
      border-top: 1px dashed #000000;
      margin: 6px 0;
    }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
    }
    .meta-row {
      font-size: 10px;
      margin-bottom: 2px;
    }
    .val {
      text-align: right;
      word-break: break-word;
      max-width: 48mm;
    }
    .bold {
      font-weight: 700;
    }
    .normal {
      font-weight: 400;
    }
    .cols-head {
      font-size: 10px;
      font-weight: 700;
      margin-bottom: 4px;
    }
    .item {
      margin-bottom: 5px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .item-name {
      font-size: 11px;
      word-break: break-word;
      overflow-wrap: anywhere;
    }
    .item-sub {
      font-size: 10px;
      margin-top: 1px;
    }
    .item-qty {
      flex: 1 1 auto;
      min-width: 0;
      word-break: break-word;
    }
    .amt {
      flex: 0 0 auto;
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .totals .row {
      margin-bottom: 2px;
    }
    .total-row {
      border-top: 1px solid #000000;
      margin-top: 4px;
      padding-top: 4px;
      font-size: 12px;
      font-weight: 700;
    }
    .footer {
      font-size: 10px;
      line-height: 1.35;
      word-break: break-word;
    }
  `;
}

export function buildReceiptDocumentHtml(receipt, store = {}, pageHeightMm = null) {
  const invoiceNo = `OK-${String(receipt?.OrderID ?? '').padStart(5, '0')}`;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Receipt ${escapeHtml(invoiceNo)} - ONE-K</title>
    <style id="receipt-print-style">${buildReceiptStyles(pageHeightMm)}</style>
  </head>
  <body>${buildReceiptBodyHtml(receipt, store)}</body>
</html>`;
}

async function waitForAssets(doc) {
  if (doc.fonts && typeof doc.fonts.ready?.then === 'function') {
    try {
      await Promise.race([
        doc.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
    } catch {
      // ignore font errors
    }
  }

  const images = Array.from(doc.images || []);
  if (images.length > 0) {
    await Promise.race([
      Promise.all(
        images.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
          });
        })
      ),
      new Promise((resolve) => setTimeout(resolve, 2500)),
    ]);
  }
}

/**
 * Prints an 80 mm thermal receipt inside a hidden isolated iframe.
 * Works reliably inside modals with backdrop-blur/.no-print ancestors and avoids popup blockers.
 */
export async function printThermalReceipt(receipt, store = {}) {
  if (!receipt || typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  // Remove any leftover print iframe before creating a fresh one
  const existing = document.getElementById('onek-receipt-print-frame');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'onek-receipt-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.title = 'ONE-K Receipt Print Frame';
  Object.assign(iframe.style, {
    position: 'fixed',
    right: '100%',
    bottom: '100%',
    width: '80mm',
    height: '100px',
    border: '0',
    opacity: '0',
    pointerEvents: 'none',
    visibility: 'hidden',
  });

  document.body.appendChild(iframe);

  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 300);
  };

  try {
    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    const iframeWin = iframe.contentWindow;
    if (!iframeDoc || !iframeWin) {
      cleanup();
      return;
    }

    const html = buildReceiptDocumentHtml(receipt, store, null);

    await new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (!done) {
          done = true;
          resolve();
        }
      };
      iframe.addEventListener('load', finish, { once: true });
      iframeDoc.open();
      iframeDoc.write(html);
      iframeDoc.close();
      // Fallback in case load already fired synchronously
      setTimeout(finish, 80);
    });

    await waitForAssets(iframeDoc);

    // Measure actual receipt content height and set exact @page height in mm
    const rootEl = iframeDoc.getElementById('receipt-root') || iframeDoc.body;
    const rectHeightPx = Math.ceil(
      Math.max(rootEl?.scrollHeight || 0, rootEl?.getBoundingClientRect?.().height || 0)
    );
    // 96 CSS px = 25.4 mm; add small safety cushion so bottom line never clips or splits
    const heightMm = Math.max(60, Math.ceil((rectHeightPx * 25.4) / 96) + 6);

    const styleEl = iframeDoc.getElementById('receipt-print-style');
    if (styleEl) {
      styleEl.textContent = buildReceiptStyles(heightMm);
    }

    // Also resize iframe height so Chrome layout matches measured height cleanly
    iframe.style.height = `${heightMm}mm`;

    // Give browser one frame to apply updated @page rule
    await new Promise((resolve) =>
      iframeWin.requestAnimationFrame(() => iframeWin.requestAnimationFrame(resolve))
    );

    let cleaned = false;
    const onAfterPrint = () => {
      if (cleaned) return;
      cleaned = true;
      iframeWin.removeEventListener('afterprint', onAfterPrint);
      cleanup();
    };
    iframeWin.addEventListener('afterprint', onAfterPrint);

    iframeWin.focus();
    iframeWin.print();

    // Fallback cleanup for browsers where afterprint does not fire on hidden iframes
    setTimeout(onAfterPrint, 60000);
  } catch (err) {
    console.error('Receipt print error:', err);
    cleanup();
  }
}
