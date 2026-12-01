const SUPABASE_URL = 'https://bxthbzzslipaoztvqupw.supabase.co';
const SUPABASE_KEY = 'sb_publishable_y44KWW3Si2wjLlBtXaDP7Q_rnkWZIn0';
const ROLE_CACHE_KEY = 'rt_poltekbang_role_cache';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const VIEWER_BLOCKED_PAGES = ['inventaris.html', 'pompa.html'];
const ADMIN_ONLY_PAGES = ['utilitas-kendaraan.html'];

let currentUser = null;
let userRole = 'VIEWER';
window.currentUserRole = 'VIEWER';
window.isAdminUser = false;
window.isTeknisiUser = false;
window.isQrGuestMode = false;

// Cek apakah dibuka via scan QR pengambilan inventaris (?scan=...)
const _urlParams = new URLSearchParams(window.location.search);
const _rawPath = window.location.pathname.split('/').pop().toLowerCase();
const _isInventarisRoute = (_rawPath === 'inventaris.html' || _rawPath === 'inventaris');
const _isQrScanAccess = _isInventarisRoute && _urlParams.has('scan');

const _isBlockedPageForViewer = VIEWER_BLOCKED_PAGES.some(
  p => _rawPath === p || _rawPath === p.replace('.html', '')
);
const _isAdminOnlyPage = ADMIN_ONLY_PAGES.some(
  p => _rawPath === p || _rawPath === p.replace('.html', '')
);

// Sembunyikan nama file (.html / path menu) sambil tetap mempertahankan parameter (?no= / ?kode= / ?scan=) & #hash
if (
  window.location.pathname !== '/' &&
  !window.location.search.includes('kode=') &&
  !window.location.search.includes('no=') &&
  !window.location.search.includes('scan=')
) {
  window.history.replaceState(null, '', '/' + window.location.search + window.location.hash);
}

window.escapeHtml = function(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

function resolveRoleFromUser(user) {
  const role = (user?.app_metadata?.role || 'VIEWER').toUpperCase();
  if (role === 'ADMIN' || role === 'TEKNISI') return role;
  return 'VIEWER';
}

function setRoleFlags(role) {
  userRole = role;
  window.currentUserRole = role;
  window.isAdminUser = (role === 'ADMIN');
  window.isTeknisiUser = (role === 'TEKNISI' || role === 'ADMIN');
}

function applyRoleUI(role, isQrGuest = false) {
  const upperRole = (role || 'VIEWER').toUpperCase();
  setRoleFlags(upperRole);
  window.isQrGuestMode = Boolean(isQrGuest);

  if (upperRole !== 'ADMIN') {
    document.querySelectorAll('.admin-only').forEach(el => el.remove());
  }
  if (upperRole === 'VIEWER') {
    document.querySelectorAll('.teknisi-only').forEach(el => el.remove());
  }

  const userBadge = document.getElementById('userBadge');
  if (userBadge) {
    let badgeStyle = 'bg-white/15 text-white border border-white/25';
    let icon = 'fa-user';
    let label = upperRole;

    if (isQrGuest) {
      badgeStyle = 'bg-amber-500/20 text-amber-300 border border-amber-400/40';
      icon = 'fa-qrcode';
      label = 'SCAN QR TEKNISI';
    } else if (upperRole === 'ADMIN') {
      badgeStyle = 'bg-amber-500/20 text-amber-300 border border-amber-400/40';
      icon = 'fa-shield-halved';
    } else if (upperRole === 'TEKNISI') {
      badgeStyle = 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40';
      icon = 'fa-screwdriver-wrench';
    }

    userBadge.innerHTML = `
      <span class="px-2.5 py-1 rounded-lg text-[11px] font-bold ${badgeStyle}">
        <i class="fa-solid ${icon} mr-1"></i> ${escapeHtml(label)}
      </span>
    `;
  }

  window.dispatchEvent(new CustomEvent('roleApplied', { detail: { role: upperRole, isQrGuest } }));
}

function isPageBlockedForRole(role) {
  if (_isQrScanAccess) return false;
  const shellPage = (document.getElementById('appShell')?.dataset?.page || '').toLowerCase();
  const isViewerBlocked = _isBlockedPageForViewer || VIEWER_BLOCKED_PAGES.includes(shellPage);
  const isAdminBlocked = _isAdminOnlyPage || ADMIN_ONLY_PAGES.includes(shellPage);

  if (isAdminBlocked && role !== 'ADMIN') return true;
  if (isViewerBlocked && role === 'VIEWER') return true;
  return false;
}

const cachedRole = sessionStorage.getItem(ROLE_CACHE_KEY);
if (cachedRole) {
  setRoleFlags(cachedRole);
  if (isPageBlockedForRole(cachedRole)) {
    window.location.replace('index.html');
  } else {
    document.documentElement.style.visibility = 'visible';
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => applyRoleUI(cachedRole, false));
    } else {
      applyRoleUI(cachedRole, false);
    }
  }
} else if (_isQrScanAccess) {
  // Buka langsung tanpa login jika diakses melalui Scan QR Code (?scan=...)
  setRoleFlags('TEKNISI');
  window.isQrGuestMode = true;
  document.documentElement.style.visibility = 'visible';
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => applyRoleUI('TEKNISI', true));
  } else {
    applyRoleUI('TEKNISI', true);
  }
}

(async function verifySession() {
  const { data: { session } } = await sb.auth.getSession();

  if (!session || !session.user) {
    sessionStorage.removeItem(ROLE_CACHE_KEY);
    // Jika dibuka dari scan QR barang, izinkan mode akses cepat Teknisi tanpa redirect ke login.html
    if (_isQrScanAccess) {
      setRoleFlags('TEKNISI');
      window.isQrGuestMode = true;
      document.documentElement.style.visibility = 'visible';
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => applyRoleUI('TEKNISI', true));
      } else {
        applyRoleUI('TEKNISI', true);
      }
      return;
    }
    window.location.replace('login.html');
    return;
  }

  currentUser = session.user;
  const verifiedRole = resolveRoleFromUser(currentUser);
  setRoleFlags(verifiedRole);
  sessionStorage.setItem(ROLE_CACHE_KEY, verifiedRole);

  if (isPageBlockedForRole(verifiedRole)) {
    window.location.replace('index.html');
    return;
  }

  document.documentElement.style.visibility = 'visible';
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => applyRoleUI(verifiedRole, false));
  } else {
    applyRoleUI(verifiedRole, false);
  }
})();

async function logoutApp() {
  sessionStorage.removeItem(ROLE_CACHE_KEY);
  await sb.auth.signOut();
  window.location.replace('login.html');
}