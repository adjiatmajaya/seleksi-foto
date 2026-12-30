/* =========================================================
   KONFIGURASI OAUTH 2.0 & KONSTANTA
   ========================================================= */
const GOOGLE_CLIENT_ID =
  '676078898352-1u75kefgj49oe2m55hikv9dsm4s0f06a.apps.googleusercontent.com';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const ITEMS_PER_PAGE = 24;

// Optimasi Thumbnail HP
const THUMB_MAX_DIM = 480;    // Tajam di grid 2–4 kolom, hemat RAM
const THUMB_QUALITY = 0.72;   // Kompresi thumbnail JPEG ringan
const THUMB_CONCURRENCY = 1;  // Maks 1 foto diproses bersamaan
const THUMB_CACHE_LIMIT = 96; // Simpan maks ~4 halaman thumbnail aktif

/* =========================================================
   STATE APLIKASI
   ========================================================= */
let photos = []; // { id, file, name, size, thumbUrl, thumbStatus, selected, uploaded }
let currentFilter = 'all';
let currentPage = 1;
let lightboxIndex = -1;

// State Antrean Thumbnail & Cache Memori
let activeThumbWorkers = 0;
let thumbQueue = [];
let thumbCacheOrder = [];
const inFlightPhotoIds = new Set();
let currentVisibleIds = new Set();
let lightboxObjectUrl = null;

// State OAuth & Upload
let tokenClient = null;
let accessToken = null;
let tokenExpiresAt = 0;
let driveFolderId = null;
let driveFolderNameUsed = '';
let isUploading = false;
let isUploadPaused = false;
let activeXhr = null;

/* =========================================================
   ELEMEN DOM
   ========================================================= */
const photoInput = document.getElementById('photoInput');
const driveFolderInput = document.getElementById('driveFolderName');
const totalCountEl = document.getElementById('totalCount');
const selectedCountEl = document.getElementById('selectedCount');
const countAllEl = document.getElementById('countAll');
const countSelectedEl = document.getElementById('countSelected');
const countUnselectedEl = document.getElementById('countUnselected');

const filterTabs = document.querySelectorAll('.filter-tab');
const btnCopyNames = document.getElementById('btnCopyNames');
const btnDownloadZip = document.getElementById('btnDownloadZip');
const btnResetSelection = document.getElementById('btnResetSelection');
const btnUploadDrive = document.getElementById('btnUploadDrive');

const emptyState = document.getElementById('emptyState');
const photoGrid = document.getElementById('photoGrid');
const paginationBar = document.getElementById('paginationBar');
const btnPrevPage = document.getElementById('btnPrevPage');
const btnNextPage = document.getElementById('btnNextPage');
const pageInfo = document.getElementById('pageInfo');

// Kartu Progres Upload
const uploadProgressCard = document.getElementById('uploadProgressCard');
const uploadStatusBadge = document.getElementById('uploadStatusBadge');
const uploadOverallText = document.getElementById('uploadOverallText');
const uploadFileName = document.getElementById('uploadFileName');
const uploadByteInfo = document.getElementById('uploadByteInfo');
const uploadProgressBar = document.getElementById('uploadProgressBar');
const uploadFolderInfo = document.getElementById('uploadFolderInfo');
const driveFolderLink = document.getElementById('driveFolderLink');
const btnCancelUpload = document.getElementById('btnCancelUpload');
const btnResumeUpload = document.getElementById('btnResumeUpload');

// Lightbox
const lightboxModal = document.getElementById('lightboxModal');
const lightboxImg = document.getElementById('lightboxImg');
const lightboxFileName = document.getElementById('lightboxFileName');
const lightboxIndexEl = document.getElementById('lightboxIndex');
const btnCloseLightbox = document.getElementById('btnCloseLightbox');
const btnLightboxPrev = document.getElementById('btnLightboxPrev');
const btnLightboxNext = document.getElementById('btnLightboxNext');
const btnLightboxToggle = document.getElementById('btnLightboxToggle');

// Modal Panduan, Peringatan 2GB, Sukses & Reset
const guideModal = document.getElementById('guideModal');
const btnOpenGuide = document.getElementById('btnOpenGuide');
const btnCloseGuide = document.getElementById('btnCloseGuide');
const btnGuideUnderstand = document.getElementById('btnGuideUnderstand');

const storageWarningModal = document.getElementById('storageWarningModal');
const btnCloseWarning = document.getElementById('btnCloseWarning');
const btnCancelWarning = document.getElementById('btnCancelWarning');
const btnConfirmUpload = document.getElementById('btnConfirmUpload');

