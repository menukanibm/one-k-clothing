import { NextResponse } from 'next/server';

export function jsonError(message, status = 400, details = undefined) {
  const body = { error: message };
  if (details !== undefined) body.details = details;
  return NextResponse.json(body, { status });
}

export function parsePositiveInt(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

export function parseNonNegativeNumber(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function mapSqlError(err, fallback = 'Database error occurred.') {
  const num = err?.number || err?.originalError?.number;
  if (num === 2627 || num === 2601) {
    return { status: 409, message: 'A record with that unique value already exists (e.g. Email or SKU).' };
  }
  if (num === 547) {
    return { status: 400, message: 'Invalid reference or constraint violation. Please check your input values.' };
  }
  if (err?.statusCode) {
    return { status: err.statusCode, message: err.message };
  }
  return { status: 500, message: fallback };
}

export function createHttpError(message, statusCode = 400) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}
