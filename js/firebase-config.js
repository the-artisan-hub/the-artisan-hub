// js/firebase-config.js — Single source of backend & upload config
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBP95btQc22FpeMmbn_h20thSQbHeVBHqk",
  authDomain: "the-artisan-hub-34a8d.firebaseapp.com",
  projectId: "the-artisan-hub-34a8d",
  storageBucket: "the-artisan-hub-34a8d.firebasestorage.app",
  messagingSenderId: "630966381276",
  appId: "1:630966381276:web:d09b6012167111dba3a219"
};

export const ADMIN_UID = "mhx6Dylm6ARRy6NJgsStLQ7tYXm1";

export const CLOUDINARY_CONFIG = {
  cloudName: "tpsacmnl",
  uploadPreset: "artisan_hub_unsigned"
};

export const STORE_INFO = {
  name: "The Artisan Hub",
  tagline: "Curating Crafts. Celebrating Artisans"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const db = getFirestore(app);