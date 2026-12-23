// js/admin.js — Admin Auth Gate, Navigation & Categories CRUD
import { auth, db, ADMIN_UID, CLOUDINARY_CONFIG } from "./firebase-config.js";
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  query,
  orderBy,
  serverTimestamp,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// DOM Refs
const authGate = document.getElementById("auth-gate");
const adminShell = document.getElementById("admin-shell");
const loginForm = document.getElementById("login-form");
const authError = document.getElementById("auth-error");
const loginBtn = document.getElementById("login-btn");
const logoutBtn = document.getElementById("logout-btn");
const adminEmailBadge = document.getElementById("admin-email-badge");

const sidebar = document.getElementById("sidebar");
const mobileMenuBtn = document.getElementById("mobile-menu-btn");
const topbarTitle = document.getElementById("topbar-title");
const navItems = document.querySelectorAll(".nav-item");
const viewPanels = document.querySelectorAll(".view-panel");

// Category DOM Refs
const categoriesTbody = document.getElementById("categories-tbody");
const addCategoryBtn = document.getElementById("add-category-btn");
const categoryModal = document.getElementById("category-modal");
const catModalTitle = document.getElementById("cat-modal-title");
const closeCatModal = document.getElementById("close-cat-modal");
const cancelCatBtn = document.getElementById("cancel-cat-btn");
const categoryForm = document.getElementById("category-form");
const catIdInput = document.getElementById("cat-id");
const catNameInput = document.getElementById("cat-name");
const catOrderInput = document.getElementById("cat-order");
const catActiveInput = document.getElementById("cat-active");
const saveCatBtn = document.getElementById("save-cat-btn");

let categoriesCache = [];

function showAuthError(msg) {
  authError.textContent = msg;
  authError.style.display = "block";
}

function makeSlug(text) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// --- AUTH GATE ---
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  authError.style.display = "none";
  loginBtn.disabled = true;
  loginBtn.textContent = "Signing in...";

  try {
    await signInWithEmailAndPassword(
      auth,
      document.getElementById("admin-email").value.trim(),
      document.getElementById("admin-password").value
    );
  } catch (err) {
    showAuthError(err.message || "Sign-in failed.");
  } finally {
    loginBtn.disabled = false;
    loginBtn.textContent = "Sign In";
  }
});

logoutBtn.addEventListener("click", () => signOut(auth));

let ordersUnsubscribe = null;
let messagesUnsubscribe = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    if (ordersUnsubscribe) {
      ordersUnsubscribe();
      ordersUnsubscribe = null;
    }
    if (messagesUnsubscribe) {
      messagesUnsubscribe();
      messagesUnsubscribe = null;
    }
    authGate.style.display = "flex";
    adminShell.style.display = "none";
    return;
  }

  if (user.uid !== ADMIN_UID) {
    signOut(auth);
    showAuthError("Access denied. This account is not authorized as Admin.");
    authGate.style.display = "flex";
    adminShell.style.display = "none";
    return;
  }

  authGate.style.display = "none";
  adminShell.style.display = "flex";
  adminEmailBadge.textContent = user.email || "Admin";
  loadCategories();
  loadProducts();
  loadOrders();
  loadMessages();
});

// --- NAVIGATION ---
const VIEW_TITLES = {
  categories: "Categories",
  products: "Products",
  inventory: "Inventory",
  orders: "Orders",
  reports: "Reports",
  messages: "Messages"
};

navItems.forEach((btn) => {
  btn.addEventListener("click", () => {
    const view = btn.dataset.view;
    navItems.forEach((b) => b.classList.remove("active"));
    viewPanels.forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`view-${view}`).classList.add("active");
    topbarTitle.textContent = VIEW_TITLES[view] || "Admin";
    sidebar.classList.remove("open");
  });
});

mobileMenuBtn.addEventListener("click", () => {
  sidebar.classList.toggle("open");
});

// --- CATEGORIES CRUD ---
async function loadCategories() {
  try {
    const q = query(collection(db, "categories"), orderBy("sort_order", "asc"));
    const snap = await getDocs(q);
    categoriesCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderCategories();
  } catch (err) {
    categoriesTbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--status-danger-text);">Failed to load categories: ${err.message}</td></tr>`;
  }
}

function renderCategories() {
  if (!categoriesCache.length) {
    categoriesTbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">No categories yet. Click "+ Add Category" to create your first one.</td></tr>`;
    return;
  }

  categoriesTbody.innerHTML = categoriesCache
    .map(
      (cat) => `
      <tr>
        <td>${cat.sort_order ?? 0}</td>
        <td><strong>${cat.name}</strong></td>
        <td style="color:var(--text-muted);">${cat.slug || "-"}</td>
        <td>
          <span class="badge ${cat.is_active ? "badge-ok" : "badge-warn"}">
            ${cat.is_active ? "Visible" : "Hidden"}
          </span>
        </td>
        <td style="text-align:right;white-space:nowrap;">
          <button class="btn btn-outline" style="padding:5px 10px;font-size:0.8rem;" data-edit="${cat.id}">Edit</button>
          <button class="btn btn-outline" style="padding:5px 10px;font-size:0.8rem;color:var(--status-danger-text);" data-delete="${cat.id}">Delete</button>
        </td>
      </tr>`
    )
    .join("");

  categoriesTbody.querySelectorAll("[data-edit]").forEach((btn) => {
    btn.addEventListener("click", () => openEditModal(btn.dataset.edit));
  });

  categoriesTbody.querySelectorAll("[data-delete]").forEach((btn) => {
    btn.addEventListener("click", () => handleDeleteCategory(btn.dataset.delete));
  });
}

