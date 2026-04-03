// ─── 1. CONSTANTS & CONFIG ───────────────────────────────────────────────────

const STORAGE_KEY_TRANSACTIONS = 'ebt_transactions';
const STORAGE_KEY_THEME = 'ebt_theme';
const STORAGE_KEY_LIMIT = 'ebt_limit';
const PRESET_CATEGORIES = ['Food', 'Transport', 'Fun'];
const CHART_COLORS = ['#4f46e5', '#db2777', '#16a34a'];

// ─── 2. STATE ─────────────────────────────────────────────────────────────────

const state = {
  transactions: [],
  editingId: null,
  sort: 'newest',       // 'newest' | 'amount-desc' | 'amount-asc' | 'category'
  spendLimit: null,     // number | null
};

/** @type {import('chart.js').Chart|null} */
let chartInstance = null;

// ─── 3. STORAGE ───────────────────────────────────────────────────────────────

function isStorageAvailable() {
  try {
    const key = '__ebt_test__';
    localStorage.setItem(key, '1');
    const val = localStorage.getItem(key);
    localStorage.removeItem(key);
    return val === '1';
  } catch (e) {
    return false;
  }
}

function loadTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TRANSACTIONS);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.warn('Failed to load transactions:', e);
    return [];
  }
}

function saveTransactions() {
  localStorage.setItem(STORAGE_KEY_TRANSACTIONS, JSON.stringify(state.transactions));
}

function loadTheme() {
  return localStorage.getItem(STORAGE_KEY_THEME) || 'light';
}

function saveTheme(theme) {
  localStorage.setItem(STORAGE_KEY_THEME, theme);
}

function loadLimit() {
  const raw = localStorage.getItem(STORAGE_KEY_LIMIT);
  const num = parseFloat(raw);
  return isNaN(num) ? null : num;
}

function saveLimit(val) {
  if (val === null) localStorage.removeItem(STORAGE_KEY_LIMIT);
  else localStorage.setItem(STORAGE_KEY_LIMIT, String(val));
}

// ─── 4. DATA / BUSINESS LOGIC ─────────────────────────────────────────────────

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function calcTotalBalance(transactions) {
  return transactions.reduce((sum, t) => sum + t.amount, 0);
}

function calcByCategory(transactions) {
  const map = {};
  for (const cat of PRESET_CATEGORIES) map[cat] = 0;
  for (const t of transactions) {
    if (map[t.category] !== undefined) map[t.category] += t.amount;
  }
  return map;
}

function sortTransactions(transactions, sort) {
  const arr = [...transactions];
  switch (sort) {
    case 'amount-desc': return arr.sort((a, b) => b.amount - a.amount);
    case 'amount-asc':  return arr.sort((a, b) => a.amount - b.amount);
    case 'category':    return arr.sort((a, b) => a.category.localeCompare(b.category));
    default:            return arr.reverse(); // newest first (insertion order)
  }
}

function validateTransaction(formData) {
  const errors = {};
  if (!formData.itemName || formData.itemName.trim() === '') {
    errors['item-name'] = 'Item name is required.';
  }
  const amount = parseFloat(formData.amount);
  if (isNaN(amount) || amount <= 0) {
    errors.amount = 'Amount must be a positive number.';
  }
  if (!formData.category || !PRESET_CATEGORIES.includes(formData.category)) {
    errors.category = 'Please select a category.';
  }
  return { valid: Object.keys(errors).length === 0, errors };
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ─── 5. CHART (Chart.js) ──────────────────────────────────────────────────────

function renderChart() {
  const canvas = document.getElementById('spending-chart');
  if (!canvas) return;

  const byCategory = calcByCategory(state.transactions);
  const labels = PRESET_CATEGORIES;
  const data = labels.map(cat => byCategory[cat]);
  const total = data.reduce((s, v) => s + v, 0);

  if (chartInstance) {
    chartInstance.data.datasets[0].data = data;
    chartInstance.update();
    return;
  }

  const ctx = canvas.getContext('2d');
  chartInstance = new Chart(ctx, {
    type: 'pie',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: CHART_COLORS,
        borderWidth: 2,
        borderColor: '#ffffff',
      }],
    },
    options: {
      responsive: true,
      plugins: {
        legend: { position: 'bottom' },
        tooltip: {
          callbacks: {
            label(ctx) {
              const val = ctx.parsed;
              const pct = total > 0 ? ((val / total) * 100).toFixed(1) : '0.0';
              return ` ${ctx.label}: $${val.toFixed(2)} (${pct}%)`;
            },
          },
        },
      },
    },
  });
}

// ─── 6. RENDER ────────────────────────────────────────────────────────────────

function renderBalance() {
  const balance = calcTotalBalance(state.transactions);
  const el = document.getElementById('balance-amount');
  if (!el) return;
  el.textContent = `$${balance.toFixed(2)}`;
  el.classList.toggle('balance-positive', balance > 0);
  el.classList.toggle('balance-negative', balance < 0);
}