const uploadSuccessModal = document.getElementById('uploadSuccessModal');
const btnCloseSuccess = document.getElementById('btnCloseSuccess');
const btnDoneSuccess = document.getElementById('btnDoneSuccess');
const uploadSuccessText = document.getElementById('uploadSuccessText');
const modalDriveLink = document.getElementById('modalDriveLink');

const resetModal = document.getElementById('resetModal');
const btnCloseReset = document.getElementById('btnCloseReset');
const btnHoldResetSelection = document.getElementById('btnHoldResetSelection');
const btnHoldResetAllPhotos = document.getElementById('btnHoldResetAllPhotos');

const toastContainer = document.getElementById('toastContainer');
const btnBackToTop = document.getElementById('btnBackToTop');

/* =========================================================
   UTILITAS UMUM & COOLDOWN TOMBOL (3 DETIK)
   ========================================================= */
document.addEventListener('DOMContentLoaded', () => {
  driveFolderInput.value = '';
  if (window.lucide) lucide.createIcons();
});

function escapeHTML(str) {
  return String(str).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function applyCooldown(btn, ms = 3000) {
  btn.dataset.cooldown = 'true';
  btn.disabled = true;
  setTimeout(() => {
    delete btn.dataset.cooldown;
    updateStatsAndButtons();
  }, ms);
}

function validateFolderName() {
  const name = driveFolderInput.value.trim();
  if (!name) {
    showToast('Harap isi Nama Folder Drive terlebih dahulu!', 'error');
    driveFolderInput.classList.add('input-error');
    driveFolderInput.focus();
    driveFolderInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => driveFolderInput.classList.remove('input-error'), 2500);
    return null;
  }
  return name;
}

function findCardById(id) {
  const cards = photoGrid.querySelectorAll('.photo-card');
  for (let i = 0; i < cards.length; i++) {
    if (cards[i].dataset.id === id) return cards[i];
  }
  return null;
}

/* =========================================================
   1. MEMUAT FOTO LOKAL, THUMBNAIL CANVAS & MANAJEMEN MEMORI
   ========================================================= */
photoInput.addEventListener('change', (e) => {
  const files = Array.from(e.target.files).filter(
    (f) =>
      f.type.startsWith('image/') ||
      /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name)
  );
  if (files.length === 0) return;

  revokeAllObjectUrls();

  // Simpan objek File saja; thumbnail kecil dibuat bertahap khusus halaman aktif
  photos = files.map((file, idx) => ({
    id: `p-${idx}-${file.size}-${file.lastModified}`,
    file,
    name: file.name,
    size: file.size,
    thumbUrl: null,
    thumbStatus: 'idle', // 'idle' | 'loading' | 'ready' | 'error'
    selected: false,
    uploaded: false,
  }));

  currentFilter = 'all';
  currentPage = 1;
  driveFolderId = null;
  updateFilterTabsUI();
  renderGallery();
  showToast(`${photos.length} foto berhasil dimuat.`);
  photoInput.value = '';
});

function revokeLightboxUrl() {
  if (lightboxObjectUrl) {
    URL.revokeObjectURL(lightboxObjectUrl);
    lightboxObjectUrl = null;
  }
}

function revokeAllObjectUrls() {
  thumbQueue = [];
  currentVisibleIds = new Set();
  thumbCacheOrder = [];
  inFlightPhotoIds.clear();
  revokeLightboxUrl();

  photos.forEach((p) => {
    if (p.thumbUrl) {
      URL.revokeObjectURL(p.thumbUrl);
      p.thumbUrl = null;
    }
    p.thumbStatus = 'idle';
  });
}

function touchThumbCache(photoId) {
  const existingIdx = thumbCacheOrder.indexOf(photoId);
  if (existingIdx !== -1) thumbCacheOrder.splice(existingIdx, 1);
  thumbCacheOrder.push(photoId);

  while (thumbCacheOrder.length > THUMB_CACHE_LIMIT) {
    const evictIdx = thumbCacheOrder.findIndex((id) => !currentVisibleIds.has(id));
    if (evictIdx === -1) break;
    const [evictedId] = thumbCacheOrder.splice(evictIdx, 1);
    const target = photos.find((p) => p.id === evictedId);
    if (target && target.thumbUrl) {
      URL.revokeObjectURL(target.thumbUrl);
      target.thumbUrl = null;
      if (target.thumbStatus === 'ready') target.thumbStatus = 'idle';
    }
  }
}

