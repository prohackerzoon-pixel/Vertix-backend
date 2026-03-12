// utils/helpers.js

const FEE_RATE = 0.30;

const CURRENCY_RATES = {
  USD: 1,       EUR: 1.08,    GBP: 1.27,    CAD: 0.74,
  AUD: 0.65,    JPY: 0.0066,  CHF: 1.12,    AED: 0.27,
  SAR: 0.27,    INR: 0.012,   NGN: 0.00065, GHS: 0.073,
  KES: 0.0077,  ZAR: 0.054,   BRL: 0.20,    MXN: 0.058,
  EGP: 0.032,   TZS: 0.00038, UGX: 0.00027, XOF: 0.00165,
};

/* escape single quotes for SQLite */
const esc = s => String(s ?? '').replace(/'/g, "''");

/* apply 30 % fee, return { fee, net } */
function applyFee(amountUSD) {
  const fee = +((amountUSD * FEE_RATE).toFixed(2));
  const net = +((amountUSD - fee).toFixed(2));
  return { fee, net };
}

/* convert any currency → USD */
function toUSD(amount, currency) {
  return +((amount * (CURRENCY_RATES[currency] || 1)).toFixed(2));
}

/* pure 10-digit account number */
function generateAccountNumber() {
  const ts   = Date.now().toString().slice(-6);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${ts}${rand}`;
}

/* sql.js result → array of plain objects */
function rowsToArr(result) {
  if (!result || !result.length || !result[0].values.length) return [];
  const cols = result[0].columns;
  return result[0].values.map(row => {
    const obj = {};
    cols.forEach((c, i) => (obj[c] = row[i]));
    return obj;
  });
}

/* first row or null */
function firstRow(result) {
  const a = rowsToArr(result);
  return a.length ? a[0] : null;
}

/* single scalar value */
function scalarVal(result) {
  if (!result || !result.length) return 0;
  return result[0].values[0][0] ?? 0;
}

/* insert a notification (does NOT call save — caller must do that) */
function pushNotif(db, userId, title, message, type = 'info') {
  db.run(
    `INSERT INTO notifications(user_id,title,message,type)
     VALUES(${userId},'${esc(title)}','${esc(message)}','${type}')`
  );
}

module.exports = {
  FEE_RATE, CURRENCY_RATES,
  esc, applyFee, toUSD, generateAccountNumber,
  rowsToArr, firstRow, scalarVal, pushNotif,
};