function openAddModal() {
  catModalTitle.textContent = "Add Category";
  catIdInput.value = "";
  catNameInput.value = "";
  catOrderInput.value = categoriesCache.length + 1;
  catActiveInput.checked = true;
  categoryModal.classList.add("open");
}

function openEditModal(id) {
  const cat = categoriesCache.find((c) => c.id === id);
  if (!cat) return;
  catModalTitle.textContent = "Edit Category";
  catIdInput.value = cat.id;
  catNameInput.value = cat.name || "";
  catOrderInput.value = cat.sort_order ?? 0;
  catActiveInput.checked = cat.is_active !== false;
  categoryModal.classList.add("open");
}

function closeModal() {
  categoryModal.classList.remove("open");
}

addCategoryBtn.addEventListener("click", openAddModal);
closeCatModal.addEventListener("click", closeModal);
cancelCatBtn.addEventListener("click", closeModal);

categoryForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  saveCatBtn.disabled = true;
  saveCatBtn.textContent = "Saving...";

  const id = catIdInput.value;
  const name = catNameInput.value.trim();
  const payload = {
    name,
    slug: makeSlug(name),
    sort_order: Number(catOrderInput.value) || 0,
    is_active: catActiveInput.checked,
    updated_at: serverTimestamp()
  };

  try {
    if (id) {
      await updateDoc(doc(db, "categories", id), payload);
    } else {
      await addDoc(collection(db, "categories"), {
        ...payload,
        created_at: serverTimestamp()
      });
    }
    closeModal();
    await loadCategories();
  } catch (err) {
    alert("Error saving category: " + err.message);
  } finally {
    saveCatBtn.disabled = false;
    saveCatBtn.textContent = "Save Category";
  }
});

async function handleDeleteCategory(id) {
  const cat = categoriesCache.find((c) => c.id === id);
  if (!confirm(`Delete category "${cat?.name || ""}"?`)) return;
  try {
    await deleteDoc(doc(db, "categories", id));
    await loadCategories();
  } catch (err) {
    alert("Error deleting category: " + err.message);
  }
}
// --- PRODUCTS CRUD & CLOUDINARY UPLOADER ---
const productsTbody = document.getElementById("products-tbody");
const addProductBtn = document.getElementById("add-product-btn");
const productModal = document.getElementById("product-modal");
const prodModalTitle = document.getElementById("prod-modal-title");
const closeProdModal = document.getElementById("close-prod-modal");
const cancelProdBtn = document.getElementById("cancel-prod-btn");
const productForm = document.getElementById("product-form");

const prodIdInput = document.getElementById("prod-id");
const prodNameInput = document.getElementById("prod-name");
const prodCategorySelect = document.getElementById("prod-category");
const prodSkuInput = document.getElementById("prod-sku");
const prodPriceInput = document.getElementById("prod-price");
const prodStockInput = document.getElementById("prod-stock");
const prodDescInput = document.getElementById("prod-desc");
const prodImagesInput = document.getElementById("prod-images");
const prodMtoInput = document.getElementById("prod-mto");
const prodListedInput = document.getElementById("prod-listed");
const uploadStatus = document.getElementById("upload-status");
const imagePreviewStrip = document.getElementById("image-preview-strip");
const saveProdBtn = document.getElementById("save-prod-btn");

let productsCache = [];
let currentProductImages = [];

function populateCategoryDropdown(selectedId = "") {
  prodCategorySelect.innerHTML = `<option value="">Select category...</option>` +
    categoriesCache
      .map((c) => `<option value="${c.id}" ${c.id === selectedId ? "selected" : ""}>${c.name}</option>`)
      .join("");
}

function renderImagePreviews() {
  imagePreviewStrip.innerHTML = currentProductImages
    .map(
      (url, i) => `
      <div class="preview-item">
        <img src="${url}" alt="Product image ${i + 1}" />
        <button type="button" class="preview-remove" data-remove-img="${i}" title="Remove">✕</button>
      </div>`
    )
    .join("");

  imagePreviewStrip.querySelectorAll("[data-remove-img]").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentProductImages.splice(Number(btn.dataset.removeImg), 1);
      renderImagePreviews();
    });
  });
}

// Client-side Canvas compressor -> WebP (max 1000px)
function compressImageToWebP(file, maxDim = 1000, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.onload = (ev) => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("Compression failed."))),
          "image/webp",
          quality
        );
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function uploadToCloudinary(webpBlob, originalName) {
  const formData = new FormData();
  const baseName = originalName.replace(/\.[^.]+$/, "");
  formData.append("file", webpBlob, `${baseName}.webp`);
  formData.append("upload_preset", CLOUDINARY_CONFIG.uploadPreset);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CONFIG.cloudName}/image/upload`,
    { method: "POST", body: formData }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Cloudinary upload failed: ${errText}`);
  }
  const data = await res.json();
  return data.secure_url;
}

