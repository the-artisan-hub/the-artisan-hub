// js/store.js — Storefront Catalog, Filtering, Product Modal & Cart
import { auth, db, googleProvider } from "./firebase-config.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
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
const UPI_ID = "theartisanhub1226@oksbi"; // ← Replace with your actual UPI ID
const UPI_NAME = "THE ARTISAN HUB"; // ← Replace with your actual UPI Name
const ADMIN_WHATSAPP = "919654455814"; // ← Replace with your WhatsApp number
const SITE_URL = "https://the-artisan-hub.github.io/the-artisan-hub";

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
  renderSkeletons(6);
  try {
    const [catSnap, prodSnap] = await Promise.all([
      getDocs(
        query(collection(db, "categories"), orderBy("sort_order", "asc")),
      ),
      getDocs(
        query(collection(db, "products"), where("is_listed", "==", true)),
      ),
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
    `<span class="pill-glider" aria-hidden="true"></span>` +
    `<button class="cat-pill ${activeCategory === "all" ? "active" : ""}" data-cat="all">All</button>` +
    categories
      .map(
        (c) =>
          `<button class="cat-pill ${activeCategory === c.id ? "active" : ""}" data-cat="${c.id}">${c.name}</button>`,
      )
      .join("");

  categoryPills.querySelectorAll(".cat-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeCategory = btn.dataset.cat;
      categoryPills
        .querySelectorAll(".cat-pill")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      movePillGlider();
      renderProducts();
    });
  });
  requestAnimationFrame(movePillGlider);
  setTimeout(movePillGlider, 50);
}
function movePillGlider() {
  const glider = categoryPills.querySelector(".pill-glider");
  const activeBtn = categoryPills.querySelector(".cat-pill.active");
  if (!glider || !activeBtn) return;

  glider.style.width = `${activeBtn.offsetWidth}px`;
  glider.style.height = "2.5px";
  glider.style.top = "auto";
  glider.style.bottom = "0";
  glider.style.transform = `translateX(${activeBtn.offsetLeft}px)`;

  activeBtn.scrollIntoView({
    behavior: "smooth",
    inline: "nearest",
    block: "nearest",
  });
}

window.addEventListener("resize", movePillGlider);

searchInput.addEventListener("input", (e) => {
  searchTerm = e.target.value.trim().toLowerCase();
  renderProducts();
});

const searchExpandWrap = document.getElementById("search-expand-wrap");
const searchToggleBtn = document.getElementById("search-toggle-btn");

searchToggleBtn?.addEventListener("click", () => {
  searchExpandWrap?.classList.add("expanded");
  searchInput.focus();
});

searchInput.addEventListener("blur", () => {
  if (!searchInput.value.trim()) {
    searchExpandWrap?.classList.remove("expanded");
  }
});