async function generateThumbnailBlob(file) {
  let bitmap = null;

  // Jalur cepat & hemat RAM di Chrome / Android modern
  if (typeof createImageBitmap === 'function') {
    try {
      bitmap = await createImageBitmap(file, {
        resizeWidth: THUMB_MAX_DIM,
        resizeQuality: 'medium',
        imageOrientation: 'from-image',
      });
    } catch {
      try {
        bitmap = await createImageBitmap(file);
      } catch {
        bitmap = null;
      }
    }
  }

  let source = bitmap;
  let tempUrl = null;
  let srcWidth = 0;
  let srcHeight = 0;

  try {
    if (bitmap) {
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
    } else {
      // Fallback untuk browser lama
      tempUrl = URL.createObjectURL(file);
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.decoding = 'async';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Gagal membaca gambar'));
        el.src = tempUrl;
      });
      source = img;
      srcWidth = img.naturalWidth || img.width;
      srcHeight = img.naturalHeight || img.height;
    }

    if (!srcWidth || !srcHeight) {
      throw new Error('Dimensi gambar tidak valid');
    }

    const scale = Math.min(1, THUMB_MAX_DIM / Math.max(srcWidth, srcHeight));
    const targetW = Math.max(1, Math.round(srcWidth * scale));
    const targetH = Math.max(1, Math.round(srcHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia');

    // Latar gelap agar PNG transparan tetap menyatu dengan tema
    ctx.fillStyle = '#0e1822';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(source, 0, 0, targetW, targetH);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Gagal membuat thumbnail'))),
        'image/jpeg',
        THUMB_QUALITY
      );
    });

    // Lepas memori kanvas segera
    canvas.width = 0;
    canvas.height = 0;
    return blob;
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      bitmap.close();
    }
    if (tempUrl) {
      URL.revokeObjectURL(tempUrl);
    }
  }
}