prodImagesInput.addEventListener("change", async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;

  saveProdBtn.disabled = true;
  uploadStatus.textContent = `Compressing & uploading ${files.length} image(s)...`;

  try {
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        throw new Error(`"${file.name}" exceeds the 5 MB limit.`);
      }
      const webpBlob = await compressImageToWebP(file);
      const url = await uploadToCloudinary(webpBlob, file.name);
      currentProductImages.push(url);
    }
    uploadStatus.textContent = `Uploaded ${files.length} image(s) successfully.`;
    renderImagePreviews();
  } catch (err) {
    uploadStatus.textContent = `Error: ${err.message}`;
  } finally {
    prodImagesInput.value = "";
    saveProdBtn.disabled = false;
  }
});

async function loadProducts() {
  try {
    const q = query(collection(db, "products"), orderBy("created_at", "desc"));
    const snap = await getDocs(q);
    productsCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderProducts();
  } catch (err) {
    productsTbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--status-danger-text);">Failed to load products: ${err.message}</td></tr>`;
  }
}

function renderProducts() {
  if (!productsCache.length) {
    productsTbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);">No products yet. Click "+ Add Product" to create your first item.</td></tr>`;
    return;
  }

  productsTbody.innerHTML = productsCache
    .map((p) => {
      const thumb = (p.images && p.images[0]) || "assets/logo.png";
      const stockBadge = p.is_made_to_order
        ? `<span class="badge badge-warn">Made to Order</span>`
        : p.stock > 0
          ? `<span class="badge badge-ok">${p.stock} in stock</span>`
          : `<span class="badge badge-danger">Out of stock</span>`;

      return `
      <tr>
        <td><img src="${thumb}" alt="${p.name}" class="prod-thumb" /></td>
        <td>
          <strong>${p.name}</strong>
          ${p.sku ? `<div style="font-size:0.75rem;color:var(--text-muted);">${p.sku}</div>` : ""}
        </td>
        <td>${p.category_name || "-"}</td>
        <td>₹${p.price ?? 0}</td>
        <td>${stockBadge}</td>
        <td>
          <span class="badge ${p.is_listed ? "badge-ok" : "badge-warn"}">
            ${p.is_listed ? "Listed" : "Hidden"}
          </span>
        </td>
        <td style="text-align:right;white-space:nowrap;">
          <button class="btn btn-outline" style="padding:5px 10px;font-size:0.8rem;" data-edit-prod="${p.id}">Edit</button>
          <button class="btn btn-outline" style="padding:5px 10px;font-size:0.8rem;color:var(--status-danger-text);" data-delete-prod="${p.id}">Delete</button>
        </td>
      </tr>`;
    })
    .join("");

  productsTbody.querySelectorAll("[data-edit-prod]").forEach((btn) => {
    btn.addEventListener("click", () => openEditProductModal(btn.dataset.editProd));
  });

  productsTbody.querySelectorAll("[data-delete-prod]").forEach((btn) => {
    btn.addEventListener("click", () => handleDeleteProduct(btn.dataset.deleteProd));
  });
  renderInventory();
}

function openAddProductModal() {
  prodModalTitle.textContent = "Add Product";
  prodIdInput.value = "";
  prodNameInput.value = "";
  populateCategoryDropdown();
  prodSkuInput.value = "";
  prodPriceInput.value = "";
  prodStockInput.value = 1;
  prodDescInput.value = "";
  prodMtoInput.checked = false;
  prodListedInput.checked = true;
  currentProductImages = [];
  uploadStatus.textContent = "";
  renderImagePreviews();
  productModal.classList.add("open");
}

function openEditProductModal(id) {
  const p = productsCache.find((item) => item.id === id);
  if (!p) return;
  prodModalTitle.textContent = "Edit Product";
  prodIdInput.value = p.id;
  prodNameInput.value = p.name || "";
  populateCategoryDropdown(p.category_id || "");
  prodSkuInput.value = p.sku || "";
  prodPriceInput.value = p.price ?? 0;
  prodStockInput.value = p.stock ?? 0;
  prodDescInput.value = p.description || "";
  prodMtoInput.checked = Boolean(p.is_made_to_order);
  prodListedInput.checked = p.is_listed !== false;
  currentProductImages = Array.isArray(p.images) ? [...p.images] : [];
  uploadStatus.textContent = "";
  renderImagePreviews();
  productModal.classList.add("open");
}

function closeProductModalFn() {
  productModal.classList.remove("open");
}

addProductBtn.addEventListener("click", openAddProductModal);
closeProdModal.addEventListener("click", closeProductModalFn);
cancelProdBtn.addEventListener("click", closeProductModalFn);

productForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  saveProdBtn.disabled = true;
  saveProdBtn.textContent = "Saving...";

  const id = prodIdInput.value;
  const name = prodNameInput.value.trim();
  const catId = prodCategorySelect.value;
  const catObj = categoriesCache.find((c) => c.id === catId);

  const payload = {
    name,
    slug: makeSlug(name),
    category_id: catId,
    category_name: catObj ? catObj.name : "",
    sku: prodSkuInput.value.trim(),
    price: Number(prodPriceInput.value) || 0,
    stock: Number(prodStockInput.value) || 0,
    description: prodDescInput.value.trim(),
    images: currentProductImages,
    is_made_to_order: prodMtoInput.checked,
    is_listed: prodListedInput.checked,
    updated_at: serverTimestamp()
  };

  try {
    if (id) {
      const existingProd = productsCache.find((p) => p.id === id);
      const oldStock = Number(existingProd?.stock) || 0;
      await updateDoc(doc(db, "products", id), payload);
      if (!payload.is_made_to_order) {
        await logStockMovement({
          productId: id,
          productName: payload.name,
          sku: payload.sku,
          prevStock: oldStock,
          newStock: payload.stock,
          reason: "Product edit"
        });
      }
    } else {
      const docRef = await addDoc(collection(db, "products"), {
        ...payload,
        created_at: serverTimestamp()
      });
      if (!payload.is_made_to_order && payload.stock > 0) {
        await logStockMovement({
          productId: docRef.id,
          productName: payload.name,
          sku: payload.sku,
          prevStock: 0,
          newStock: payload.stock,
          reason: "Initial stock"
        });
      }
    }
    closeProductModalFn();
    await loadProducts();
  } catch (err) {
    alert("Error saving product: " + err.message);
  } finally {
    saveProdBtn.disabled = false;
    saveProdBtn.textContent = "Save Product";
  }
});

async function handleDeleteProduct(id) {
  const p = productsCache.find((item) => item.id === id);
  if (!confirm(`Delete product "${p?.name || ""}"?`)) return;
  try {
    await deleteDoc(doc(db, "products", id));
    await loadProducts();
  } catch (err) {
    alert("Error deleting product: " + err.message);
  }
}
// --- INVENTORY QUICK-ADJUSTER ---
const inventoryTbody = document.getElementById("inventory-tbody");
const invFilterPills = document.querySelectorAll("[data-inv-filter]");
const invStatTotal = document.getElementById("inv-stat-total");
const invStatInstock = document.getElementById("inv-stat-instock");
const invStatLow = document.getElementById("inv-stat-low");
const invStatOut = document.getElementById("inv-stat-out");

let activeInvFilter = "all";

invFilterPills.forEach((pill) => {
  pill.addEventListener("click", () => {
    invFilterPills.forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    activeInvFilter = pill.dataset.invFilter;
    renderInventory();
  });
});

function renderInventory() {
  if (!inventoryTbody) return;

  // Update summary stats
  const total = productsCache.length;
  const inStock = productsCache.filter((p) => !p.is_made_to_order && (p.stock ?? 0) > 0).length;
  const lowStock = productsCache.filter((p) => !p.is_made_to_order && (p.stock ?? 0) > 0 && (p.stock ?? 0) <= 2).length;
  const outStock = productsCache.filter((p) => !p.is_made_to_order && (p.stock ?? 0) <= 0).length;

  invStatTotal.textContent = total;
  invStatInstock.textContent = inStock;
  invStatLow.textContent = lowStock;
  invStatOut.textContent = outStock;

  // Apply filter
  const filtered = productsCache.filter((p) => {
    const qty = p.stock ?? 0;
    if (activeInvFilter === "in_stock") return !p.is_made_to_order && qty > 0;
    if (activeInvFilter === "low") return !p.is_made_to_order && qty > 0 && qty <= 2;
    if (activeInvFilter === "out") return !p.is_made_to_order && qty <= 0;
    if (activeInvFilter === "mto") return Boolean(p.is_made_to_order);
    return true;
  });

  if (!filtered.length) {
    inventoryTbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">No products match this filter.</td></tr>`;
    return;
  }

  inventoryTbody.innerHTML = filtered
    .map((p) => {
      const thumb = (p.images && p.images[0]) || "assets/logo.png";
      const typeBadge = p.is_made_to_order
        ? `<span class="badge badge-warn">Made to Order</span>`
        : `<span class="badge badge-ok">Ready to Ship</span>`;

      return `
      <tr>
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            <img src="${thumb}" alt="${p.name}" class="prod-thumb" />
            <div>
              <strong>${p.name}</strong>
              <div style="font-size:0.75rem;color:var(--text-muted);">${p.category_name || "-"}${p.sku ? ` • ${p.sku}` : ""}</div>
            </div>
          </div>
        </td>
        <td>${typeBadge}</td>
        <td>
          <div class="stock-stepper">
            <button type="button" class="btn btn-outline" data-step-dec="${p.id}">−</button>
            <input type="number" class="form-control" min="0" value="${p.stock ?? 0}" data-stock-input="${p.id}" />
            <button type="button" class="btn btn-outline" data-step-inc="${p.id}">+</button>
          </div>
        </td>
        <td>
          <button type="button" class="btn btn-outline" style="padding:5px 10px;font-size:0.8rem;" data-toggle-listed="${p.id}">
            ${p.is_listed ? "Listed" : "Hidden"}
          </button>
        </td>
        <td style="text-align:right;">
          <button type="button" class="btn btn-primary" style="padding:5px 12px;font-size:0.8rem;" data-save-stock="${p.id}">
            Save
          </button>
        </td>
      </tr>`;
    })
    .join("");

  inventoryTbody.querySelectorAll("[data-step-dec]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = inventoryTbody.querySelector(`[data-stock-input="${btn.dataset.stepDec}"]`);
      inp.value = Math.max(0, (Number(inp.value) || 0) - 1);
    });
  });

  inventoryTbody.querySelectorAll("[data-step-inc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const inp = inventoryTbody.querySelector(`[data-stock-input="${btn.dataset.stepInc}"]`);
      inp.value = (Number(inp.value) || 0) + 1;
    });
  });

  inventoryTbody.querySelectorAll("[data-save-stock]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.saveStock;
      const inp = inventoryTbody.querySelector(`[data-stock-input="${id}"]`);
      const newStock = Math.max(0, Number(inp.value) || 0);
      const item = productsCache.find((p) => p.id === id);
      const oldStock = Number(item?.stock) || 0;

      btn.disabled = true;
      btn.textContent = "Saving...";
      try {
        await updateDoc(doc(db, "products", id), {
          stock: newStock,
          updated_at: serverTimestamp()
        });
        await logStockMovement({
          productId: id,
          productName: item?.name || "",
          sku: item?.sku || "",
          prevStock: oldStock,
          newStock,
          reason: "Inventory quick-adjust"
        });
        if (item) item.stock = newStock;
        renderProducts();
      } catch (err) {
        alert("Failed to update stock: " + err.message);
        btn.disabled = false;
        btn.textContent = "Save";
      }
    });
  });

  inventoryTbody.querySelectorAll("[data-toggle-listed]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.toggleListed;
      const item = productsCache.find((p) => p.id === id);
      if (!item) return;
      const nextListed = !item.is_listed;
      btn.disabled = true;
      try {
        await updateDoc(doc(db, "products", id), {
          is_listed: nextListed,
          updated_at: serverTimestamp()
        });
        item.is_listed = nextListed;
        renderProducts();
      } catch (err) {
        alert("Failed to toggle visibility: " + err.message);
        btn.disabled = false;
      }
    });
  });
}
// --- ORDERS, UPI VERIFICATION & REPORTS ---
const ordersTbody = document.getElementById("orders-tbody");
const orderFilterPills = document.querySelectorAll("[data-order-filter]");
const refreshOrdersBtn = document.getElementById("refresh-orders-btn");
const orderSearchInput = document.getElementById("order-search-input");
let orderSearchQuery = "";