function renderProducts() {
  const filtered = products.filter((p) => {
    const matchesCat =
      activeCategory === "all" || p.category_id === activeCategory;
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
    .map((p, idx) => {
      const thumb = (p.images && p.images[0]) || "assets/logo.png";
      const outOfStock = !p.is_made_to_order && (p.stock ?? 0) <= 0;
      const badgeHtml = p.is_made_to_order
        ? `<span class="badge badge-warn card-badge">Made to Order</span>`
        : outOfStock
          ? `<span class="badge badge-danger card-badge">Out of Stock</span>`
          : "";

      return `
      <article class="surface-card product-card handoff-in" style="animation-delay:${Math.min(idx * 35, 280)}ms;">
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

  const imgs =
    Array.isArray(p.images) && p.images.length ? p.images : ["assets/logo.png"];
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
                      `<img src="${url}" alt="View ${i + 1}" class="${i === 0 ? "active" : ""}" data-thumb-src="${url}" />`,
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
      detailContent
        .querySelectorAll("[data-thumb-src]")
        .forEach((t) => t.classList.remove("active"));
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
  const maxStock = p.is_made_to_order ? 99 : (p.stock ?? 0);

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
      maxStock,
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
  checkoutBtn.style.display = cart.length === 0 ? "none" : "inline-flex";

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
      </div>`,
    )
    .join("");

  cartItemsEl
    .querySelectorAll("[data-cart-dec]")
    .forEach((b) =>
      b.addEventListener("click", () => updateQty(b.dataset.cartDec, -1)),
    );
  cartItemsEl
    .querySelectorAll("[data-cart-inc]")
    .forEach((b) =>
      b.addEventListener("click", () => updateQty(b.dataset.cartInc, 1)),
    );
  cartItemsEl.querySelectorAll("[data-cart-rem]").forEach((b) =>
    b.addEventListener("click", () => {
      cart = cart.filter((i) => i.id !== b.dataset.cartRem);
      saveCart();
    }),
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

const utrInputEl = document.getElementById("utr-input");
if (utrInputEl) {
  utrInputEl.addEventListener("input", (e) => {
    e.target.value = e.target.value.replace(/\D/g, "").slice(0, 12);
  });
}
// --- COPY UPI ID ---
const upiIdLabel = document.getElementById("upi-id-label");
const copyUpiBtn = document.getElementById("copy-upi-btn");

if (upiIdLabel) upiIdLabel.textContent = UPI_ID;

if (copyUpiBtn) {
  copyUpiBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(UPI_ID);
    } catch {
      // Fallback for non-HTTPS local testing
      const temp = document.createElement("textarea");
      temp.value = UPI_ID;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      temp.remove();
    }
    copyUpiBtn.textContent = "✅ UPI ID Copied!";
    setTimeout(() => {
      copyUpiBtn.innerHTML = `📋 Copy UPI ID: <span id="upi-id-label">${UPI_ID}</span>`;
    }, 2000);
  });
}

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

  afterAuthAction = "checkout";

  if (!currentUser) {
    setAuthMode(false);
    authForm.reset();
    authModalBackdrop.classList.add("open");
    return;
  }

  const subtotal = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
  checkoutTotalDisplay.textContent = `₹${subtotal}`;

  // Show direct UPI app button on mobile devices with exact amount
  const upiPayLink = document.getElementById("upi-pay-link");
  const upiPayAmount = document.getElementById("upi-pay-amount");
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  if (upiPayLink && isMobile) {
    const upiUrl =
      `upi://pay?pa=${UPI_ID}` +
      `&pn=${encodeURIComponent(UPI_NAME)}` +
      `&am=${subtotal.toFixed(2)}` +
      `&cu=INR` +
      `&tn=${encodeURIComponent("The Artisan Hub Order")}`;

    upiPayLink.href = upiUrl;
    if (upiPayAmount) upiPayAmount.textContent = `₹${subtotal}`;
    upiPayLink.style.display = "inline-flex";
  } else if (upiPayLink) {
    upiPayLink.style.display = "none";
  }

  buyerEmailDisplay.textContent = formatBuyerLabel(currentUser);
  showStep(stepPay);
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

  if (
    checkoutBackdrop.classList.contains("open") &&
    stepAuth.classList.contains("active") &&
    user
  ) {
    clearCheckoutError();
    if (afterAuthAction === "orders") {
      afterAuthAction = "checkout";
      closeCheckout();
      openMyOrders();
    } else {
      buyerEmailDisplay.textContent = formatBuyerLabel(user);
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
      document.getElementById("buyer-password").value,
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
    showCheckoutError(
      "Enter a valid email and a password of at least 6 characters.",
    );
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
  const utrInput = document.getElementById("utr-input");
  const upiRefVal = (utrInput?.value || "").trim();

  if (!/^\d{10}$/.test(phoneVal)) {
    showCheckoutError("Please enter a valid 10-digit numeric mobile number.");
    return;
  }
  if (!/^\d{6}$/.test(pincodeVal)) {
    showCheckoutError("Please enter a valid 6-digit numeric pincode.");
    return;
  }
  if (!/^\d{12}$/.test(upiRefVal)) {
    showCheckoutError(
      "Please enter a valid 12-digit UPI UTR / Transaction ID.",
    );
    utrInput?.focus();
    return;
  }

  placeOrderBtn.disabled = true;

  const btnLabel =
    placeOrderBtn.querySelector(".progress-btn-label") || placeOrderBtn;
  placeOrderBtn.disabled = true;
  placeOrderBtn.classList.add("is-progress");
  placeOrderBtn.classList.remove("is-complete");
  btnLabel.textContent = "Verifying & Placing Order...";

  const subtotal = cart.reduce((sum, i) => sum + i.price * i.qty, 0);
  const orderPayload = {
    user_id: currentUser.uid,
    buyer_email: currentUser.email || "",
    items: cart.map((i) => ({
      product_id: i.id,
      name: i.name,
      price: i.price,
      qty: i.qty,
      line_total: i.price * i.qty,
    })),
    subtotal,
    total: subtotal,
    shipping: {
      name: document.getElementById("ship-name").value.trim(),
      phone: phoneVal,
      address: document.getElementById("ship-address").value.trim(),
      city: document.getElementById("ship-city").value.trim(),
      pincode: pincodeVal,
    },
    payment_method: "UPI (Offline QR)",
    upi_ref: upiRefVal,
    order_status: "Pending Payment",
    payment_status: "Pending",
    created_at: serverTimestamp(),
  };

  try {
    // Block duplicate UTRs using the existing `upi_ref` field
    const utrDocRef = doc(db, "used_utrs", upiRefVal);
    const utrSnap = await getDoc(utrDocRef);
    if (utrSnap.exists()) {
      showCheckoutError(
        "This UTR number has already been used for another order.",
      );
      utrInput?.focus();
      return;
    }

    const docRef = await addDoc(collection(db, "orders"), orderPayload);
    await setDoc(utrDocRef, { used: true, created_at: serverTimestamp() });

    if (auth.currentUser) {
      await setDoc(
        doc(db, "users", auth.currentUser.uid),
        {
          name: orderPayload.shipping.name,
          phone: orderPayload.shipping.phone,
          address: orderPayload.shipping.address,
          city: orderPayload.shipping.city,
          pincode: orderPayload.shipping.pincode,
        },
        { merge: true },
      );
    }
    confirmedOrderId.textContent = docRef.id.slice(0, 8).toUpperCase();
    const shortId = docRef.id.slice(0, 8).toUpperCase();
    const trackUrl = `${SITE_URL}/track.html?id=${shortId}`;
    const itemsText = orderPayload.items
      .map((i) => `- ${i.name} x${i.qty} (₹${i.line_total})`)
      .join("\n");

    const waMsg =
      `Hi! I just placed an order on *The Artisan Hub*.\n\n` +
      `*Order ID:* #${shortId}\n` +
      `*Name:* ${orderPayload.shipping.name}\n` +
      `*Phone:* ${orderPayload.shipping.phone}\n` +
      `*Total:* ₹${orderPayload.total}\n` +
      `*UPI UTR:* ${orderPayload.upi_ref}\n\n` +
      `*Items:*\n${itemsText}\n\n` +
      `*Track Order:* ${trackUrl}`;

    const waBtn = document.getElementById("whatsapp-admin-btn");
    if (waBtn) {
      waBtn.href = `https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(waMsg)}`;
    }

    const trackBtn = document.getElementById("track-order-btn");
    if (trackBtn) {
      trackBtn.href = `track.html?id=${shortId}`;
    }

    cart = [];
    saveCart();
    checkoutForm.reset();
    placeOrderBtn.classList.remove("is-progress");
    placeOrderBtn.classList.add("is-complete");
    btnLabel.textContent = "Order Confirmed ✓";
    await new Promise((r) => setTimeout(r, 450));
    showStep(stepDone);
  } catch (err) {
    showCheckoutError("Could not place order: " + err.message);
  } finally {
    placeOrderBtn.disabled = false;
    placeOrderBtn.classList.remove("is-progress", "is-complete");
    placeOrderBtn.textContent = "Place Order (Pending Payment Verification)";
  }
});

function renderSkeletons(count = 6) {
  productGrid.innerHTML = Array.from({ length: count })
    .map(
      () => `
      <article class="surface-card product-card skeleton-card" aria-hidden="true">
        <div class="skeleton-shimmer skel-img"></div>
        <div class="card-body">
          <div class="skeleton-shimmer skel-line short"></div>
          <div class="skeleton-shimmer skel-line title"></div>
          <div class="card-footer">
            <div class="skeleton-shimmer skel-line price"></div>
            <div class="skeleton-shimmer skel-btn"></div>
          </div>
        </div>
      </article>`,
    )
    .join("");
}

initStore();
// --- MY ORDERS (BUYER STATUS TRACKER) ---
const myOrdersBtn = document.getElementById("my-orders-btn");
const ordersModalBackdrop = document.getElementById("orders-modal-backdrop");
const closeOrdersModalBtn = document.getElementById("close-orders-modal");
const myOrdersList = document.getElementById("my-orders-list");
const ordersSubtitle = document.getElementById("orders-subtitle");

function statusBadgeClass(status) {
  const s = (status || "").toLowerCase();
  if (s.includes("delivered") || s.includes("confirmed") || s === "paid")
    return "badge-ok";
  if (s.includes("cancel") || s.includes("reject") || s.includes("reversed"))
    return "badge-danger";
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
    document
      .getElementById("orders-signin-trigger")
      .addEventListener("click", () => {
        ordersModalBackdrop.classList.remove("open");
        afterAuthAction = "orders";
        setAuthMode(false);
        authForm.reset();
        authModalBackdrop.classList.add("open");
      });
    return;
  }

  ordersSubtitle.textContent = `Signed in as ${formatBuyerLabel(currentUser)}`;
  myOrdersList.innerHTML = `<div style="text-align:center;color:var(--text-muted);padding:16px 0;">Loading your orders...</div>`;

  try {
    const q = query(
      collection(db, "orders"),
      where("user_id", "==", currentUser.uid),
    );
    const snap = await getDocs(q);

    if (snap.empty) {
      myOrdersList.innerHTML = `<div style="text-align:center;color:var(--text-muted);padding:16px 0;">You haven't placed any orders yet.</div>`;
      return;
    }

    const orders = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort(
        (a, b) => (b.created_at?.seconds || 0) - (a.created_at?.seconds || 0),
      );

    myOrdersList.innerHTML = orders
      .map((o) => {
        const shortId = o.id.slice(0, 8).toUpperCase();
        const dateStr = o.created_at?.toDate
          ? o.created_at.toDate().toLocaleDateString("en-IN", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })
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
closeOrdersModalBtn.addEventListener("click", () =>
  ordersModalBackdrop.classList.remove("open"),
);
ordersModalBackdrop.addEventListener("click", (e) => {
  if (e.target === ordersModalBackdrop)
    ordersModalBackdrop.classList.remove("open");
});
// --- MOBILE HEADER MENU TOGGLE ---
const menuToggleBtn = document.getElementById("menu-toggle-btn");
const headerActions = document.getElementById("header-actions");

if (menuToggleBtn && headerActions) {
  menuToggleBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = headerActions.classList.toggle("open");
    menuToggleBtn.setAttribute("aria-expanded", String(isOpen));
    menuToggleBtn.textContent = isOpen ? "✕" : "☰";
  });

  // Close menu when clicking any item inside it
  headerActions.addEventListener("click", (e) => {
    if (e.target.closest("button, a")) {
      headerActions.classList.remove("open");
      menuToggleBtn.setAttribute("aria-expanded", "false");
      menuToggleBtn.textContent = "☰";
    }
  });

  // Close menu when tapping outside
  document.addEventListener("click", (e) => {
    if (
      !headerActions.contains(e.target) &&
      !menuToggleBtn.contains(e.target)
    ) {
      headerActions.classList.remove("open");
      menuToggleBtn.setAttribute("aria-expanded", "false");
      menuToggleBtn.textContent = "☰";
    }
  });
}
// --- TRACK ORDER MODAL ---
const openTrackBtn = document.getElementById("open-track-btn");
const trackModalBackdrop = document.getElementById("track-modal-backdrop");
const closeTrackModalBtn = document.getElementById("close-track-modal");
const modalTrackForm = document.getElementById("modal-track-form");
const modalTrackId = document.getElementById("modal-track-id");
const modalTrackPhone = document.getElementById("modal-track-phone");
const modalTrackSubmit = document.getElementById("modal-track-submit");
const modalTrackError = document.getElementById("modal-track-error");
const modalTrackResult = document.getElementById("modal-track-result");

if (openTrackBtn && trackModalBackdrop) {
  openTrackBtn.addEventListener("click", () => {
    modalTrackError.style.display = "none";
    modalTrackResult.style.display = "none";
    trackModalBackdrop.classList.add("open");
  });

  closeTrackModalBtn?.addEventListener("click", () => {
    trackModalBackdrop.classList.remove("open");
  });

  trackModalBackdrop.addEventListener("click", (e) => {
    if (e.target === trackModalBackdrop)
      trackModalBackdrop.classList.remove("open");
  });

  modalTrackPhone?.addEventListener("input", (e) => {
    e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
  });

  modalTrackForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    modalTrackError.style.display = "none";
    modalTrackResult.style.display = "none";

    const shortId = modalTrackId.value.replace("#", "").trim().toUpperCase();
    const phone = modalTrackPhone.value.trim();

    if (!shortId || !/^\d{10}$/.test(phone)) {
      modalTrackError.textContent =
        "Please enter a valid Order ID and 10-digit mobile number.";
      modalTrackError.style.display = "block";
      return;
    }

    modalTrackSubmit.disabled = true;
    modalTrackSubmit.textContent = "Checking...";

    try {
      const q = query(
        collection(db, "orders"),
        where("shipping.phone", "==", phone),
      );
      const snap = await getDocs(q);
      const match = snap.docs.find(
        (d) => d.id.slice(0, 8).toUpperCase() === shortId,
      );

      if (!match) {
        modalTrackError.textContent =
          "No order found matching that Order ID and mobile number.";
        modalTrackError.style.display = "block";
        return;
      }

      const o = match.data();
      const itemsHtml = (o.items || [])
        .map(
          (i) =>
            `<li style="margin: 4px 0;">${i.name} × ${i.qty} — ₹${i.line_total}</li>`,
        )
        .join("");
      const awbHtml =
        o.courier_name || o.awb_number
          ? `<div style="margin-top: 10px; padding: 8px 10px; border-radius: var(--radius-sm); background: var(--bg-muted); font-size: 0.86rem;">
               🚚 <strong>${o.courier_name || "Courier"}</strong>${o.awb_number ? ` — AWB: <code>${o.awb_number}</code>` : ""}
             </div>`
          : "";

      modalTrackResult.innerHTML = `
        <div style="border-top: 1px solid var(--border-color, #e0e0e0); padding-top: 14px;">
          <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px;">
            <strong>Order #${shortId}</strong>
            <span class="badge ${statusBadgeClass(o.payment_status)}">Payment: ${o.payment_status || "Pending"}</span>
          </div>
          <div style="margin-top: 6px; font-size: 0.9rem;">
            Status: <strong>${o.order_status || "Pending Payment"}</strong>
          </div>
          <ul style="padding-left: 18px; margin: 8px 0; font-size: 0.86rem; color: var(--text-muted);">
            ${itemsHtml}
          </ul>
          <div style="font-size: 0.92rem;">Total: <strong>₹${o.total ?? 0}</strong></div>
          ${awbHtml}
        </div>`;
      modalTrackResult.style.display = "block";
    } catch (err) {
      modalTrackError.textContent = "Could not look up order: " + err.message;
      modalTrackError.style.display = "block";
    } finally {
      modalTrackSubmit.disabled = false;
      modalTrackSubmit.textContent = "Check Status";
    }
  });
}
// --- BUYER AUTH (MOBILE NUMBER + PASSWORD) ---
const authModalBackdrop = document.getElementById("auth-modal-backdrop");
const closeAuthModalBtn = document.getElementById("close-auth-modal");
const buyerLoginBtn = document.getElementById("buyer-login-btn");
const authTitle = document.getElementById("auth-modal-title");
const authForm = document.getElementById("mobile-auth-form");
const authPhoneInput = document.getElementById("auth-phone");
const authPasswordInput = document.getElementById("auth-password");
const authSubmitBtn = document.getElementById("auth-submit-btn");
const authSwitchText = document.getElementById("auth-switch-text");
const authSwitchBtn = document.getElementById("auth-switch-btn");
const authErrorEl = document.getElementById("auth-error");

