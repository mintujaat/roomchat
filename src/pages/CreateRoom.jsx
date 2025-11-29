// src/pages/CreateRoom.jsx
import React, { useState } from "react";
import { motion } from "framer-motion";
import { auth, db } from "../firebase";
import {
  doc,
  setDoc,
  getDocs,
  serverTimestamp,
  collection,
  query,
  where,
} from "firebase/firestore";
import { v4 as uuid } from "uuid";

export default function CreateRoom({ goBack, openChat }) {
  // ------------------- Local State -------------------
  const [roomName, setRoomName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setError] = useState("");

  // Normalize UID
  const normalizeUID = (uid) => String(uid || "").trim().toLowerCase();

  // ------------------- Helper: Validate Room Data -------------------
  const validate = () => {
    if (!roomName.trim()) return "Room name is required";
    if (roomName.trim().length < 3) return "Room name must be at least 3 characters";
    if (!password.trim()) return "Password is required";
    if (password.length < 2) return "Password must be at least 2 characters";
    return "";
  };

  // ------------------- Helper: Check for Duplicate Rooms -------------------
  const checkDuplicateRoom = async (uid, name) => {
    const col = collection(db, "rooms");
    const q = query(col, where("createdBy", "==", uid));
    const snap = await getDocs(q);

    let match = false;
    snap.forEach((d) => {
      if ((d.data().roomName || "").toLowerCase() === name.toLowerCase()) {
        match = true;
      }
    });

    return match;
  };

  // ------------------- Create Room -------------------
  const handleCreate = async (e) => {
    e.preventDefault();

    const validation = validate();
    if (validation) {
      setError(validation);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const rawUID = auth.currentUser?.uid || "";
      const UID = normalizeUID(rawUID);

      // Check if this user already made a room with same name
      const duplicate = await checkDuplicateRoom(UID, roomName.trim());
      if (duplicate) {
        setError("A room with this name already exists.");
        setLoading(false);
        return;
      }

      // Generate IDs
      const roomId = uuid();

      // Expiry: 1 hour
      const expiresAt = Date.now() + 60 * 60 * 1000;

      // This ensures Dashboard sorts correctly WITHOUT orderBy
      const localCreatedAt = Date.now();

      // Final structured room object
      const roomObject = {
        roomId,
        roomName: roomName.trim(),
        password: password.trim(),

        createdBy: UID,
        createdAt: serverTimestamp(),
        localCreatedAt,

        expiresAt,
        isActive: true,

        joinedUsers: [],
        online: {},
        blockedUsers: [],

        lastMessage: "",
      };

      // Save to Firestore
      await setDoc(doc(db, "rooms", roomId), roomObject);

      // Open chat immediately
      openChat({ roomId, roomName: roomName.trim() });

    } catch (err) {
      console.error("CREATE ROOM ERROR:", err);
      setError("Failed to create room. Try again.");
    }

    setLoading(false);
  };

  // ------------------- UI / JSX -------------------
  return (
    <motion.div
      className="glass-card"
      initial={{ opacity: 0, y: 50 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <h2>Create a New Room</h2>

      {errorMsg && (
        <div className="error-box">
          {errorMsg}
        </div>
      )}

      <form className="form-section" onSubmit={handleCreate}>
        <label>Room Name</label>
        <input
          type="text"
          value={roomName}
          placeholder="Enter room name..."
          onChange={(e) => setRoomName(e.target.value)}
        />

        <label>Password</label>
        <input
          type="password"
          value={password}
          placeholder="Enter room password..."
          onChange={(e) => setPassword(e.target.value)}
        />

        <button className="btn" type="submit" disabled={loading}>
          {loading ? "Creating..." : "Create Room"}
        </button>
      </form>

      <p className="switch" onClick={goBack}>
        ← Back
      </p>

      <style jsx>{`
        .glass-card {
          width: 92%;
          max-width: 420px;
          margin: 40px auto;
          padding: 26px;
          border-radius: 16px;
          background: rgba(255, 255, 255, 0.05);
          backdrop-filter: blur(12px);
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
          color: #eaf4ff;
          text-align: left;
        }

        h2 {
          margin-bottom: 18px;
          text-align: center;
        }

        .form-section {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        input {
          padding: 10px 12px;
          background: rgba(255,255,255,0.08);
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 10px;
          color: white;
          font-size: 15px;
        }

        .btn {
          background: #0b75c9;
          padding: 12px;
          border-radius: 10px;
          color: #fff;
          font-size: 16px;
          cursor: pointer;
          margin-top: 8px;
        }

        .switch {
          padding-top: 16px;
          text-align: center;
          cursor: pointer;
          opacity: 0.8;
        }

        .error-box {
          background: rgba(255, 75, 75, 0.3);
          padding: 10px;
          border-radius: 8px;
          margin-bottom: 10px;
          border: 1px solid rgba(255, 75, 75, 0.5);
          text-align:center;
        }
      `}</style>
    </motion.div>
  );
}