function createThumbElement(photo) {
  if (photo.thumbUrl) {
    const img = document.createElement('img');
    const srcUrl = photo.thumbUrl;
    img.className = 'photo-thumb-img';
    img.src = srcUrl;
    img.alt = photo.name;
    img.decoding = 'async';
    img.addEventListener('error', () => {
      if (photo.thumbUrl === srcUrl) {
        URL.revokeObjectURL(srcUrl);
        photo.thumbUrl = null;
      }
      photo.thumbStatus = 'error';
      applyThumbToCard(photo);
    });
    return img;
  }

  const placeholder = document.createElement('div');
  if (photo.thumbStatus === 'error') {
    placeholder.className = 'photo-thumb-placeholder is-error';
    placeholder.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="2"></rect>
        <line x1="3" y1="3" x2="21" y2="21"></line>
      </svg>
      <span>Preview gagal</span>
    `;
  } else {
    placeholder.className = 'photo-thumb-placeholder';
    placeholder.setAttribute('aria-label', 'Memuat preview...');
  }
  return placeholder;
}

function applyThumbToCard(photo) {
  const card = findCardById(photo.id);
  if (!card) return;
  const wrap = card.querySelector('.photo-thumb-wrap');
  if (!wrap) return;
  const currentSlot = wrap.querySelector('.photo-thumb-img, .photo-thumb-placeholder');
  const nextEl = createThumbElement(photo);
  if (currentSlot) {
    currentSlot.replaceWith(nextEl);
  } else {
    wrap.prepend(nextEl);
  }
}

function processThumbQueue() {
  while (activeThumbWorkers < THUMB_CONCURRENCY && thumbQueue.length > 0) {
    const photo = thumbQueue.shift();
    if (!photos.includes(photo)) continue;
    if (photo.thumbUrl || photo.thumbStatus === 'error' || inFlightPhotoIds.has(photo.id)) {
      continue;
    }
    if (!currentVisibleIds.has(photo.id)) continue;

    inFlightPhotoIds.add(photo.id);
    photo.thumbStatus = 'loading';
    activeThumbWorkers++;

    generateThumbnailBlob(photo.file)
      .then((blob) => {
        if (!photos.includes(photo)) return;
        photo.thumbUrl = URL.createObjectURL(blob);
        photo.thumbStatus = 'ready';
        touchThumbCache(photo.id);
        if (currentVisibleIds.has(photo.id)) {
          applyThumbToCard(photo);
        }
      })
      .catch(() => {
        // Fallback: langsung pakai ObjectURL dari file asli jika canvas/createImageBitmap gagal
        if (!photos.includes(photo)) return;
        try {
          photo.thumbUrl = URL.createObjectURL(photo.file);
          photo.thumbStatus = 'ready';
          touchThumbCache(photo.id);
          if (currentVisibleIds.has(photo.id)) {
            applyThumbToCard(photo);
          }
        } catch {
          photo.thumbStatus = 'error';
          if (currentVisibleIds.has(photo.id)) {
            applyThumbToCard(photo);
          }
        }
      })
      .finally(() => {
        inFlightPhotoIds.delete(photo.id);
        activeThumbWorkers--;
        processThumbQueue();
      });
  }
}

/* =========================================================
   2. FILTER, PAGINATION & RENDER GALERI
   ========================================================= */
function getFilteredPhotos() {
  if (currentFilter === 'selected') return photos.filter((p) => p.selected);
  if (currentFilter === 'unselected') return photos.filter((p) => !p.selected);
  return photos;
}

function updateStatsAndButtons() {
  const total = photos.length;
  const selectedCount = photos.filter((p) => p.selected).length;
  const unselectedCount = total - selectedCount;

  totalCountEl.textContent = total;
  selectedCountEl.textContent = selectedCount;
  countAllEl.textContent = total;
  countSelectedEl.textContent = selectedCount;
  countUnselectedEl.textContent = unselectedCount;

  if (!btnCopyNames.dataset.cooldown) btnCopyNames.disabled = selectedCount === 0;
  if (!btnDownloadZip.dataset.cooldown) btnDownloadZip.disabled = selectedCount === 0;
  if (!btnResetSelection.dataset.cooldown) btnResetSelection.disabled = total === 0;
  if (!btnUploadDrive.dataset.cooldown) {
    btnUploadDrive.disabled = selectedCount === 0 || isUploading;
  }
}

function updateFilterTabsUI() {
  filterTabs.forEach((tab) => {
    const isActive = tab.dataset.filter === currentFilter;
    tab.classList.toggle('active', isActive);
    tab.setAttribute('aria-selected', String(isActive));
  });
}

function renderGallery() {
  updateStatsAndButtons();

  if (photos.length === 0) {
    currentVisibleIds = new Set();
    thumbQueue = [];
    emptyState.classList.remove('hidden');
    photoGrid.classList.add('hidden');
    paginationBar.classList.add('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  photoGrid.classList.remove('hidden');

  const filtered = getFilteredPhotos();
  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  if (currentPage > totalPages) currentPage = totalPages;

  const start = (currentPage - 1) * ITEMS_PER_PAGE;
  const pageItems = filtered.slice(start, start + ITEMS_PER_PAGE);

  photoGrid.innerHTML = '';

  if (pageItems.length === 0) {
    currentVisibleIds = new Set();
    thumbQueue = [];
    photoGrid.innerHTML =
      '<p style="grid-column:1/-1;text-align:center;color:var(--text-secondary);padding:32px;">Tidak ada foto di kategori ini.</p>';
    paginationBar.classList.add('hidden');
    return;
  }

  currentVisibleIds = new Set(pageItems.map((p) => p.id));
  thumbQueue = [];

  const fragment = document.createDocumentFragment();

  pageItems.forEach((photo, idxInPage) => {
    const safeName = escapeHTML(photo.name);
    const card = document.createElement('div');
    card.className = `photo-card ${photo.selected ? 'selected' : ''}`;
    card.dataset.id = photo.id;

    card.innerHTML = `
      <div class="photo-thumb-wrap">
        <div class="photo-check-badge" aria-hidden="true">
          <i data-lucide="check"></i>
        </div>
        <button type="button" class="photo-preview-btn" aria-label="Preview ${safeName}">
          <i data-lucide="maximize-2"></i>
        </button>
        ${photo.uploaded ? '<span class="photo-uploaded-badge">Tersimpan</span>' : ''}
      </div>
      <div class="photo-name" title="${safeName}">${safeName}</div>
    `;

    // Pasang thumbnail (jika sudah siap) atau placeholder shimmer
    const wrap = card.querySelector('.photo-thumb-wrap');
    wrap.prepend(createThumbElement(photo));

    if (photo.thumbUrl) {
      touchThumbCache(photo.id);
    } else if (photo.thumbStatus !== 'error' && !inFlightPhotoIds.has(photo.id)) {
      thumbQueue.push(photo);
    }

    card.addEventListener('click', (e) => {
      if (e.target.closest('.photo-preview-btn')) {
        openLightbox(start + idxInPage);
        return;
      }
      toggleSelectPhoto(photo.id);
    });

    fragment.appendChild(card);
  });

  photoGrid.appendChild(fragment);

  paginationBar.classList.toggle('hidden', totalPages <= 1);
  pageInfo.textContent = `Halaman ${currentPage} dari ${totalPages}`;
  btnPrevPage.disabled = currentPage <= 1;
  btnNextPage.disabled = currentPage >= totalPages;

  if (window.lucide) lucide.createIcons();

  // Mulai pembuatan thumbnail untuk halaman aktif
  processThumbQueue();
}

function syncCardAfterSelectionChange(photo) {
  updateStatsAndButtons();

  // Jika sedang di tab filter Dipilih / Belum, perbarui daftar agar sesuai filter
  if (currentFilter !== 'all') {
    renderGallery();
    return;
  }

  // Di tab "Semua", cukup ubah class kartu tanpa membongkar ulang gambar
  const card = findCardById(photo.id);
  if (card) card.classList.toggle('selected', photo.selected);
}

function markPhotoUploadedUI(id) {
  const card = findCardById(id);
  if (!card) return;
  const wrap = card.querySelector('.photo-thumb-wrap');
  if (!wrap || wrap.querySelector('.photo-uploaded-badge')) return;
  const badge = document.createElement('span');
  badge.className = 'photo-uploaded-badge';
  badge.textContent = 'Tersimpan';
  wrap.appendChild(badge);
}

function toggleSelectPhoto(id) {
  const photo = photos.find((p) => p.id === id);
  if (!photo) return;
  photo.selected = !photo.selected;
  syncCardAfterSelectionChange(photo);
}

filterTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    currentFilter = tab.dataset.filter;
    currentPage = 1;
    updateFilterTabsUI();
    renderGallery();
  });
});

btnPrevPage.addEventListener('click', () => {
  if (currentPage > 1) {
    currentPage--;
    renderGallery();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

btnNextPage.addEventListener('click', () => {
  const totalPages = Math.ceil(getFilteredPhotos().length / ITEMS_PER_PAGE);
  if (currentPage < totalPages) {
    currentPage++;
    renderGallery();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
});

/* =========================================================
   3. AKSI BANTU: SALIN NAMA, DOWNLOAD ZIP & RESET (HOLD 300ms)
   ========================================================= */
btnCopyNames.addEventListener('click', async () => {
  const selectedNames = photos.filter((p) => p.selected).map((p) => p.name);
  if (selectedNames.length === 0) return;
  applyCooldown(btnCopyNames, 3000);

  try {
    await navigator.clipboard.writeText(selectedNames.join('\n'));
    showToast(`${selectedNames.length} nama file disalin ke clipboard!`);
  } catch {
    showToast('Gagal menyalin ke clipboard.', 'error');
  }
});

btnDownloadZip.addEventListener('click', async () => {
  const folderName = validateFolderName();
  if (!folderName) return;

  const selectedPhotos = photos.filter((p) => p.selected);
  if (selectedPhotos.length === 0) return;

  if (typeof JSZip === 'undefined') {
    showToast('Library ZIP masih dimuat, coba sesaat lagi.', 'error');
    return;
  }

  applyCooldown(btnDownloadZip, 3000);
  showToast(`Menyiapkan ZIP untuk ${selectedPhotos.length} foto...`);

  try {
    const zip = new JSZip();
    selectedPhotos.forEach((p) => {
      zip.file(p.name, p.file);
    });

    const blob = await zip.generateAsync({ type: 'blob' });
    const safeName = folderName.replace(/[\\/:*?"<>|]/g, '-');

    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = `${safeName}.zip`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showToast('File ZIP berhasil diunduh!');
  } catch {
    showToast('Gagal membuat file ZIP.', 'error');
  }
});

// Tombol Reset -> buka modal dengan 2 pilihan (hold 300ms)
btnResetSelection.addEventListener('click', () => {
  if (photos.length === 0) return;
  applyCooldown(btnResetSelection, 3000);
  resetModal.classList.remove('hidden');
});

btnCloseReset.addEventListener('click', () => {
  resetModal.classList.add('hidden');
});

resetModal.addEventListener('click', (e) => {
  if (e.target === resetModal) resetModal.classList.add('hidden');
});

function setupHoldButton(btn, durationMs, onComplete) {
  let timer = null;

  const startHold = (e) => {
    e.preventDefault();
    btn.classList.add('holding');
    timer = setTimeout(() => {
      btn.classList.remove('holding');
      onComplete();
    }, durationMs);
  };

  const cancelHold = () => {
    clearTimeout(timer);
    btn.classList.remove('holding');
  };

  btn.addEventListener('mousedown', startHold);
  btn.addEventListener('touchstart', startHold, { passive: false });
  btn.addEventListener('mouseup', cancelHold);
  btn.addEventListener('mouseleave', cancelHold);
  btn.addEventListener('touchend', cancelHold);
  btn.addEventListener('touchcancel', cancelHold);
}

setupHoldButton(btnHoldResetSelection, 300, () => {
  photos.forEach((p) => {
    p.selected = false;
  });
  currentPage = 1;
  resetModal.classList.add('hidden');
  renderGallery();
  showToast('Semua pilihan foto telah direset.');
});

setupHoldButton(btnHoldResetAllPhotos, 300, () => {
  revokeAllObjectUrls();
  photos = [];
  currentFilter = 'all';
  currentPage = 1;
  driveFolderId = null;
  resetModal.classList.add('hidden');
  updateFilterTabsUI();
  renderGallery();
  showToast('Semua foto telah dihapus dari galeri.');
});

/* =========================================================
   4. LIGHTBOX / PREVIEW BESAR & KEYBOARD SHORTCUTS
   ========================================================= */
lightboxImg.addEventListener('error', () => {
  if (lightboxIndex === -1) return;
  const filtered = getFilteredPhotos();
  const photo = filtered[lightboxIndex];
  if (photo && photo.thumbUrl && lightboxImg.src !== photo.thumbUrl) {
    lightboxImg.src = photo.thumbUrl;
    return;
  }
  showToast('Preview foto ini gagal dibuka di browser.', 'error');
});

function openLightbox(filteredIdx) {
  const filtered = getFilteredPhotos();
  if (filteredIdx < 0 || filteredIdx >= filtered.length) return;

  lightboxIndex = filteredIdx;
  updateLightboxContent();
  lightboxModal.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}

function closeLightbox() {
  lightboxModal.classList.add('hidden');
  document.body.style.overflow = '';
  lightboxImg.removeAttribute('src');
  revokeLightboxUrl();
  lightboxIndex = -1;
}

function updateLightboxContent() {
  const filtered = getFilteredPhotos();
  if (filtered.length === 0) {
    closeLightbox();
    return;
  }
  if (lightboxIndex >= filtered.length) {
    lightboxIndex = filtered.length - 1;
  }

  const photo = filtered[lightboxIndex];
  if (!photo) return;

  // Buat 1 ObjectURL resolusi penuh hanya untuk foto yang sedang dilihat
  revokeLightboxUrl();
  lightboxObjectUrl = URL.createObjectURL(photo.file);
  lightboxImg.src = lightboxObjectUrl;
  lightboxImg.alt = photo.name;
  lightboxFileName.textContent = photo.name;
  lightboxIndexEl.textContent = `${lightboxIndex + 1} / ${filtered.length}`;

  btnLightboxToggle.innerHTML = photo.selected
    ? '<i data-lucide="x"></i><span>Batal Pilih</span>'
    : '<i data-lucide="check"></i><span>Pilih Foto</span>';

  if (window.lucide) lucide.createIcons();
}

btnCloseLightbox.addEventListener('click', closeLightbox);

btnLightboxPrev.addEventListener('click', () => {
  const filtered = getFilteredPhotos();
  if (filtered.length === 0) return;
  lightboxIndex = (lightboxIndex - 1 + filtered.length) % filtered.length;
  updateLightboxContent();
});

btnLightboxNext.addEventListener('click', () => {
  const filtered = getFilteredPhotos();
  if (filtered.length === 0) return;
  lightboxIndex = (lightboxIndex + 1) % filtered.length;
  updateLightboxContent();
});

btnLightboxToggle.addEventListener('click', () => {
  const filtered = getFilteredPhotos();
  const photo = filtered[lightboxIndex];
  if (!photo) return;
  photo.selected = !photo.selected;
  syncCardAfterSelectionChange(photo);
  updateLightboxContent();
});

document.addEventListener('keydown', (e) => {
  if (lightboxModal.classList.contains('hidden')) return;
  if (e.key === 'Escape') closeLightbox();
  if (e.key === 'ArrowLeft') btnLightboxPrev.click();
  if (e.key === 'ArrowRight') btnLightboxNext.click();
  if (e.key === ' ') {
    e.preventDefault();
    btnLightboxToggle.click();
  }
});

/* =========================================================
   5. GOOGLE OAUTH 2.0 (GIS) & UPLOAD GOOGLE DRIVE API
   ========================================================= */
function ensureValidToken(silent = false) {
  return new Promise((resolve, reject) => {
    const now = Date.now();
    if (accessToken && tokenExpiresAt - now > 10 * 60 * 1000) {
      return resolve(accessToken);
    }

    if (!window.google || !google.accounts || !google.accounts.oauth2) {
      return reject(new Error('Google Identity Services belum siap.'));
    }

    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error) {
          return reject(new Error(resp.error_description || resp.error));
        }
        accessToken = resp.access_token;
        const expiresInSec = Number(resp.expires_in) || 3600;
        tokenExpiresAt = Date.now() + expiresInSec * 1000;
        resolve(accessToken);
      },
      error_callback: (err) => {
        if (err.type === 'popup_closed') {
          reject(new Error('Login dibatalkan.'));
        } else if (err.type === 'popup_failed_to_open') {
          reject(new Error('Popup login diblokir oleh browser.'));
        } else {
          reject(new Error('Gagal melakukan autentikasi Google.'));
        }
      },
    });

    tokenClient.requestAccessToken({ prompt: silent ? '' : 'consent' });
  });
}

async function checkFolderExists(folderName, token) {
  const escaped = folderName.replace(/'/g, "\\'");
  const q = encodeURIComponent(
    `name = '${escaped}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (res.status === 401) throw { status: 401 };
  if (!res.ok) return false;
  const data = await res.json();
  return data.files && data.files.length > 0;
}

async function createDriveFolder(folderName, token) {
  const res = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (res.status === 401) throw { status: 401 };
  if (!res.ok) throw new Error('Gagal membuat folder di Google Drive.');

  const data = await res.json();
  return data.id;
}

function uploadSingleFileXHR(photo, folderId, token) {
  return new Promise((resolve, reject) => {
    const metadata = {
      name: photo.name,
      parents: [folderId],
    };

    const form = new FormData();
    form.append(
      'metadata',
      new Blob([JSON.stringify(metadata)], { type: 'application/json' })
    );
    form.append('file', photo.file);

    const xhr = new XMLHttpRequest();
    activeXhr = xhr;

    xhr.open(
      'POST',
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart'
    );
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      const rawPercent = Math.round((e.loaded / e.total) * 100);
      const displayPercent = Math.min(95, rawPercent);
      const loadedMB = (e.loaded / (1024 * 1024)).toFixed(2);
      const totalMB = (e.total / (1024 * 1024)).toFixed(2);

      uploadProgressBar.style.width = `${displayPercent}%`;
      uploadByteInfo.textContent = `${displayPercent}% (${loadedMB} / ${totalMB} MB)`;
    };

    xhr.onload = () => {
      activeXhr = null;
      if (xhr.status >= 200 && xhr.status < 300) {
        uploadProgressBar.style.width = '100%';
        const totalMB = (photo.size / (1024 * 1024)).toFixed(2);
        uploadByteInfo.textContent = `100% (${totalMB} / ${totalMB} MB)`;
        resolve();
      } else if (xhr.status === 401) {
        reject({ status: 401 });
      } else {
        reject(new Error(`Upload gagal (${xhr.status})`));
      }
    };

    xhr.onerror = () => {
      activeXhr = null;
      reject(new Error('Koneksi terputus saat mengunggah.'));
    };

    xhr.onabort = () => {
      activeXhr = null;
      reject({ aborted: true });
    };

    xhr.send(form);
  });
}

