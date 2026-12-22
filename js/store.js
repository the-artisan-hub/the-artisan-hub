// js/store.js — Storefront Catalog, Filtering, Product Modal & Cart
import { auth, db, googleProvider } from "./firebase-config.js";
import {
  collection,
  getDocs,
  addDoc,
  query,
  where,
  orderBy,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

// DOM Refs
const categoryPills = document.getElementById("category-pills");
const searchInput = document.getElementById("search-input");
const productGrid = document.getElementById("product-grid");

const detailBackdrop = document.getElementById("detail-modal-backdrop");
const closeDetailBtn = document.getElementById("close-detail-modal");
const detailContent = document.getElementById("detail-content");

const openCartBtn = document.getElementById("open-cart-btn");
const closeCartBtn = document.getElementById("close-cart-btn");
const cartBackdrop = document.getElementById("cart-backdrop");
const cartDrawer = document.getElementById("cart-drawer");
const cartItemsEl = document.getElementById("cart-items");
const cartCountEl = document.getElementById("cart-count");
const cartSubtotalEl = document.getElementById("cart-subtotal");
const checkoutBtn = document.getElementById("checkout-btn");

const CART_KEY = "artisan-hub-cart";

let categories = [];
let products = [];
let activeCategory = "all";
let searchTerm = "";
let cart = loadCart();

function loadCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY)) || [];
  } catch {
    return [];
  }
}

function saveCart() {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  renderCart();
}

// --- LOAD DATA ---
async function initStore() {
  try {
    const [catSnap, prodSnap] = await Promise.all([
      getDocs(query(collection(db, "categories"), orderBy("sort_order", "asc"))),
      getDocs(query(collection(db, "products"), where("is_listed", "==", true)))
    ]);

    categories = catSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((c) => c.is_active !== false);

    products = prodSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    renderCategoryPills();
    renderProducts();
    renderCart();
  } catch (err) {
    productGrid.innerHTML = `<div class="empty-state" style="color:var(--status-danger-text);">Unable to load products: ${err.message}</div>`;
  }
}

function renderCategoryPills() {
  categoryPills.innerHTML =
    `<button class="cat-pill ${activeCategory === "all" ? "active" : ""}" data-cat="all">All</button>` +
    categories
      .map(
        (c) =>
          `<button class="cat-pill ${activeCategory === c.id ? "active" : ""}" data-cat="${c.id}">${c.name}</button>`
      )
      .join("");

  categoryPills.querySelectorAll(".cat-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeCategory = btn.dataset.cat;
      categoryPills.querySelectorAll(".cat-pill").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      renderProducts();
    });
  });
}

searchInput.addEventListener("input", (e) => {
  searchTerm = e.target.value.trim().toLowerCase();
  renderProducts();
});

function renderProducts() {
  const filtered = products.filter((p) => {
    const matchesCat = activeCategory === "all" || p.category_id === activeCategory;
    const matchesSearch =
      !searchTerm ||
      (p.name || "").toLowerCase().includes(searchTerm) ||
      (p.category_name || "").toLowerCase().includes(searchTerm) ||
      (p.sku || "").toLowerCase().includes(searchTerm);
    return matchesCat && matchesSearch;
  });

  if (!filtered.length) {
    productGrid.innerHTML = `<div class="empty-state">No products found matching your selection.</div>`;
    return;
  }

  productGrid.innerHTML = filtered
    .map((p) => {
      const thumb = (p.images && p.images[0]) || "assets/logo.png";
      const outOfStock = !p.is_made_to_order && (p.stock ?? 0) <= 0;
      const badgeHtml = p.is_made_to_order
        ? `<span class="badge badge-warn card-badge">Made to Order</span>`
        : outOfStock
          ? `<span class="badge badge-danger card-badge">Out of Stock</span>`
          : "";

      return `
      <article class="surface-card product-card">
        <div class="card-img-wrap" data-open-prod="${p.id}">
          <img src="${thumb}" alt="${p.name}" loading="lazy" />
          ${badgeHtml}
        </div>
        <div class="card-body">
          <div class="card-cat">${p.category_name || "Crochet"}</div>
          <h3 class="card-title" data-open-prod="${p.id}">${p.name}</h3>
          <div class="card-footer">
            <span class="card-price">₹${p.price ?? 0}</span>
            <button
              class="btn btn-primary"
              style="padding:7px 12px;font-size:0.84rem;"
              data-add-cart="${p.id}"
              ${outOfStock ? "disabled" : ""}
            >
              ${outOfStock ? "Sold Out" : "Add to Cart"}
            </button>
          </div>
        </div>
      </article>`;
    })
    .join("");

  productGrid.querySelectorAll("[data-open-prod]").forEach((el) => {
    el.addEventListener("click", () => openProductDetail(el.dataset.openProd));
  });

  productGrid.querySelectorAll("[data-add-cart]").forEach((btn) => {
    btn.addEventListener("click", () => addToCart(btn.dataset.addCart));
  });
}

