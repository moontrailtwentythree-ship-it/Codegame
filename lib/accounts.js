import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

// Deterministic generator for 1,000 fixed user credentials + 1 admin credential
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

function makePassword(seedStr, len = 10) {
  const hash = crypto.createHash('sha256').update(seedStr).digest();
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ALPHABET[hash[i] % ALPHABET.length];
  }
  return out;
}

export function generate1000Accounts() {
  const accounts = [];
  for (let i = 1; i <= 1000; i++) {
    const idNum = String(i).padStart(4, '0');
    const username = `PL-${idNum}`;
    const password = makePassword(`pulseline-us-2027-secret-seed-${idNum}`, 10);
    accounts.push({ username, password, role: 'user' });
  }
  return accounts;
}

export const ADMIN_ACCOUNT = {
  username: process.env.ADMIN_USER || 'ADMIN-MASTER',
  password: process.env.ADMIN_PASS || 'PulseAdmin2027!',
  role: 'admin'
};

// Export CSV and TXT files if run directly or on boot when missing
export function ensureCredentialFiles() {
  const csvPath = path.join(ROOT, 'credentials_1000.csv');
  const txtPath = path.join(ROOT, 'credentials_1000.txt');
  if (fs.existsSync(csvPath) && fs.existsSync(txtPath)) return;

  const list = generate1000Accounts();
  const csvLines = ['SL,User_ID,Password,Max_US_Numbers'];
  const txtLines = [
    '============================================================',
    ' PULSELINE US — 1,000 PRE-CONFIGURED USER ACCOUNTS',
    ' Each account can generate up to 10 permanent US numbers.',
    ` Master Admin Login -> ID: ${ADMIN_ACCOUNT.username} | Pass: ${ADMIN_ACCOUNT.password}`,
    '============================================================',
    ''
  ];
  list.forEach((a, idx) => {
    csvLines.push(`${idx + 1},${a.username},${a.password},10`);
    txtLines.push(`${String(idx + 1).padStart(4, ' ')}.  ID: ${a.username}   |   Password: ${a.password}`);
  });
  fs.writeFileSync(csvPath, csvLines.join('\n'), 'utf8');
  fs.writeFileSync(txtPath, txtLines.join('\n'), 'utf8');
}
