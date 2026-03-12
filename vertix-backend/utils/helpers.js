// Generate a unique Vertix account number
function generateAccountNumber() {
  const prefix = 'VTX';
  const timestamp = Date.now().toString().slice(-6);
  const random = Math.floor(Math.random() * 9000 + 1000).toString();
  return `${prefix}${timestamp}${random}`;
}

// Apply 30% fee and return breakdown
function applyFee(amount) {
  const fee = parseFloat((amount * 0.3).toFixed(2));
  const netAmount = parseFloat((amount - fee).toFixed(2));
  return { fee, netAmount };
}

// Convert rows from sql.js to objects
function rowsToObjects(result) {
  if (!result || result.length === 0) return [];
  const cols = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    cols.forEach((col, i) => (obj[col] = row[i]));
    return obj;
  });
}

// Convert single row from sql.js to object
function rowToObject(result) {
  const rows = rowsToObjects(result);
  return rows.length > 0 ? rows[0] : null;
}

// Currency conversion rates to USD (approximate)
const CURRENCY_RATES = {
  USD: 1,
  EUR: 1.08,
  GBP: 1.27,
  NGN: 0.00065,
  KES: 0.0077,
  GHS: 0.073,
  ZAR: 0.054,
  CAD: 0.74,
  AUD: 0.65,
  JPY: 0.0067,
  CNY: 0.14,
  INR: 0.012,
  BRL: 0.2,
  MXN: 0.058,
  AED: 0.27,
  SAR: 0.27,
  EGP: 0.021,
  TZS: 0.00039,
  UGX: 0.00027,
  RWF: 0.00075,
};

function convertToUSD(amount, currency) {
  const rate = CURRENCY_RATES[currency.toUpperCase()] || 1;
  return parseFloat((amount * rate).toFixed(2));
}

module.exports = {
  generateAccountNumber,
  applyFee,
  rowsToObjects,
  rowToObject,
  convertToUSD,
  CURRENCY_RATES,
};