if (orderSearchInput) {
  orderSearchInput.addEventListener("input", (e) => {
    orderSearchQuery = e.target.value.trim().toLowerCase();
    renderOrders();
  });
}
const repStatRevenue = document.getElementById("rep-stat-revenue");
const repStatOrders = document.getElementById("rep-stat-orders");
const repStatPending = document.getElementById("rep-stat-pending");
const repStatAov = document.getElementById("rep-stat-aov");
const exportOrdersCsvBtn = document.getElementById("export-orders-csv");
const exportInventoryCsvBtn = document.getElementById("export-inventory-csv");

let ordersCache = [];
let activeOrderFilter = "all";

orderFilterPills.forEach((pill) => {
  pill.addEventListener("click", () => {
    orderFilterPills.forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    activeOrderFilter = pill.dataset.orderFilter;
    renderOrders();
  });
});

if (refreshOrdersBtn) {
  refreshOrdersBtn.addEventListener("click", loadOrders);
}

function loadOrders() {
  if (!ordersTbody) return;
  if (ordersUnsubscribe) ordersUnsubscribe();

  ordersUnsubscribe = onSnapshot(
    collection(db, "orders"),
    (snap) => {
      ordersCache = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0));
      renderOrders();
      renderReports();
    },
    (err) => {
      ordersTbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--status-danger-text);">Failed to load orders: ${err.message}</td></tr>`;
    }
  );
}