// --- PRODUCT DETAIL MODAL ---
function openProductDetail(id) {
  const p = products.find((item) => item.id === id);
  if (!p) return;

  const imgs = Array.isArray(p.images) && p.images.length ? p.images : ["assets/logo.png"];
  const outOfStock = !p.is_made_to_order && (p.stock ?? 0) <= 0;
  const stockText = p.is_made_to_order
    ? `<span class="badge badge-warn">Made to Order</span>`
    : outOfStock
      ? `<span class="badge badge-danger">Out of Stock</span>`
      : `<span class="badge badge-ok">${p.stock} available</span>`;

  detailContent.innerHTML = `
    <div class="detail-grid">
      <div>
        <img id="detail-main-img" src="${imgs[0]}" alt="${p.name}" class="detail-main-img" />
        ${
          imgs.length > 1
            ? `<div class="detail-thumbs">
                ${imgs
                  .map(
                    (url, i) =>
                      `<img src="${url}" alt="View ${i + 1}" class="${i === 0 ? "active" : ""}" data-thumb-src="${url}" />`
                  )
                  .join("")}
              </div>`
            : ""
        }
      </div>
      <div>
        <div class="card-cat" style="margin-bottom:4px;">${p.category_name || "Crochet"}</div>
        <h2 style="margin:0 0 8px;">${p.name}</h2>
        <div style="font-size:1.35rem;font-weight:800;margin-bottom:10px;">₹${p.price ?? 0}</div>
        <div style="margin-bottom:14px;">${stockText}</div>
        <p style="color:var(--text-muted);white-space:pre-line;margin:0 0 20px;">
          ${p.description || "Handcrafted crochet piece made with care."}
        </p>
        <button
          id="modal-add-cart-btn"
          class="btn btn-primary"
          style="width:100%;"
          ${outOfStock ? "disabled" : ""}
        >
          ${outOfStock ? "Out of Stock" : "Add to Cart"}
        </button>
      </div>
    </div>
  `;

  detailContent.querySelectorAll("[data-thumb-src]").forEach((thumb) => {
    thumb.addEventListener("click", () => {
      document.getElementById("detail-main-img").src = thumb.dataset.thumbSrc;
      detailContent.querySelectorAll("[data-thumb-src]").forEach((t) => t.classList.remove("active"));
      thumb.classList.add("active");
    });
  });

  const modalAddBtn = document.getElementById("modal-add-cart-btn");
  if (modalAddBtn && !outOfStock) {
    modalAddBtn.addEventListener("click", () => {
      addToCart(p.id);
      closeDetailModal();
      openCart();
    });
  }

  detailBackdrop.classList.add("open");
}

function closeDetailModal() {
  detailBackdrop.classList.remove("open");
}

closeDetailBtn.addEventListener("click", closeDetailModal);
detailBackdrop.addEventListener("click", (e) => {
  if (e.target === detailBackdrop) closeDetailModal();
});

// --- CART ---
function addToCart(productId) {
  const p = products.find((item) => item.id === productId);
  if (!p) return;

  const existing = cart.find((item) => item.id === productId);
  const maxStock = p.is_made_to_order ? 99 : p.stock ?? 0;

  if (existing) {
    if (existing.qty >= maxStock) {
      alert(`Only ${maxStock} unit(s) available in stock.`);
      return;
    }
    existing.qty += 1;
  } else {
    cart.push({
      id: p.id,
      name: p.name,
      price: Number(p.price) || 0,
      image: (p.images && p.images[0]) || "assets/logo.png",
      qty: 1,
      maxStock
    });
  }
  saveCart();
  openCart();
}

