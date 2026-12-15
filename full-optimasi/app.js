const BATCH_SIZE = 24;
const DEBOUNCE_DELAY_MS = 300;

window.__JS_BENCH__ = {
  variant: 'full-optimasi',
  ready: false,
  searchCalls: 0,
  searchExecMs: 0,
  initialRenderMs: 0,
  renderedCount: 0,
  matchedCount: 0,
};

function formatRupiah(num) {
  return 'Rp ' + num.toLocaleString('id-ID');
}

function debounce(fn, delay) {
  let timerId = null;
  return function (...args) {
    if (timerId !== null) clearTimeout(timerId);
    timerId = setTimeout(() => {
      timerId = null;
      fn.apply(this, args);
    }, delay);
  };
}

function createProductCard(product) {
  const article = document.createElement('article');
  article.className = 'product-card';

  const img = document.createElement('img');
  img.src = '../' + product.image;
  img.alt = product.name;
  img.width = 600;
  img.height = 400;
  img.className = 'product-img';
  img.loading = 'lazy';

  const body = document.createElement('div');
  body.className = 'product-body';

  const top = document.createElement('div');
  top.className = 'product-top';

  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = product.category;

  const sku = document.createElement('span');
  sku.className = 'product-sku';
  sku.textContent = product.sku;

  top.appendChild(badge);
  top.appendChild(sku);

  const title = document.createElement('h3');
  title.className = 'product-title';
  title.textContent = product.name;

  const meta = document.createElement('p');
  meta.className = 'product-meta';
  meta.textContent = `${product.origin} • ${product.weight} • ${product.grind}`;

  const footer = document.createElement('div');
  footer.className = 'product-footer';

  const price = document.createElement('span');
  price.className = 'product-price';
  price.textContent = formatRupiah(product.price);

  const btn = document.createElement('a');
  btn.href = '#kontak';
  btn.className = 'btn-outline';
  btn.textContent = 'Pesan';

  footer.appendChild(price);
  footer.appendChild(btn);

  body.appendChild(top);
  body.appendChild(title);
  body.appendChild(meta);
  body.appendChild(footer);

  article.appendChild(img);
  article.appendChild(body);
  return article;
}

(async function init() {
  const grid = document.getElementById('product-grid');
  const searchInput = document.getElementById('search-input');
  const categorySelect = document.getElementById('category-filter');
  const resultStatus = document.getElementById('result-status');
  const sentinel = document.getElementById('scroll-sentinel');
  const loadIndicator = document.getElementById('load-indicator');

  let allProducts = [];
  let filteredProducts = [];
  let renderedCursor = 0;

  function updateStatus() {
    if (filteredProducts.length === 0) {
      resultStatus.textContent = `Menampilkan 0 dari ${allProducts.length} produk.`;
      loadIndicator.hidden = true;
      return;
    }
    resultStatus.textContent = `Menampilkan ${renderedCursor} dari ${filteredProducts.length} produk yang cocok (total katalog: ${allProducts.length}).`;
    if (renderedCursor < filteredProducts.length) {
      loadIndicator.hidden = false;
      loadIndicator.textContent = `Scroll ke bawah untuk memuat produk berikutnya (${filteredProducts.length - renderedCursor} tersisa)...`;
    } else {
      loadIndicator.hidden = true;
    }
  }

  function renderNextBatch() {
    if (renderedCursor >= filteredProducts.length) return;
    const end = Math.min(renderedCursor + BATCH_SIZE, filteredProducts.length);
    const fragment = document.createDocumentFragment();

    for (let i = renderedCursor; i < end; i++) {
      fragment.appendChild(createProductCard(filteredProducts[i]));
    }

    grid.appendChild(fragment);
    renderedCursor = end;
    window.__JS_BENCH__.renderedCount = renderedCursor;
    updateStatus();
  }

  function resetAndRender(items) {
    grid.innerHTML = '';
    filteredProducts = items;
    renderedCursor = 0;
    window.__JS_BENCH__.matchedCount = items.length;

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'Tidak ada produk kopi yang sesuai dengan pencarian Anda.';
      grid.appendChild(empty);
      window.__JS_BENCH__.renderedCount = 0;
      updateStatus();
      return;
    }

    renderNextBatch();
  }

  function runSearch() {
    const start = performance.now();
    const query = searchInput.value.trim().toLowerCase();
    const category = categorySelect.value;

    const filtered = allProducts.filter((product) => {
      if (category !== 'all' && product.category !== category) return false;
      if (!query) return true;
      const haystack = `${product.name} ${product.origin} ${product.category} ${product.notes} ${product.sku}`.toLowerCase();
      return haystack.includes(query);
    });

    resetAndRender(filtered);
    const elapsed = performance.now() - start;
    window.__JS_BENCH__.searchCalls += 1;
    window.__JS_BENCH__.searchExecMs += elapsed;
  }

  const debouncedSearch = debounce(runSearch, DEBOUNCE_DELAY_MS);

  const observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting) && renderedCursor < filteredProducts.length) {
        renderNextBatch();
      }
    },
    { rootMargin: '200px 0px' }
  );

  try {
    const response = await fetch('../data/products.json');
    allProducts = await response.json();

    const t0 = performance.now();
    resetAndRender(allProducts);
    window.__JS_BENCH__.initialRenderMs = performance.now() - t0;
    window.__JS_BENCH__.ready = true;

    observer.observe(sentinel);
  } catch (err) {
    resultStatus.textContent = 'Gagal memuat data produk.';
    console.error(err);
  }

  // Full optimization: 300ms debounce on search input
  searchInput.addEventListener('input', debouncedSearch);
  categorySelect.addEventListener('change', runSearch);
})();