function renderOrders() {
  if (!ordersTbody) return;

  const q = orderSearchQuery.replace(/^#/, "");

  const filtered = ordersCache.filter((o) => {
    const matchesStatus =
      activeOrderFilter === "all" ? true : o.order_status === activeOrderFilter;
    if (!matchesStatus) return false;
    if (!q) return true;

    const shortId = (o.id || "").slice(0, 8).toLowerCase();
    const fullId = (o.id || "").toLowerCase();
    const phone = String(o.shipping?.phone || "").toLowerCase();
    const awb = String(o.awb_number || "").toLowerCase();
    const name = String(o.shipping?.name || "").toLowerCase();

    return (
      shortId.includes(q) ||
      fullId.includes(q) ||
      phone.includes(q) ||
      awb.includes(q) ||
      name.includes(q)
    );
  });

  if (!filtered.length) {
    ordersTbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);">No orders match this filter.</td></tr>`;
    return;
  }

  ordersTbody.innerHTML = filtered
    .map((o) => {
      const shortId = o.id.slice(0, 8).toUpperCase();
      const dateStr = o.created_at?.toDate
        ? o.created_at.toDate().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
        : "-";
      const s = o.shipping || {};
      const itemsHtml = (o.items || [])
        .map((i) => `<div style="font-size:0.82rem;">${i.name} × ${i.qty}</div>`)
        .join("");

      const prevPay = o.payment_status || "Pending";
      const prevOrd = o.order_status || "Pending Payment";

      // Allowed payment_status options based on current state
      let allowedPay = ["Pending", "Paid", "Rejected"];
      if (prevPay === "Paid") {
        allowedPay = ["Paid", "Reversed"];
      } else if (prevPay === "Reversed") {
        allowedPay = ["Reversed"];
      }

      const payOptions = allowedPay
        .map((ps) => `<option value="${ps}" ${prevPay === ps ? "selected" : ""}>${ps}</option>`)
        .join("");

      const statusOptions = [
        "Pending Payment",
        "Confirmed",
        "Shipped",
        "Delivered",
        "Cancelled"
      ]
        .map((st) => `<option value="${st}" ${prevOrd === st ? "selected" : ""}>${st}</option>`)
        .join("");

      const payLocked = prevPay === "Reversed";

      return `
      <tr>
        <td style="white-space:nowrap;">
          <strong>#${shortId}</strong>
          <div style="font-size:0.75rem;color:var(--text-muted);">${dateStr}</div>
        </td>
        <td style="min-width:170px;">
          <strong>${s.name || "-"}</strong>
          <div style="font-size:0.78rem;color:var(--text-muted);">${s.phone || ""} ${o.buyer_email ? `• ${o.buyer_email}` : ""}</div>
          <div style="font-size:0.78rem;color:var(--text-muted);">${s.address || ""}, ${s.city || ""} ${s.pincode || ""}</div>
        </td>
        <td style="min-width:140px;">${itemsHtml || "-"}</td>
        <td style="white-space:nowrap;">
          <strong>₹${o.total ?? 0}</strong>
          <div style="font-size:0.76rem;color:var(--text-muted);">UTR: ${o.upi_ref || "Not provided"}</div>
        </td>
        <td>
          <select class="form-control" style="padding:5px 8px;font-size:0.82rem;min-width:110px;" data-pay-status="${o.id}" ${payLocked ? "disabled" : ""}>
            ${payOptions}
          </select>
        </td>
        <td>
          <select class="form-control" style="padding:5px 8px;font-size:0.82rem;min-width:145px;" data-ord-status="${o.id}" ${prevOrd === "Cancelled" && prevPay === "Reversed" ? "disabled" : ""}>
            ${statusOptions}
          </select>
        </td>
        <td style="min-width:165px;">
          <input
            type="text"
            class="form-control"
            style="padding:5px 8px;font-size:0.8rem;margin-bottom:4px;"
            placeholder="Courier (e.g., Delhivery)"
            value="${o.courier_name || ""}"
            data-courier="${o.id}"
            ${prevPay !== "Paid" || o.awb_number ? "disabled" : ""}
          />
          <input
            type="text"
            class="form-control"
            style="padding:5px 8px;font-size:0.8rem;"
            placeholder="${prevPay !== "Paid" ? "Available after Paid" : "AWB / Tracking No."}"
            value="${o.awb_number || ""}"
            data-awb="${o.id}"
            ${prevPay !== "Paid" || o.awb_number ? "disabled" : ""}
          />
        </td>
        <td style="text-align:right;">
          <button type="button" class="btn btn-primary" style="padding:5px 12px;font-size:0.8rem;" data-save-order="${o.id}" ${prevOrd === "Cancelled" && prevPay === "Reversed" ? "disabled" : ""}>
            Save
          </button>
        </td>
      </tr>`;
    })
    .join("");

  ordersTbody.querySelectorAll("[data-save-order]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.saveOrder;
      const item = ordersCache.find((o) => o.id === id);
      const prevPay = item?.payment_status || "Pending";

      let newPay = ordersTbody.querySelector(`[data-pay-status="${id}"]`).value;
      const newOrd = ordersTbody.querySelector(`[data-ord-status="${id}"]`).value;

      const existingAwb = (item?.awb_number || "").trim();
      const courierInput = ordersTbody.querySelector(`[data-courier="${id}"]`);
      const awbInput = ordersTbody.querySelector(`[data-awb="${id}"]`);

      const courierName = existingAwb
        ? (item?.courier_name || "").trim()
        : courierInput.value.trim();
      const awbNumber = existingAwb || awbInput.value.trim();

      // Rule 1: Cannot move back from Paid to Pending or Rejected
      if (prevPay === "Paid" && (newPay === "Pending" || newPay === "Rejected")) {
        alert('Once payment is marked as "Paid", it cannot be changed back to "Pending" or "Rejected".');
        return;
      }

      // Rule 2: Cannot fulfill (Confirmed / Shipped / Delivered) unless Paid
      const fulfillmentStatuses = ["Confirmed", "Shipped", "Delivered"];
      if (newPay !== "Paid" && fulfillmentStatuses.includes(newOrd)) {
        alert(`Cannot set order to "${newOrd}" while payment is "${newPay}". Mark payment as "Paid" first.`);
        return;
      }

      // Rule 3: Cannot add AWB unless payment is Paid
      if (newPay !== "Paid" && (courierName || awbNumber) && !existingAwb) {
        alert('Courier and AWB details can only be added once payment is marked as "Paid".');
        return;
      }

      // Rule 4: AWB is compulsory when marking as Shipped (or Delivered)
      if ((newOrd === "Shipped" || newOrd === "Delivered") && !awbNumber) {
        alert(`Please enter an AWB / Tracking Number before setting the order to "${newOrd}".`);
        return;
      }

      // Rule 5: Cancelling a Paid order is only allowed for stock issues -> auto-sets payment to Reversed
      if (prevPay === "Paid" && newOrd === "Cancelled") {
        const ok = confirm(
          "This order is already Paid.\n\nOnly cancel if out of stock. Proceeding will mark the order as Cancelled and set Payment Status to 'Reversed'. Continue?"
        );
        if (!ok) return;
        newPay = "Reversed";
      }

      // Rule 6: Setting payment to Reversed requires cancelling the order
      if (newPay === "Reversed" && newOrd !== "Cancelled") {
        alert('To mark payment as "Reversed", set Order Status to "Cancelled" as well.');
        return;
      }

      btn.disabled = true;
      btn.textContent = "Saving...";
      const shouldDeductStock =
        (newOrd === "Shipped" || newOrd === "Delivered") && !item?.stock_deducted;

      btn.disabled = true;
      btn.textContent = "Saving...";
      try {
        const orderUpdate = {
          payment_status: newPay,
          order_status: newOrd,
          courier_name: courierName,
          awb_number: awbNumber,
          updated_at: serverTimestamp()
        };

        if (shouldDeductStock) {
          for (const line of item?.items || []) {
            const prod = productsCache.find((p) => p.id === line.product_id);
            if (!prod || prod.is_made_to_order) continue;

            const currentStock = Number(prod.stock) || 0;
            const newStock = Math.max(0, currentStock - (Number(line.qty) || 0));

            await updateDoc(doc(db, "products", prod.id), {
              stock: newStock,
              updated_at: serverTimestamp()
            });
            await logStockMovement({
              productId: prod.id,
              productName: prod.name,
              sku: prod.sku,
              prevStock: currentStock,
              newStock,
              reason: `Order #${id.slice(0, 8).toUpperCase()} (${newOrd})`
            });
            prod.stock = newStock;
          }
          orderUpdate.stock_deducted = true;
        }

        await updateDoc(doc(db, "orders", id), orderUpdate);

        if (item) {
          item.payment_status = newPay;
          item.order_status = newOrd;
          item.courier_name = courierName;
          item.awb_number = awbNumber;
          if (shouldDeductStock) item.stock_deducted = true;
        }

        renderOrders();
        renderReports();
        if (shouldDeductStock) renderProducts(); // also refreshes Inventory tab
      } catch (err) {
        alert("Failed to update order: " + err.message);
        btn.disabled = false;
        btn.textContent = "Save";
      }
    });
  });
}

