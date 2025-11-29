import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyA73-DB-LO2ctAsRieC5EaOFugryGatdc8",
  authDomain: "chatt-839f4.firebaseapp.com",
  databaseURL: "https://chatt-839f4-default-rtdb.firebaseio.com",
  projectId: "chatt-839f4",
  storageBucket: "chatt-839f4.firebasestorage.app",
  messagingSenderId: "606019933812",
  appId: "1:606019933812:web:8e0cbb0b9ee002ec802321",
  measurementId: "G-NPK80JCJM2"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
