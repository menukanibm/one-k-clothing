export const COLOMBO_TZ = 'Asia/Colombo';
export const COLOMBO_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function formatLKR(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 'Rs. 0.00';
  return `Rs. ${num.toLocaleString('en-LK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(num) {
  const val = Number(num);
  if (!Number.isFinite(val)) return '0';
  return val.toLocaleString('en-LK');
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-LK', {
    timeZone: COLOMBO_TZ,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatDate(value) {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-LK', {
    timeZone: COLOMBO_TZ,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  }).format(date);
}

/**
 * Returns YYYY-MM-DD string for a Date in Asia/Colombo time zone.
 */
export function getColomboDateString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: COLOMBO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/**
 * Returns UTC start/end Date objects corresponding to a Colombo calendar date.
 */
export function getColomboDayBounds(dateStr) {
  const base = dateStr || getColomboDateString();
  const [y, m, d] = base.split('-').map(Number);
  const startUtcMs = Date.UTC(y, m - 1, d, 0, 0, 0, 0) - COLOMBO_OFFSET_MS;
  const endUtcMs = startUtcMs + 24 * 60 * 60 * 1000;
  return {
    dateStr: base,
    startUtc: new Date(startUtcMs),
    endUtc: new Date(endUtcMs),
  };
}

/**
 * Returns UTC start/end bounds for daily / weekly / monthly report periods
 * aligned to Asia/Colombo calendar dates.
 */
export function getColomboPeriodBounds(period = 'monthly', customStart = null, customEnd = null) {
  if (customStart && customEnd) {
    const start = getColomboDayBounds(customStart).startUtc;
    const end = getColomboDayBounds(customEnd).endUtc;
    return { startUtc: start, endUtc: end, label: `${customStart} to ${customEnd}` };
  }

  const todayStr = getColomboDateString();
  const { startUtc: todayStart, endUtc: todayEnd } = getColomboDayBounds(todayStr);

  if (period === 'daily' || period === 'today') {
    return { startUtc: todayStart, endUtc: todayEnd, label: `Today (${todayStr})` };
  }

  if (period === 'weekly') {
    const startUtc = new Date(todayStart.getTime() - 6 * 24 * 60 * 60 * 1000);
    return {
      startUtc,
      endUtc: todayEnd,
      label: `Last 7 Days (${getColomboDateString(startUtc)} to ${todayStr})`,
    };
  }

  // monthly (current Colombo month to date, or last 30 days)
  if (period === '30days') {
    const startUtc = new Date(todayStart.getTime() - 29 * 24 * 60 * 60 * 1000);
    return {
      startUtc,
      endUtc: todayEnd,
      label: `Last 30 Days (${getColomboDateString(startUtc)} to ${todayStr})`,
    };
  }

  const [y, m] = todayStr.split('-').map(Number);
  const monthStartStr = `${y}-${String(m).padStart(2, '0')}-01`;
  const startUtc = getColomboDayBounds(monthStartStr).startUtc;
  return {
    startUtc,
    endUtc: todayEnd,
    label: `This Month (${monthStartStr} to ${todayStr})`,
  };
}

export function roundMoney(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Mitigate spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers, rows) {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

export function downloadCsv(filename, csvContent) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