let isRegisterMode = false;
const phoneToEmail = (phone) => `${phone}@artisanhub.app`;
const formatBuyerLabel = (user) => {
  if (!user?.email) return "Buyer";
  return user.email.endsWith("@artisanhub.app")
    ? user.email.replace("@artisanhub.app", "")
    : user.email;
};

function setAuthMode(register) {
  isRegisterMode = register;
  authErrorEl.style.display = "none";
  authTitle.textContent = register ? "Create Account" : "Login";
  authSubmitBtn.textContent = register ? "Create Account" : "Login";
  authSwitchText.textContent = register
    ? "Already have an account?"
    : "New here?";
  authSwitchBtn.textContent = register ? "Login" : "Create Account";
}

buyerLoginBtn?.addEventListener("click", () => {
  afterAuthAction = null;
  setAuthMode(false);
  authForm.reset();
  authModalBackdrop.classList.add("open");
});

closeAuthModalBtn?.addEventListener("click", () => {
  afterAuthAction = null;
  authModalBackdrop.classList.remove("open");
});

authModalBackdrop?.addEventListener("click", (e) => {
  if (e.target === authModalBackdrop) {
    afterAuthAction = null;
    authModalBackdrop.classList.remove("open");
  }
});

authSwitchBtn?.addEventListener("click", () => setAuthMode(!isRegisterMode));

