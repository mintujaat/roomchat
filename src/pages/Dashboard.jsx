// src/pages/Dashboard.jsx
import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { signOut } from "firebase/auth";
import { auth, db } from "../firebase";
import {
  collection,
  query,
  where,
  onSnapshot,
  updateDoc,
  doc,
  deleteDoc
} from "firebase/firestore";

import CreateRoom from "./CreateRoom";
import JoinRoom from "./JoinRoom";
import ChatRoom from "./ChatRoom";

/* Helpers */
const normalizeUID = (uid) => String(uid || "").trim().toLowerCase();
const safeGet = (obj, key, fallback = "") =>
  obj && obj[key] !== undefined ? obj[key] : fallback;

const formatTimeLeft = (expiresAt) => {
  if (!expiresAt) return "—";
  const diff = Number(expiresAt) - Date.now();
  if (diff <= 0) return "Expired";
  const sec = Math.floor(diff / 1000);
  const min = Math.floor(sec / 60);
  const hrs = Math.floor(min / 60);
  if (hrs > 0) return `${hrs}h ${min % 60}m`;
  if (min > 0) return `${min}m ${sec % 60}s`;
  return `${sec}s`;
};

const useToasts = () => {
  const [toasts, setToasts] = useState([]);
  const push = (msg, ttl = 2500) => {
    const id = Math.random().toString(36).slice(2, 9);
    setToasts((s) => [...s, { id, msg }]);
    setTimeout(
      () => setToasts((s) => s.filter((t) => t.id !== id)),
      ttl
    );
  };
  return { toasts, push };
};

