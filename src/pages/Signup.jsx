import React, { useState } from "react";
import { motion } from "framer-motion";
import { auth, db } from "../firebase";
import {
  createUserWithEmailAndPassword,
} from "firebase/auth";
import { setDoc, doc, serverTimestamp } from "firebase/firestore";
import "../styles/GlassCard.css";

export default function Signup({ toLogin }) {
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");

  const signup = async (e) => {
    e.preventDefault();
    try {
      const userCred = await createUserWithEmailAndPassword(auth, email, pass);
      const uid = userCred.user.uid;

      await setDoc(doc(db, "users", uid), {
        username,
        email,
        createdAt: serverTimestamp(),
        role: "user",
      });
    } catch (err) {
      alert(err.message);
    }
  };

  return (
    <motion.div
      className="glass-card"
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <h1 className="title">Create Account</h1>
      <p className="sub">It's quick and easy</p>

      <form className="form" onSubmit={signup}>
        <label>Username</label>
        <input value={username} onChange={(e) => setUsername(e.target.value)} />

        <label>Email</label>
        <input value={email} onChange={(e) => setEmail(e.target.value)} />

        <label>Password</label>
        <input
          type="password"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
        />

        <button className="btn">Sign Up</button>
      </form>

      <div className="switch">
        Already have an account? <span onClick={toLogin}>Login</span>
      </div>
    </motion.div>
  );
}
