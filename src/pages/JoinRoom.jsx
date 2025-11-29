// src/pages/JoinRoom.jsx
import React, { useState } from "react";
import { motion } from "framer-motion";
import { db } from "../firebase";
import { doc, getDoc } from "firebase/firestore";
import "../styles/GlassCard.css";

export default function JoinRoom({ goBack, openChat }) {
  const [roomId, setRoomId] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const join = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (!roomId.trim()) {
        alert("Enter Room ID");
        setLoading(false);
        return;
      }

      console.log("Attempt join room:", roomId);
      const snap = await getDoc(doc(db, "rooms", roomId));
      if (!snap.exists()) {
        alert("Room not found");
        setLoading(false);
        return;
      }

      const data = snap.data();
      if (!data.isActive || Date.now() > data.expiresAt) {
        alert("Room expired");
        setLoading(false);
        return;
      }

      if (data.password !== password) {
        alert("Wrong password");
        setLoading(false);
        return;
      }

      // success
      openChat({ roomId, roomName: data.roomName });
    } catch (err) {
      console.error("JoinRoom error:", err);
      alert("Error joining room: " + (err.message || err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div className="glass-card" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }}>
      <h1 className="title">Join Room</h1>

      <form className="form" onSubmit={join}>
        <label>Room ID</label>
        <input value={roomId} onChange={(e) => setRoomId(e.target.value)} />

        <label>Password</label>
        <input value={password} onChange={(e) => setPassword(e.target.value)} />

        <button className="btn" type="submit" disabled={loading}>
          {loading ? "Joining..." : "Join"}
        </button>
      </form>

      <div className="switch">
        <span style={{ cursor: "pointer" }} onClick={goBack}>← Back</span>
      </div>
    </motion.div>
  );
}