function renderReports() {
  if (!repStatRevenue) return;
  const paidOrders = ordersCache.filter(
    (o) => o.payment_status === "Paid" && o.order_status !== "Cancelled"
  );
  const revenue = paidOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const pendingCount = ordersCache.filter((o) => o.order_status === "Pending Payment").length;
  const aov = paidOrders.length ? Math.round(revenue / paidOrders.length) : 0;

  repStatRevenue.textContent = `₹${revenue}`;
  repStatOrders.textContent = ordersCache.length;
  repStatPending.textContent = pendingCount;
  repStatAov.textContent = `₹${aov}`;
}

function downloadCsv(filename, headers, rows) {
  const escape = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const csv = [
    headers.map(escape).join(","),
    ...rows.map((r) => r.map(escape).join(","))
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

if (exportOrdersCsvBtn) {
  exportOrdersCsvBtn.addEventListener("click", () => {
    const headers = [
      "Order ID",
      "Date",
      "Customer",
      "Email",
      "Phone",
      "Address",
      "City",
      "Pincode",
      "Items",
      "Total Qty",
      "Total",
      "UPI Ref",
      "Payment Status",
      "Order Status",
      "Courier",
      "AWB Number"
    ];
    const rows = ordersCache.map((o) => {
      const s = o.shipping || {};
      const dateStr = o.created_at?.toDate ? o.created_at.toDate().toISOString().slice(0, 10) : "";
      const itemsStr = (o.items || []).map((i) => `${i.name} (x${i.qty})`).join("; ");
      const totalQty = (o.items || []).reduce((sum, i) => sum + (Number(i.qty) || 0), 0);
      return [
        o.id,
        dateStr,
        s.name,
        o.buyer_email,
        s.phone,
        s.address,
        s.city,
        s.pincode,
        itemsStr,
        totalQty,
        o.total,
        o.upi_ref,
        o.payment_status,
        o.order_status,
        o.courier_name || "",
        o.awb_number || ""
      ];
    });
    downloadCsv("artisan-hub-orders.csv", headers, rows);
  });
}

if (exportInventoryCsvBtn) {
  exportInventoryCsvBtn.addEventListener("click", () => {
    const headers = ["Product ID", "Name", "SKU", "Category", "Price", "Stock", "Made to Order", "Listed"];
    const rows = productsCache.map((p) => [
      p.id,
      p.name,
      p.sku,
      p.category_name,
      p.price,
      p.stock,
      p.is_made_to_order ? "Yes" : "No",
      p.is_listed ? "Yes" : "No"
    ]);
    downloadCsv("artisan-hub-inventory.csv", headers, rows);
  });
}
async function logStockMovement({ productId, productName, sku, prevStock, newStock, reason }) {
  const delta = Number(newStock) - Number(prevStock);
  if (delta === 0) return;
  try {
    await addDoc(collection(db, "stock_ledger"), {
      product_id: productId,
      product_name: productName || "",
      sku: sku || "",
      type: delta > 0 ? "Added" : "Deducted",
      qty_change: delta,
      previous_stock: Number(prevStock),
      new_stock: Number(newStock),
      reason: reason || "Manual adjustment",
      created_at: serverTimestamp()
    });
  } catch (err) {
    console.warn("Could not write stock ledger entry:", err);
  }
}

const exportLedgerCsvBtn = document.getElementById("export-ledger-csv");
if (exportLedgerCsvBtn) {
  exportLedgerCsvBtn.addEventListener("click", async () => {
    try {
      const snap = await getDocs(collection(db, "stock_ledger"));
      const entries = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0));

      const headers = [
        "Date",
        "Product Name",
        "SKU",
        "Type",
        "Qty Change",
        "Previous Stock",
        "New Stock",
        "Reason"
      ];
      const rows = entries.map((e) => {
        const dateStr = e.created_at?.toDate
          ? e.created_at.toDate().toISOString().replace("T", " ").slice(0, 16)
          : "";
        return [
          dateStr,
          e.product_name,
          e.sku,
          e.type,
          e.qty_change > 0 ? `+${e.qty_change}` : e.qty_change,
          e.previous_stock,
          e.new_stock,
          e.reason
        ];
      });
      downloadCsv("artisan-hub-stock-ledger.csv", headers, rows);
    } catch (err) {
      alert("Failed to export stock ledger: " + err.message);
    }
  });
}
// --- MESSAGES / INQUIRIES ---
const messagesTbody = document.getElementById("messages-tbody");
const msgFilterPills = document.querySelectorAll("[data-msg-filter]");
const refreshMessagesBtn = document.getElementById("refresh-messages-btn");
const msgStatTotal = document.getElementById("msg-stat-total");
const msgStatNew = document.getElementById("msg-stat-new");
const msgStatResolved = document.getElementById("msg-stat-resolved");