authPhoneInput?.addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
});

authForm?.addEventListener("submit", async (e) => {
  e.preventDefault();
  authErrorEl.style.display = "none";

  const phone = authPhoneInput.value.trim();
  const password = authPasswordInput.value;

  if (!/^\d{10}$/.test(phone)) {
    authErrorEl.textContent = "Please enter a valid 10-digit mobile number.";
    authErrorEl.style.display = "block";
    return;
  }

  authSubmitBtn.disabled = true;
  authSubmitBtn.textContent = isRegisterMode ? "Creating..." : "Logging in...";

  try {
    const email = phoneToEmail(phone);
    let cred;
    if (isRegisterMode) {
      cred = await createUserWithEmailAndPassword(auth, email, password);
      await setDoc(doc(db, "users", cred.user.uid), { phone }, { merge: true });
    } else {
      cred = await signInWithEmailAndPassword(auth, email, password);
    }
    currentUser = cred.user;
    authModalBackdrop.classList.remove("open");

    if (afterAuthAction === "orders") {
      afterAuthAction = null;
      openMyOrders();
    } else if (afterAuthAction === "checkout" && cart.length) {
      afterAuthAction = null;
      openCheckout();
    } else {
      afterAuthAction = null;
    }
  } catch (err) {
    authErrorEl.textContent =
      err.code === "auth/email-already-in-use"
        ? "This mobile number is already registered. Please log in."
        : err.code === "auth/invalid-credential"
          ? "Incorrect mobile number or password."
          : err.message;
    authErrorEl.style.display = "block";
  } finally {
    authSubmitBtn.disabled = false;
    authSubmitBtn.textContent = isRegisterMode ? "Create Account" : "Login";
  }
});

buyerSignoutBtn?.addEventListener("click", () => signOut(auth));

// Update UI & auto-fill checkout when logged in
onAuthStateChanged(auth, async (user) => {
  if (myOrdersBtn) myOrdersBtn.style.display = user ? "inline-flex" : "none";
  if (buyerLoginBtn)
    buyerLoginBtn.style.display = user ? "none" : "inline-flex";
  if (buyerSignoutBtn)
    buyerSignoutBtn.style.display = user ? "inline-flex" : "none";

  if (!user) return;

  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (!snap.exists()) return;
    const p = snap.data();

    const setVal = (id, val) => {
      const el = document.getElementById(id);
      if (el && val && !el.value) el.value = val;
    };

    setVal("ship-name", p.name);
    setVal("ship-phone", p.phone);
    setVal("ship-address", p.address);
    setVal("ship-city", p.city);
    setVal("ship-pincode", p.pincode);
  } catch {
    // Ignore if user doc isn't readable yet
  }
});