export default function Dashboard({ user }) {
  const [screen, setScreen] = useState("home");
  const [activeRoom, setActiveRoom] = useState(null);

  const AUTH_UID = safeGet(user, "uid", auth.currentUser?.uid);
  const UID = normalizeUID(AUTH_UID);

  const [createdRooms, setCreatedRooms] = useState([]);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");

  const { toasts, push } = useToasts();

  const [loadingCreated, setLoadingCreated] = useState(false);

  /* Firestore listener (Created Rooms only) */
  useEffect(() => {
    if (!UID) return;
    setLoadingCreated(true);
    const col = collection(db, "rooms");
    const q = query(col, where("createdBy", "==", UID));

    const unsub = onSnapshot(
      q,
      (snap) => {
        const arr = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        setCreatedRooms(arr);
        setLoadingCreated(false);
      },
      () => setLoadingCreated(false)
    );

    return () => unsub();
  }, [UID]);

  /* Filtering logic */
  const searchFilterSort = (list) => {
    let arr = [...list];
    const q = search.trim().toLowerCase();

    if (q) {
      arr = arr.filter(
        (r) =>
          r.roomName?.toLowerCase()?.includes(q) ||
          r.roomId?.toLowerCase()?.includes(q)
      );
    }
    if (filter === "active")
      arr = arr.filter((r) => Number(r.expiresAt) > Date.now());
    if (filter === "expired")
      arr = arr.filter((r) => Number(r.expiresAt) <= Date.now());

    if (sortBy === "nameAsc")
      arr.sort((a, b) => a.roomName.localeCompare(b.roomName));
    else if (sortBy === "nameDesc")
      arr.sort((a, b) => b.roomName.localeCompare(a.roomName));
    else
      arr.sort((a, b) => b.createdAt?.seconds - a.createdAt?.seconds);

    return arr;
  };

  const finalRooms = useMemo(
    () => searchFilterSort(createdRooms),
    [createdRooms, search, filter, sortBy]
  );

  /* Room actions */
  const openRoom = (room) => {
    setActiveRoom(room);
    setScreen("chat");
  };

  const copyID = async (id) => {
    try {
      await navigator.clipboard.writeText(id);
      push("Copied!");
    } catch {}
  };

  const deleteRoom = async (room) => {
    if (!window.confirm("Delete this room?")) return;
    await deleteDoc(doc(db, "rooms", room.id));
  };

  /* Route switching */
  if (screen === "create")
    return (
      <CreateRoom
        goBack={() => setScreen("home")}
        openChat={(r) => {
          setActiveRoom(r);
          setScreen("chat");
        }}
      />
    );

  if (screen === "join")
    return (
      <JoinRoom
        goBack={() => setScreen("home")}
        openChat={(r) => {
          setActiveRoom(r);
          setScreen("chat");
        }}
      />
    );

  if (screen === "chat" && activeRoom)
    return (
      <ChatRoom
        roomId={activeRoom.roomId || activeRoom.id}
        roomName={activeRoom.roomName}
        goBack={() => setScreen("home")}
      />
    );

  return (
    <div className="root">
      <motion.div
        className="card"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <h1 className="title">Welcome back</h1>
        <p className="sub">Rooms & Conversations</p>

        <div className="actions">
          <button
            className="btn ghost"
            onClick={() => {
              setSearch("");
              setFilter("all");
              setSortBy("newest");
            }}
          >
            Reset
          </button>
          <button className="btn primary" onClick={() => setScreen("create")}>
            + Create
          </button>
          <button className="btn outline" onClick={() => setScreen("join")}>
            Join
          </button>
          <button className="btn danger" onClick={() => signOut(auth)}>
            Logout
          </button>
        </div>

        <div className="searchRow">
          <input
            className="input"
            placeholder="Search rooms..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="sel"
          >
            <option value="all">All</option>
            <option value="active">Active</option>
            <option value="expired">Expired</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="sel"
          >
            <option value="newest">Newest</option>
            <option value="nameAsc">Name ↑</option>
            <option value="nameDesc">Name ↓</option>
          </select>
        </div>

        {/* ROOM LIST */}
        <div className="roomList">
          {loadingCreated ? (
            <div className="empty">Loading…</div>
          ) : finalRooms.length === 0 ? (
            <div className="empty">No rooms created yet</div>
          ) : (
            finalRooms.map((r) => (
              <div className="roomCard" key={r.id}>
                <div className="left" onClick={() => openRoom(r)}>
                  <div className="roomName">{r.roomName}</div>
                  <div className="roomId">ID: {r.roomId || r.id}</div>
                  <div className="metaRow">
                    <span
                      className={`status ${
                        Number(r.expiresAt) > Date.now()
                          ? "live"
                          : "expired"
                      }`}
                    >
                      {Number(r.expiresAt) > Date.now()
                        ? "Active"
                        : "Expired"}
                    </span>
                    <span className="dot">•</span>
                    <span>{formatTimeLeft(r.expiresAt)}</span>
                  </div>
                </div>

                <div className="right">
                  <button
                    className="icon"
                    onClick={() => openRoom(r)}
                  >
                    Open
                  </button>
                  <button
                    className="icon"
                    onClick={() => copyID(r.roomId || r.id)}
                  >
                    Copy
                  </button>
                  <button
                    className="icon danger"
                    onClick={() => deleteRoom(r)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </motion.div>

      {/* TOASTS */}
      <div className="toastBox">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.msg}
          </div>
        ))}
      </div>

      <style jsx>{`
        /* Disable zoom (mobile) */
        :global(html) {
          touch-action: manipulation;
          -webkit-text-size-adjust: 100%;
        }

        .root {
          min-height: 100vh;
          padding: 20px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: linear-gradient(180deg, #061625, #05202c);
        }

        .card {
          width: 100%;
          max-width: 700px;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.08);
          backdrop-filter: blur(12px);
          padding: 22px;
          border-radius: 22px;
          color: #eaf4ff;
        }

        .title {
          margin: 0;
          font-size: 26px;
          font-weight: 800;
        }

        .sub {
          margin-top: 6px;
          opacity: 0.8;
          font-size: 14px;
        }

        .actions {
          margin-top: 18px;
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
        }

        .btn {
          padding: 10px 14px;
          border-radius: 12px;
          font-weight: 700;
          cursor: pointer;
          border: none;
        }

        .btn.primary {
          background: linear-gradient(180deg, #4da3ff, #2b8bff);
          color: white;
        }

        .btn.ghost {
          background: rgba(255, 255, 255, 0.06);
          color: #dff1ff;
        }

        .btn.outline {
          background: transparent;
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: #dff1ff;
        }

        .btn.danger {
          background: #ffdddd;
          color: #a30000;
        }

        .searchRow {
          margin-top: 18px;
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
        }

        .input {
          flex: 1;
          padding: 12px;
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.08);
          color: white;
        }

        .sel {
          padding: 10px;
          border-radius: 10px;
          background: rgba(255, 255, 255, 0.05);
          color: white;
          border: 1px solid rgba(255, 255, 255, 0.08);
        }

        .roomList {
          margin-top: 20px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }

        .empty {
          text-align: center;
          padding: 20px;
          opacity: 0.7;
        }

        .roomCard {
          display: flex;
          justify-content: space-between;
          background: rgba(255, 255, 255, 0.04);
          padding: 14px;
          border-radius: 14px;
          border: 1px solid rgba(255, 255, 255, 0.06);
        }

        .left {
          flex: 1;
          cursor: pointer;
        }

        .roomName {
          font-weight: 700;
          font-size: 16px;
        }

        .roomId {
          opacity: 0.6;
          font-size: 12px;
          margin-top: 5px;
        }

        .metaRow {
          margin-top: 8px;
          font-size: 13px;
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
        }

        .live {
          color: #9ef6c1;
        }

        .expired {
          color: #ffb3b3;
        }

        .dot {
          opacity: 0.5;
        }

        .right {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }

        .icon {
          padding: 8px 14px;
          border-radius: 10px;
          background: rgba(255, 255, 255, 0.05);
          color: white;
          border: none;
          cursor: pointer;
        }

        .icon.danger {
          background: rgba(255, 100, 100, 0.12);
          color: #ffb7b7;
        }

        /* Toast */
        .toastBox {
          position: fixed;
          bottom: 20px;
          right: 20px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .toast {
          padding: 10px 12px;
          background: rgba(0, 0, 0, 0.6);
          border-radius: 10px;
          color: white;
        }

        /* MOBILE FRIENDLY */
        @media (max-width: 700px) {
          .card {
            max-width: 100%;
            padding: 18px;
          }

          .actions {
            flex-wrap: wrap;
          }

          .searchRow {
            flex-direction: column;
          }

          .sel {
            width: 100%;
          }

          .input {
            width: 100%;
          }

          .roomCard {
            flex-direction: column;
            gap: 10px;
          }

          .right {
            flex-direction: row;
            justify-content: flex-start;
          }
        }
      `}</style>
    </div>
  );
}
