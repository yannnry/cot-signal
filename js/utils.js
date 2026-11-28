/* ============================================================
   utils.js — Pure Utility Helpers
   No DOM access. No side effects. Safe to import anywhere.
   ============================================================ */

'use strict';

/* ── Number formatting ── */

function formatNumber(n) {
  return new Intl.NumberFormat('en-US').format(n);
}

function formatSigned(n) {
  return `${n >= 0 ? '+' : ''}${formatNumber(n)}`;
}

function getClass(n) {
  if (n > 0) return 'pos';
  if (n < 0) return 'neg';
  return '';
}

/* ── Date formatting ── */

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(`${value}T00:00:00`);
  if (isNaN(date)) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

function formatDateForInput(date) {
  const y   = date.getFullYear();
  const m   = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/* ── Math helpers ── */

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function mean(arr) {
  const valid = arr.filter(Number.isFinite);
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : 0;
}

function std(arr, precomputedMean) {
  const valid = arr.filter(Number.isFinite);
  if (valid.length < 2) return 0;
  const m = Number.isFinite(precomputedMean) ? precomputedMean : mean(valid);
  return Math.sqrt(valid.reduce((s, n) => s + (n - m) ** 2, 0) / valid.length);
}

function zScore(value, arr) {
  if (!Array.isArray(arr) || !arr.length) return 0;
  const m = mean(arr);
  const s = std(arr, m);
  return s ? (value - m) / s : 0;
}

/* ── Score helpers ── */

function scoreToPct(score, maxScore) {
  if (!maxScore) return 50;
  return Math.round(clamp(50 + (score / maxScore) * 50, 0, 100));
}

function biasFromScore(score, neutralBand) {
  const band = neutralBand ?? 1;
  if (score >  band) return 'bull';
  if (score < -band) return 'bear';
  return 'neutral';
}

function getStrength(score) {
  const abs = Math.abs(score);
  if (abs <= 1) return 'WEAK';
  if (abs <= 3) return 'MODERATE';
  return 'STRONG';
}