function updateQty(productId, delta) {
  const item = cart.find((i) => i.id === productId);
  if (!item) return;
  const next = item.qty + delta;
  if (next <= 0) {
    cart = cart.filter((i) => i.id !== productId);
  } else if (next <= item.maxStock) {
    item.qty = next;
  }
  saveCart();
}

function renderCart() {
  const totalCount = cart.reduce((sum, i) => sum + i.qty, 0);
  const subtotal = cart.reduce((sum, i) => sum + i.price * i.qty, 0);

  cartCountEl.textContent = totalCount;
  cartSubtotalEl.textContent = `₹${subtotal}`;
  checkoutBtn.disabled = cart.length === 0;

  if (!cart.length) {
    cartItemsEl.innerHTML = `<div style="text-align:center;color:var(--text-muted);padding:32px 0;">Your cart is empty.</div>`;
    return;
  }

  cartItemsEl.innerHTML = cart
    .map(
      (item) => `
      <div class="cart-item">
        <img src="${item.image}" alt="${item.name}" />
        <div class="cart-item-info">
          <div class="cart-item-name">${item.name}</div>
          <div class="cart-item-price">₹${item.price} each</div>
          <div class="cart-qty-row">
            <button class="qty-btn" data-cart-dec="${item.id}">−</button>
            <span>${item.qty}</span>
            <button class="qty-btn" data-cart-inc="${item.id}">+</button>
            <button class="btn btn-outline" style="margin-left:auto;padding:2px 8px;font-size:0.74rem;color:var(--status-danger-text);" data-cart-rem="${item.id}">Remove</button>
          </div>
        </div>
      </div>`
    )
    .join("");

  cartItemsEl.querySelectorAll("[data-cart-dec]").forEach((b) =>
    b.addEventListener("click", () => updateQty(b.dataset.cartDec, -1))
  );
  cartItemsEl.querySelectorAll("[data-cart-inc]").forEach((b) =>
    b.addEventListener("click", () => updateQty(b.dataset.cartInc, 1))
  );
  cartItemsEl.querySelectorAll("[data-cart-rem]").forEach((b) =>
    b.addEventListener("click", () => {
      cart = cart.filter((i) => i.id !== b.dataset.cartRem);
      saveCart();
    })
  );
}

function openCart() {
  cartDrawer.classList.add("open");
  cartBackdrop.classList.add("open");
}

function closeCart() {
  cartDrawer.classList.remove("open");
  cartBackdrop.classList.remove("open");
}

openCartBtn.addEventListener("click", openCart);
closeCartBtn.addEventListener("click", closeCart);
cartBackdrop.addEventListener("click", closeCart);

// --- CHECKOUT & OFFLINE UPI FLOW ---
const checkoutBackdrop = document.getElementById("checkout-backdrop");
const closeCheckoutBtn = document.getElementById("close-checkout-modal");
const checkoutError = document.getElementById("checkout-error");

const stepAuth = document.getElementById("checkout-step-auth");
const stepPay = document.getElementById("checkout-step-pay");
const stepDone = document.getElementById("checkout-step-done");

const googleSigninBtn = document.getElementById("google-signin-btn");
const buyerAuthForm = document.getElementById("buyer-auth-form");
const buyerSignupBtn = document.getElementById("buyer-signup-btn");
const buyerEmailDisplay = document.getElementById("buyer-email-display");

const checkoutForm = document.getElementById("checkout-form");
const checkoutTotalDisplay = document.getElementById("checkout-total-display");
const placeOrderBtn = document.getElementById("place-order-btn");
const confirmedOrderId = document.getElementById("confirmed-order-id");
const doneContinueBtn = document.getElementById("done-continue-btn");
const shipPhoneInput = document.getElementById("ship-phone");
const shipPincodeInput = document.getElementById("ship-pincode");

shipPhoneInput.addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
});

shipPincodeInput.addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
});

let currentUser = null;

const buyerSignoutBtn = document.getElementById("buyer-signout-btn");
let afterAuthAction = "checkout"; // "checkout" | "orders"

function showCheckoutError(msg) {
  checkoutError.textContent = msg;
  checkoutError.style.display = "block";
}

function clearCheckoutError() {
  checkoutError.style.display = "none";
}

function showStep(stepEl) {
  [stepAuth, stepPay, stepDone].forEach((s) => s.classList.remove("active"));
  stepEl.classList.add("active");
}