async function startDriveUpload(isResume = false) {
  const folderName = validateFolderName();
  if (!folderName) return;

  const toUpload = photos.filter((p) => p.selected && !p.uploaded);
  if (toUpload.length === 0) {
    showToast('Semua foto terpilih sudah tersimpan di Drive.');
    return;
  }

  isUploading = true;
  isUploadPaused = false;
  btnUploadDrive.disabled = true;

  try {
    const token = await ensureValidToken(false);

    if (!driveFolderId) {
      const exists = await checkFolderExists(folderName, token);
      if (exists) {
        showToast(
          `Sudah ada folder "${folderName}" di Google Drive. Gunakan nama lain.`,
          'error'
        );
        driveFolderInput.classList.add('input-error');
        driveFolderInput.focus();
        setTimeout(() => driveFolderInput.classList.remove('input-error'), 2500);
        return;
      }

      btnResumeUpload.classList.add('hidden');
      btnCancelUpload.classList.remove('hidden');
      uploadProgressCard.classList.remove('hidden');
      uploadStatusBadge.textContent = 'PROGRES UPLOAD GOOGLE DRIVE';
      uploadOverallText.textContent = 'Membuat folder di Google Drive...';

      driveFolderNameUsed = folderName;
      driveFolderId = await createDriveFolder(driveFolderNameUsed, token);
      uploadFolderInfo.textContent = `Folder: ${driveFolderNameUsed}`;
      driveFolderLink.href = `https://drive.google.com/drive/folders/${driveFolderId}`;
      driveFolderLink.classList.remove('hidden');
    } else {
      btnResumeUpload.classList.add('hidden');
      btnCancelUpload.classList.remove('hidden');
      uploadProgressCard.classList.remove('hidden');
      uploadStatusBadge.textContent = 'PROGRES UPLOAD GOOGLE DRIVE';
    }

    const totalSelected = photos.filter((p) => p.selected).length;

    for (let i = 0; i < photos.length; i++) {
      const photo = photos[i];
      if (!photo.selected || photo.uploaded) continue;
      if (isUploadPaused) break;

      const uploadedCount = photos.filter(
        (p) => p.selected && p.uploaded
      ).length;
      uploadOverallText.textContent = `Mengunggah foto ${uploadedCount + 1} dari ${totalSelected}`;
      uploadFileName.textContent = photo.name;
      uploadProgressBar.style.width = '0%';
      uploadByteInfo.textContent = '0% (0 / 0 MB)';

      const activeToken = await ensureValidToken(true);
      await uploadSingleFileXHR(photo, driveFolderId, activeToken);
      photo.uploaded = true;
      markPhotoUploadedUI(photo.id);
    }

    if (!isUploadPaused) {
      uploadStatusBadge.textContent = 'UPLOAD SELESAI';
      uploadOverallText.textContent = `${totalSelected} foto berhasil disimpan ke Google Drive!`;
      uploadProgressBar.style.width = '100%';
      btnCancelUpload.classList.add('hidden');

      uploadSuccessText.textContent = `${totalSelected} foto pilihan Anda telah berhasil disimpan ke folder "${driveFolderNameUsed}" di Google Drive.`;
      modalDriveLink.href = `https://drive.google.com/drive/folders/${driveFolderId}`;
      uploadSuccessModal.classList.remove('hidden');

      showToast('Semua foto pilihan berhasil diunggah ke Google Drive!');
    }
  } catch (err) {
    if (err.aborted) {
      uploadStatusBadge.textContent = 'UPLOAD DIJEDA';
      uploadOverallText.textContent = 'Proses upload dijeda oleh pengguna.';
      btnResumeUpload.classList.remove('hidden');
    } else if (err.status === 401) {
      accessToken = null;
      isUploadPaused = true;
      uploadStatusBadge.textContent = 'SESI TOKEN HABIS (401)';
      uploadOverallText.textContent =
        'Token habis. Klik Lanjutkan Upload untuk menyambung kembali.';
      btnResumeUpload.classList.remove('hidden');
      showToast('Sesi login habis. Klik Lanjutkan Upload.', 'error');
    } else {
      if (!uploadProgressCard.classList.contains('hidden')) {
        uploadStatusBadge.textContent = 'UPLOAD TERHENTI';
        uploadOverallText.textContent = err.message || 'Terjadi kesalahan.';
        btnResumeUpload.classList.remove('hidden');
      }
      showToast(err.message || 'Gagal mengunggah ke Drive.', 'error');
    }
  } finally {
    isUploading = false;
    updateStatsAndButtons();
  }
}