let messagesCache = [];
let activeMsgFilter = "all";

msgFilterPills.forEach((pill) => {
  pill.addEventListener("click", () => {
    msgFilterPills.forEach((p) => p.classList.remove("active"));
    pill.classList.add("active");
    activeMsgFilter = pill.dataset.msgFilter;
    renderMessages();
  });
});

if (refreshMessagesBtn) {
  refreshMessagesBtn.addEventListener("click", loadMessages);
}

function loadMessages() {
  if (!messagesTbody) return;
  if (messagesUnsubscribe) messagesUnsubscribe();

  messagesUnsubscribe = onSnapshot(
    collection(db, "messages"),
    (snap) => {
      messagesCache = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0));
      renderMessages();
    },
    (err) => {
      messagesTbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--status-danger-text);">Failed to load messages: ${err.message}</td></tr>`;
    }
  );
}

function renderMessages() {
  if (!messagesTbody) return;

  const total = messagesCache.length;
  const newCount = messagesCache.filter((m) => (m.status || "New") === "New").length;
  const resolvedCount = messagesCache.filter((m) => m.status === "Resolved").length;

  if (msgStatTotal) msgStatTotal.textContent = total;
  if (msgStatNew) msgStatNew.textContent = newCount;
  if (msgStatResolved) msgStatResolved.textContent = resolvedCount;

  const filtered = messagesCache.filter((m) => {
    const status = m.status || "New";
    return activeMsgFilter === "all" ? true : status === activeMsgFilter;
  });

  if (!filtered.length) {
    messagesTbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">No messages match this filter.</td></tr>`;
    return;
  }

  messagesTbody.innerHTML = filtered
    .map((m) => {
      const dateStr = m.created_at?.toDate
        ? m.created_at.toDate().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
        : "-";
      const status = m.status || "New";
      const badgeClass =
        status === "Resolved" ? "badge-ok" : status === "Read" ? "badge-warn" : "badge-danger";

      const contactParts = [m.email, m.phone].filter(Boolean).join(" • ");

      return `
      <tr>
        <td style="white-space:nowrap;font-size:0.84rem;color:var(--text-muted);">${dateStr}</td>
        <td style="min-width:160px;">
          <strong>${m.name || "Visitor"}</strong>
          ${contactParts ? `<div style="font-size:0.78rem;color:var(--text-muted);">${contactParts}</div>` : ""}
        </td>
        <td class="msg-body-cell">
          ${m.subject ? `<div style="font-weight:600;margin-bottom:2px;">${m.subject}</div>` : ""}
          <div style="font-size:0.85rem;color:var(--text-muted);white-space:pre-line;">${m.message || "-"}</div>
        </td>
        <td><span class="badge ${badgeClass}">${status}</span></td>
        <td style="text-align:right;white-space:nowrap;">
          <select class="form-control" style="display:inline-block;width:auto;padding:4px 8px;font-size:0.8rem;margin-right:4px;" data-msg-status="${m.id}">
            <option value="New" ${status === "New" ? "selected" : ""}>New</option>
            <option value="Read" ${status === "Read" ? "selected" : ""}>Read</option>
            <option value="Resolved" ${status === "Resolved" ? "selected" : ""}>Resolved</option>
          </select>
          <button class="btn btn-outline" style="padding:4px 8px;font-size:0.8rem;color:var(--status-danger-text);" data-del-msg="${m.id}">Delete</button>
        </td>
      </tr>`;
    })
    .join("");

  messagesTbody.querySelectorAll("[data-msg-status]").forEach((sel) => {
    sel.addEventListener("change", async () => {
      const id = sel.dataset.msgStatus;
      try {
        await updateDoc(doc(db, "messages", id), {
          status: sel.value,
          updated_at: serverTimestamp()
        });
      } catch (err) {
        alert("Failed to update status: " + err.message);
      }
    });
  });

  messagesTbody.querySelectorAll("[data-del-msg]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Delete this message?")) return;
      try {
        await deleteDoc(doc(db, "messages", btn.dataset.delMsg));
      } catch (err) {
        alert("Failed to delete message: " + err.message);
      }
    });
  });
}