function openCheckout() {
  if (!cart.length) return;
  closeCart();
  clearCheckoutError();
  const subtotal = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
  checkoutTotalDisplay.textContent = `₹${subtotal}`;
  afterAuthAction = "checkout";
  if (currentUser) {
    buyerEmailDisplay.textContent = currentUser.email || "Buyer";
    showStep(stepPay);
  } else {
    showStep(stepAuth);
  }
  checkoutBackdrop.classList.add("open");
}

function closeCheckout() {
  checkoutBackdrop.classList.remove("open");
}

onAuthStateChanged(auth, (user) => {
  currentUser = user;
  if (buyerSignoutBtn) {
    buyerSignoutBtn.style.display = user ? "inline-flex" : "none";
  }

  if (checkoutBackdrop.classList.contains("open") && stepAuth.classList.contains("active") && user) {
    clearCheckoutError();
    if (afterAuthAction === "orders") {
      afterAuthAction = "checkout";
      closeCheckout();
      openMyOrders();
    } else {
      buyerEmailDisplay.textContent = user.email || "Buyer";
      showStep(stepPay);
    }
  }
});

if (buyerSignoutBtn) {
  buyerSignoutBtn.addEventListener("click", async () => {
    await signOut(auth);
    ordersModalBackdrop.classList.remove("open");
    closeCheckout();
  });
}

checkoutBtn.addEventListener("click", openCheckout);
closeCheckoutBtn.addEventListener("click", closeCheckout);
doneContinueBtn.addEventListener("click", closeCheckout);

googleSigninBtn.addEventListener("click", async () => {
  clearCheckoutError();
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (err) {
    showCheckoutError(err.message || "Google sign-in failed.");
  }
});

buyerAuthForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearCheckoutError();
  try {
    await signInWithEmailAndPassword(
      auth,
      document.getElementById("buyer-email").value.trim(),
      document.getElementById("buyer-password").value
    );
  } catch (err) {
    showCheckoutError(err.message || "Sign-in failed.");
  }
});

buyerSignupBtn.addEventListener("click", async () => {
  clearCheckoutError();
  const email = document.getElementById("buyer-email").value.trim();
  const pass = document.getElementById("buyer-password").value;
  if (!email || pass.length < 6) {
    showCheckoutError("Enter a valid email and a password of at least 6 characters.");
    return;
  }
  try {
    await createUserWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    showCheckoutError(err.message || "Account creation failed.");
  }
});

checkoutForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearCheckoutError();
  if (!currentUser) {
    showStep(stepAuth);
    return;
  }
  const phoneVal = shipPhoneInput.value.trim();
  const pincodeVal = shipPincodeInput.value.trim();

  if (!/^\d{10}$/.test(phoneVal)) {
    showCheckoutError("Please enter a valid 10-digit numeric mobile number.");
    return;
  }
  if (!/^\d{6}$/.test(pincodeVal)) {
    showCheckoutError("Please enter a valid 6-digit numeric pincode.");
    return;
  }

  placeOrderBtn.disabled = true;
  placeOrderBtn.textContent = "Placing Order...";

  const subtotal = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
  const orderPayload = {
    user_id: currentUser.uid,
    buyer_email: currentUser.email || "",
    items: cart.map((i) => ({
      product_id: i.id,
      name: i.name,
      price: i.price,
      qty: i.qty,
      line_total: i.price * i.qty
    })),
    subtotal,
    total: subtotal,
    shipping: {
      name: document.getElementById("ship-name").value.trim(),
      phone: document.getElementById("ship-phone").value.trim(),
      address: document.getElementById("ship-address").value.trim(),
      city: document.getElementById("ship-city").value.trim(),
      pincode: document.getElementById("ship-pincode").value.trim()
    },
    payment_method: "UPI (Offline QR)",
    upi_ref: document.getElementById("upi-ref").value.trim(),
    order_status: "Pending Payment",
    payment_status: "Pending",
    created_at: serverTimestamp()
  };

  try {
    const docRef = await addDoc(collection(db, "orders"), orderPayload);
    confirmedOrderId.textContent = docRef.id.slice(0, 8).toUpperCase();
    cart = [];
    saveCart();
    checkoutForm.reset();
    showStep(stepDone);
  } catch (err) {
    showCheckoutError("Could not place order: " + err.message);
  } finally {
    placeOrderBtn.disabled = false;
    placeOrderBtn.textContent = "Place Order (Pending Payment Verification)";
  }
});