btnUploadDrive.addEventListener('click', () => {
  const folderName = validateFolderName();
  if (!folderName) return;
  applyCooldown(btnUploadDrive, 3000);
  storageWarningModal.classList.remove('hidden');
});

btnCloseWarning.addEventListener('click', () => {
  storageWarningModal.classList.add('hidden');
});

btnCancelWarning.addEventListener('click', () => {
  storageWarningModal.classList.add('hidden');
});

storageWarningModal.addEventListener('click', (e) => {
  if (e.target === storageWarningModal) {
    storageWarningModal.classList.add('hidden');
  }
});

btnConfirmUpload.addEventListener('click', () => {
  storageWarningModal.classList.add('hidden');
  startDriveUpload(false);
});

btnResumeUpload.addEventListener('click', () => startDriveUpload(true));

btnCancelUpload.addEventListener('click', () => {
  isUploadPaused = true;
  if (activeXhr) activeXhr.abort();
});

btnCloseSuccess.addEventListener('click', () => {
  uploadSuccessModal.classList.add('hidden');
});

btnDoneSuccess.addEventListener('click', () => {
  uploadSuccessModal.classList.add('hidden');
});

uploadSuccessModal.addEventListener('click', (e) => {
  if (e.target === uploadSuccessModal) {
    uploadSuccessModal.classList.add('hidden');
  }
});

/* =========================================================
   6. MODAL PANDUAN, TOAST & BACK TO TOP
   ========================================================= */
btnOpenGuide.addEventListener('click', () => {
  guideModal.classList.remove('hidden');
});

btnCloseGuide.addEventListener('click', () => {
  guideModal.classList.add('hidden');
});

btnGuideUnderstand.addEventListener('click', () => {
  guideModal.classList.add('hidden');
});

guideModal.addEventListener('click', (e) => {
  if (e.target === guideModal) guideModal.classList.add('hidden');
});

function showToast(message, type = 'success') {
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 3500);
}

window.addEventListener('scroll', () => {
  btnBackToTop.classList.toggle('hidden', window.scrollY < 250);
});

btnBackToTop.addEventListener('click', () => {
  window.scrollTo({ top: 0, behavior: 'smooth' });
});