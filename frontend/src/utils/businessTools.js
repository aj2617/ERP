/**
 * Shared Business Tools for Bengal Timber & Furniture Ltd.
 * - BDT (৳) Currency Formatting
 * - Excel-Compatible CSV Export
 * - 1-Click Printable Invoices, Purchase Orders & Delivery Challans (PDF)
 */

export const formatBDT = (amount) => {
  const num = Number(amount || 0);
  return `৳${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export const exportToCSV = (filename, headers, rows) => {
  const escapeCell = (val) => {
    const str = String(val ?? '').replace(/"/g, '""');
    return `"${str}"`;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ].join('\r\n');

  // UTF-8 BOM ensures Excel opens Bengali / ৳ characters cleanly
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${filename}_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const printDocument = ({
  docType,
  docNumber,
  date,
  partyLabel,
  partyName,
  partyMeta = '',
  status = '',
  items = [],
  totalAmount = null,
  paidAmount = null,
  notes = '',
}) => {
  const printWin = window.open('', '_blank', 'width=900,height=720');
  if (!printWin) return;

  const hasPricing = totalAmount !== null && totalAmount !== undefined;
  const rowsHtml = items
    .map(
      (item, idx) => `
      <tr>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:center;">${idx + 1}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${item.sku || '—'}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:600;">${item.name}</td>
        <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${Number(item.qty).toLocaleString()}</td>
        ${
          hasPricing
            ? `<td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;">${formatBDT(item.unitPrice)}</td>
               <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-family:monospace;font-weight:600;">${formatBDT(item.subtotal)}</td>`
            : ''
        }
      </tr>`
    )
    .join('');

  const balanceDue = hasPricing && paidAmount !== null ? Number(totalAmount) - Number(paidAmount) : null;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${docType} - ${docNumber}</title>
  <style>
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 32px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1e293b; padding-bottom: 16px; margin-bottom: 24px; }
    .brand h1 { margin: 0; font-size: 20px; color: #1e3a8a; }
    .brand p { margin: 3px 0 0; font-size: 12px; color: #475569; }
    .doc-meta { text-align: right; }
    .doc-meta h2 { margin: 0; font-size: 18px; text-transform: uppercase; letter-spacing: 0.5px; color: #0f172a; }
    .doc-meta p { margin: 3px 0 0; font-size: 12px; color: #475569; }
    .party-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; margin-bottom: 20px; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12.5px; }
    th { background: #f1f5f9; color: #334155; text-align: left; padding: 9px 10px; border-bottom: 2px solid #cbd5e1; font-size: 11px; text-transform: uppercase; }
    .totals { width: 280px; margin-left: auto; font-size: 13px; }
    .totals-row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px solid #e2e8f0; }
    .totals-row.grand { font-weight: 700; font-size: 15px; border-bottom: 2px solid #0f172a; color: #1e3a8a; }
    .signatures { display: flex; justify-content: space-between; margin-top: 64px; padding-top: 12px; }
    .sig-box { width: 200px; text-align: center; border-top: 1px solid #64748b; padding-top: 6px; font-size: 12px; color: #475569; }
    @media print { body { padding: 16px; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <h1>Bengal Timber & Furniture Ltd.</h1>
      <p>Savar Timber Factory & Tongi Gazipur Showroom, Bangladesh</p>
      <p>Tel: +880-1711-000101 • Email: info@bengalfurniture.com.bd</p>
    </div>
    <div class="doc-meta">
      <h2>${docType}</h2>
      <p><strong>No:</strong> ${docNumber}</p>
      <p><strong>Date:</strong> ${date || new Date().toLocaleDateString()}</p>
      ${status ? `<p><strong>Status:</strong> ${status}</p>` : ''}
    </div>
  </div>

  <div class="party-box">
    <div style="font-size:11px;color:#64748b;text-transform:uppercase;font-weight:700;margin-bottom:4px;">${partyLabel}</div>
    <div style="font-weight:700;font-size:14px;">${partyName || '—'}</div>
    ${partyMeta ? `<div style="color:#475569;margin-top:2px;">${partyMeta}</div>` : ''}
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:40px;text-align:center;">#</th>
        <th style="width:120px;">SKU</th>
        <th>Item Description</th>
        <th style="width:80px;text-align:right;">Qty</th>
        ${
          hasPricing
            ? `<th style="width:110px;text-align:right;">Unit Price</th>
               <th style="width:120px;text-align:right;">Subtotal</th>`
            : ''
        }
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || `<tr><td colspan="${hasPricing ? 6 : 4}" style="padding:16px;text-align:center;color:#64748b;">No line items</td></tr>`}
    </tbody>
  </table>

  ${
    hasPricing
      ? `<div class="totals">
          <div class="totals-row grand"><span>Total Amount</span><span>${formatBDT(totalAmount)}</span></div>
          ${
            paidAmount !== null
              ? `<div class="totals-row"><span>Paid Amount</span><span>${formatBDT(paidAmount)}</span></div>
                 <div class="totals-row"><span>Balance Due</span><span>${formatBDT(balanceDue)}</span></div>`
              : ''
          }
        </div>`
      : ''
  }

  ${notes ? `<p style="font-size:12px;color:#475569;margin-top:16px;"><strong>Notes:</strong> ${notes}</p>` : ''}

  <div class="signatures">
    <div class="sig-box">Prepared By</div>
    <div class="sig-box">Checked / Received By</div>
    <div class="sig-box">Authorized Signature</div>
  </div>

  <script>
    window.onload = function() { window.print(); };
  </script>
</body>
</html>`;

  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
};