initStore();
// --- MY ORDERS (BUYER STATUS TRACKER) ---
const myOrdersBtn = document.getElementById("my-orders-btn");
const ordersModalBackdrop = document.getElementById("orders-modal-backdrop");
const closeOrdersModalBtn = document.getElementById("close-orders-modal");
const myOrdersList = document.getElementById("my-orders-list");
const ordersSubtitle = document.getElementById("orders-subtitle");

function statusBadgeClass(status) {
  const s = (status || "").toLowerCase();
  if (s.includes("delivered") || s.includes("confirmed") || s === "paid") return "badge-ok";
  if (s.includes("cancel") || s.includes("reject") || s.includes("reversed")) return "badge-danger";
  return "badge-warn";
}

async function openMyOrders() {
  ordersModalBackdrop.classList.add("open");

  if (!currentUser) {
    ordersSubtitle.textContent = "Please sign in to view your orders.";
    myOrdersList.innerHTML = `
      <div style="text-align:center;padding:16px 0;">
        <button type="button" id="orders-signin-trigger" class="btn btn-primary">Sign In / Create Account</button>
      </div>`;
    document.getElementById("orders-signin-trigger").addEventListener("click", () => {
      ordersModalBackdrop.classList.remove("open");
      clearCheckoutError();
      afterAuthAction = "orders";
      showStep(stepAuth);
      checkoutBackdrop.classList.add("open");
    });
    return;
  }

  ordersSubtitle.textContent = `Signed in as ${currentUser.email || "Buyer"}`;
  myOrdersList.innerHTML = `<div style="text-align:center;color:var(--text-muted);padding:16px 0;">Loading your orders...</div>`;

  try {
    const q = query(
      collection(db, "orders"),
      where("user_id", "==", currentUser.uid)
    );
    const snap = await getDocs(q);

    if (snap.empty) {
      myOrdersList.innerHTML = `<div style="text-align:center;color:var(--text-muted);padding:16px 0;">You haven't placed any orders yet.</div>`;
      return;
    }

    const orders = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0));

    myOrdersList.innerHTML = orders
      .map((o) => {
        const shortId = o.id.slice(0, 8).toUpperCase();
        const dateStr = o.created_at?.toDate
          ? o.created_at.toDate().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })
          : "Just now";
        const itemsSummary = (o.items || [])
          .map((i) => `${i.name} × ${i.qty}`)
          .join(", ");
const hasShipment = o.courier_name || o.awb_number;
        const shipmentHtml = hasShipment
          ? `<div style="font-size:0.82rem;background:var(--bg-muted);padding:6px 10px;border-radius:var(--radius-sm);margin:6px 0;">
               🚚 <strong>${o.courier_name || "Courier"}</strong>${o.awb_number ? ` — AWB: <code>${o.awb_number}</code>` : ""}
             </div>`
          : "";
        const payStatus = o.payment_status || "Pending";
        const ordStatus = o.order_status || "Pending Payment";

        return `
        <div class="surface-card" style="padding:12px 14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
            <strong>#${shortId}</strong>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <span class="badge ${statusBadgeClass(payStatus)}">Payment: ${payStatus}</span>
              <span class="badge ${statusBadgeClass(ordStatus)}">Order: ${ordStatus}</span>
            </div>
          </div>
          <div style="font-size:0.84rem;color:var(--text-muted);margin-bottom:4px;">${itemsSummary}</div>
          ${shipmentHtml}
          <div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-top:6px;">
            <span style="color:var(--text-muted);">${dateStr}</span>
            <strong>₹${o.total ?? 0}</strong>
          </div>
        </div>`;
      })
      .join("");
  } catch (err) {
    myOrdersList.innerHTML = `<div style="color:var(--status-danger-text);font-size:0.86rem;">Failed to load orders: ${err.message}</div>`;
  }
}

myOrdersBtn.addEventListener("click", openMyOrders);
closeOrdersModalBtn.addEventListener("click", () => ordersModalBackdrop.classList.remove("open"));
ordersModalBackdrop.addEventListener("click", (e) => {
  if (e.target === ordersModalBackdrop) ordersModalBackdrop.classList.remove("open");
});