function renderTransactionList() {
  const list = document.getElementById('transaction-list');
  if (!list) return;

  if (state.transactions.length === 0) {
    list.innerHTML = '<li class="empty-state">No transactions recorded yet.</li>';
    return;
  }

  list.innerHTML = '';
  const sorted = sortTransactions(state.transactions, state.sort);
  for (const t of sorted) {
    const overLimit = state.spendLimit !== null && t.amount > state.spendLimit;
    const li = document.createElement('li');
    li.className = `transaction-item transaction-expense${overLimit ? ' over-limit' : ''}`;
    li.dataset.id = t.id;
    li.innerHTML = `
      <div class="transaction-info">
        <span class="transaction-description">${escapeHtml(t.itemName)}</span>
        <div class="transaction-meta">
          <span class="category-badge">${escapeHtml(t.category)}</span>
          ${overLimit ? '<span class="limit-badge">Over limit</span>' : ''}
        </div>
      </div>
      <span class="amount">-$${t.amount.toFixed(2)}</span>
      <button class="delete-btn" data-id="${t.id}" aria-label="Delete transaction">✕</button>
    `;
    list.appendChild(li);
  }
}

function showFormError(field, message) {
  const span = document.getElementById(`${field}-error`);
  if (span) span.textContent = message;
  const input = document.getElementById(field);
  if (input) input.classList.add('has-error');
}

function clearFormErrors() {
  document.querySelectorAll('.field-error').forEach(s => { s.textContent = ''; });
  document.querySelectorAll('.has-error').forEach(el => el.classList.remove('has-error'));
}

let _notifTimer = null;
function showNotification(message, type) {
  const el = document.getElementById('notification');
  if (!el) return;
  el.textContent = message;
  el.className = `toast-visible toast-${type}`;
  if (_notifTimer) clearTimeout(_notifTimer);
  _notifTimer = setTimeout(() => { el.className = ''; }, 4000);
}

function render() {
  renderBalance();
  renderTransactionList();
  renderChart();
}

// ─── 7. EVENT HANDLERS ────────────────────────────────────────────────────────

function onFormSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const formData = {
    itemName: form['item-name'].value.trim(),
    amount: form.amount.value,
    category: form.category.value,
  };

  clearFormErrors();
  const { valid, errors } = validateTransaction(formData);
  if (!valid) {
    for (const [field, msg] of Object.entries(errors)) showFormError(field, msg);
    return;
  }

  if (state.editingId) {
    const idx = state.transactions.findIndex(t => t.id === state.editingId);
    if (idx !== -1) {
      state.transactions[idx] = {
        ...state.transactions[idx],
        itemName: formData.itemName,
        amount: parseFloat(formData.amount),
        category: formData.category,
      };
    }
    state.editingId = null;
    document.getElementById('cancel-edit-btn').classList.add('hidden');
    document.getElementById('submit-btn').textContent = 'Add Transaction';
  } else {
    state.transactions.push({
      id: generateId(),
      itemName: formData.itemName,
      amount: parseFloat(formData.amount),
      category: formData.category,
    });
  }

  saveTransactions();
  form.reset();
  render();
}

function onDeleteTransaction(id) {
  const idx = state.transactions.findIndex(t => t.id === id);
  if (idx === -1) return;
  state.transactions.splice(idx, 1);
  saveTransactions();
  render();
}

// ─── 8. INIT ──────────────────────────────────────────────────────────────────

function bindEvents() {
  document.getElementById('transaction-form').addEventListener('submit', onFormSubmit);

  document.getElementById('transaction-list').addEventListener('click', e => {
    const btn = e.target.closest('.delete-btn[data-id]');
    if (btn) onDeleteTransaction(btn.dataset.id);
  });

  document.getElementById('cancel-edit-btn').addEventListener('click', () => {
    state.editingId = null;
    document.getElementById('transaction-form').reset();
    document.getElementById('cancel-edit-btn').classList.add('hidden');
    document.getElementById('submit-btn').textContent = 'Add Transaction';
    clearFormErrors();
  });

  // Sort
  document.getElementById('sort-select').addEventListener('change', e => {
    state.sort = e.target.value;
    renderTransactionList();
  });

  // Spend limit
  document.getElementById('spend-limit').addEventListener('input', e => {
    const val = parseFloat(e.target.value);
    state.spendLimit = isNaN(val) || val <= 0 ? null : val;
    saveLimit(state.spendLimit);
    renderTransactionList();
  });

  // Dark/light mode toggle
  document.getElementById('theme-toggle').addEventListener('click', () => {
    const isDark = document.documentElement.dataset.theme === 'dark';
    const next = isDark ? 'light' : 'dark';
    applyTheme(next);
    saveTheme(next);
  });
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = document.getElementById('theme-toggle');
  if (btn) btn.textContent = theme === 'dark' ? '☀️' : '🌙';
}

document.addEventListener('DOMContentLoaded', () => {
  if (!isStorageAvailable()) {
    showNotification('Storage unavailable — data will not persist', 'error');
  }
  state.transactions = loadTransactions();
  state.spendLimit = loadLimit();

  // Restore limit input
  if (state.spendLimit !== null) {
    const limitInput = document.getElementById('spend-limit');
    if (limitInput) limitInput.value = state.spendLimit;
  }

  // Apply saved theme
  applyTheme(loadTheme());

  render();
  bindEvents();
});
