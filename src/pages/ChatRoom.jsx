// src/pages/ChatRoom.jsx
import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { auth, db } from "../firebase";
import {
  collection,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
  doc,
  updateDoc,
  deleteDoc,
  getDocs,
  arrayUnion
} from "firebase/firestore";

/**
 * ChatRoom.jsx
 * - Mobile-first chat UI (light theme, unique sent color)
 * - Typing shows text other users are typing (debounced Firestore updates)
 * - Long-press / right-click on message shows metadata modal (id + uid) with copy
 * - Admin controls (clear, kick, delete) visible to room owner
 * - Marks messages as read (adds current UID to message.readBy)
 *
 * Replace your file with this. No external libs required beyond firebase & framer-motion.
 */

export default function ChatRoom({ roomId, roomName, goBack }) {
  const [room, setRoom] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [editingMsg, setEditingMsg] = useState(null);
  const [kickUid, setKickUid] = useState("");
  const [showKickModal, setShowKickModal] = useState(false);
  const [showMsgModal, setShowMsgModal] = useState(false);
  const [selectedMsgMeta, setSelectedMsgMeta] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [processing, setProcessing] = useState(false);

  const listRef = useRef(null);
  const inputRef = useRef(null);
  const typingDebounce = useRef(null);
  const longPressTimer = useRef(null);

  const normalizeUID = (u) => String(u || "").trim().toLowerCase();
  const CURRENT_UID = normalizeUID(auth.currentUser?.uid || "");

  const roomRef = doc(db, "rooms", roomId);
  const msgCollectionPath = (id) => doc(db, "rooms", roomId, "messages", id);
  const msgsCol = collection(db, "rooms", roomId, "messages");

  const pushToast = (m, ttl = 2500) => {
    const id = Math.random().toString(36).slice(2, 9);
    setToasts((t) => [...t, { id, m }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ttl);
  };

  const isOwner = useCallback(() => {
    return room && normalizeUID(room.createdBy) === CURRENT_UID;
  }, [room]);

  /* ---------- Room listener ---------- */
  useEffect(() => {
    const unsub = onSnapshot(
      roomRef,
      (snap) => {
        if (!snap.exists()) {
          pushToast("Room removed");
          goBack();
          return;
        }
        setRoom({ id: snap.id, ...snap.data() });
      },
      (err) => {
        console.error("room listener error", err);
        pushToast("Failed to load room");
      }
    );
    return () => unsub();
  }, [roomId]);

  /* ---------- Messages listener ---------- */
  useEffect(() => {
    const q = query(msgsCol, orderBy("createdAt", "asc"));
    const unsub = onSnapshot(
      q,
      async (snap) => {
        const arr = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        setMessages(arr);

        // mark unread messages as read by this user (safeguard: avoid huge writes)
        try {
          for (const m of arr) {
            if (!Array.isArray(m.readBy) || !m.readBy.map(normalizeUID).includes(CURRENT_UID)) {
              // add current uid to readBy
              await updateDoc(msgCollectionPath(m.id), {
                readBy: arrayUnion(CURRENT_UID)
              }).catch(() => {});
            }
          }
        } catch (e) {
          // ignore failing mark-read for UX
        }

        // autoscroll to bottom
        setTimeout(() => {
          listRef.current?.scrollIntoView({ behavior: "smooth" });
        }, 80);
      },
      (err) => {
        console.error("messages listener", err);
        pushToast("Failed to load messages");
      }
    );
    return () => unsub();
  }, [roomId]);

  /* ---------- Typing indicator: write current input to room.typing.{uid} (debounced) ---------- */
  useEffect(() => {
    // cleanup on unmount: clear my typing field
    return () => {
      try {
        updateDoc(roomRef, { [`typing.${CURRENT_UID}`]: false }).catch(() => {});
      } catch {}
    };
  }, []);

  const updateTyping = (value) => {
    // value: string | empty => write to room.typing.uid = string or false
    if (typingDebounce.current) clearTimeout(typingDebounce.current);
    // immediate write for non-empty, debounce clearing
    if (value && value.trim()) {
      updateDoc(roomRef, { [`typing.${CURRENT_UID}`]: value }).catch(() => {});
      // schedule a short write to reduce churn (keeps showing text)
      typingDebounce.current = setTimeout(() => {
        // keep the last text (no-op)
      }, 800);
    } else {
      // debounce clearing to allow small pauses while typing
      typingDebounce.current = setTimeout(() => {
        updateDoc(roomRef, { [`typing.${CURRENT_UID}`]: false }).catch(() => {});
      }, 600);
    }
  };

  /* ---------- Send / edit message ---------- */
  const sendMsg = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const content = String(text || "").trim();
    if (!content) return;
    setProcessing(true);
    setText("");
    updateTyping(""); // clear typing
    try {
      if (editingMsg) {
        await updateDoc(msgCollectionPath(editingMsg.id), {
          text: content,
          edited: true,
          editedAt: Date.now()
        });
        setEditingMsg(null);
        pushToast("Message updated");
        setProcessing(false);
        return;
      }
      await addDoc(msgsCol, {
        uid: CURRENT_UID,
        text: content,
        createdAt: serverTimestamp(),
        edited: false,
        readBy: [CURRENT_UID]
      });
      // update last message in room doc
      await updateDoc(roomRef, { lastMessage: content, lastMessageAt: Date.now() }).catch(() => {});
      setProcessing(false);
    } catch (err) {
      console.error("sendMsg error", err);
      pushToast("Send failed");
      setText(content); // restore
      setProcessing(false);
    }
  };

  /* ---------- Delete message ---------- */
  const deleteMessage = async (m) => {
    const mine = normalizeUID(m.uid) === CURRENT_UID;
    if (!isOwner() && !mine) return pushToast("Not allowed");
    if (!window.confirm("Delete this message?")) return;
    try {
      await deleteDoc(msgCollectionPath(m.id));
      pushToast("Deleted");
    } catch (err) {
      console.error("deleteMessage", err);
      pushToast("Delete failed");
    }
  };

  /* ---------- Admin actions: clear, kick, delete room ---------- */
  const clearMessages = async () => {
    if (!isOwner()) return pushToast("Owner only");
    if (!window.confirm("Clear all messages?")) return;
    try {
      const snap = await getDocs(msgsCol);
      for (const d of snap.docs) {
        await deleteDoc(doc(db, "rooms", roomId, "messages", d.id)).catch(() => {});
      }
      await updateDoc(roomRef, { lastMessage: "" }).catch(() => {});
      pushToast("Cleared");
    } catch (err) {
      console.error("clearMessages", err);
      pushToast("Failed");
    }
  };

  const deleteRoom = async () => {
    if (!isOwner()) return pushToast("Owner only");
    if (!window.confirm("Delete whole room?")) return;
    try {
      // delete messages then room
      const snap = await getDocs(msgsCol);
      for (const d of snap.docs) await deleteDoc(doc(db, "rooms", roomId, "messages", d.id)).catch(() => {});
      await deleteDoc(roomRef);
      pushToast("Room deleted");
      goBack();
    } catch (err) {
      console.error("deleteRoom", err);
      pushToast("Failed");
    }
  };

  const kickUser = async () => {
    if (!isOwner()) return pushToast("Owner only");
    const target = normalizeUID(kickUid);
    if (!target) return pushToast("Enter UID");
    try {
      const joined = room.joinedUsers || [];
      const blocked = room.blockedUsers || [];
      await updateDoc(roomRef, {
        joinedUsers: joined.filter((u) => normalizeUID(u) !== target),
        blockedUsers: Array.from(new Set([...(blocked || []), target])),
        [`online.${target}`]: false
      });
      setKickUid("");
      setShowKickModal(false);
      pushToast("Kicked");
    } catch (err) {
      console.error("kickUser", err);
      pushToast("Failed");
    }
  };

  /* ---------- Long press / context menu for message meta ---------- */
  const openMsgMeta = (msg) => {
    setSelectedMsgMeta(msg);
    setShowMsgModal(true);
  };

  const onMsgMouseDown = (msg, ev) => {
    // right-click handled separately
    if (ev.type === "touchstart") {
      longPressTimer.current = setTimeout(() => openMsgMeta(msg), 600);
    }
  };
  const onMsgMouseUp = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };
  const onMsgContext = (msg, ev) => {
    ev.preventDefault();
    openMsgMeta(msg);
  };

  /* ---------- watch input changes for typing ---------- */
  const onInputChange = (val) => {
    setText(val);
    updateTyping(val);
  };

  /* ---------- helper to copy text to clipboard ---------- */
  const copyToClipboard = async (s, label = "copied") => {
    try {
      await navigator.clipboard.writeText(String(s || ""));
      pushToast(label);
    } catch (e) {
      pushToast("Copy failed");
    }
  };

  /* ---------- visible typing area: show others typing & their typed strings ---------- */
  const getTypingUsersText = () => {
    if (!room?.typing) return [];
    return Object.entries(room.typing)
      .filter(([uid, v]) => normalizeUID(uid) !== CURRENT_UID && v)
      .map(([uid, v]) => ({ uid, text: String(v) }))
      .slice(0, 3); // limit
  };

  /* ---------- render ---------- */
  return (
    <motion.div className="chatWrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      {/* header */}
      <header className="header">
        <button className="btn icon back" onClick={goBack} aria-label="Back">←</button>

        <div className="roomInfo">
          <div className="roomName" title={roomName}>{roomName}</div>
          <div className="roomMeta">{room ? `${Object.values(room.online || {}).filter(Boolean).length} online • ${Number(room.expiresAt || 0) > Date.now() ? "Live" : "Expired"}` : "—"}</div>
        </div>

        <div className="headerActions">
          {isOwner() ? (
            <>
              <button className="btn sm ghost" onClick={clearMessages}>Clear</button>
              <button className="btn sm ghost" onClick={() => setShowKickModal(true)}>Kick</button>
              <button className="btn sm danger" onClick={deleteRoom}>Delete</button>
            </>
          ) : (
            <button className="btn sm ghost" onClick={() => pushToast("No admin permissions")}>Info</button>
          )}
        </div>
      </header>

      {/* typing indicator showing text typed by others */}
      <div className="typingArea">
        {getTypingUsersText().length > 0 ? (
          getTypingUsersText().map((t) => (
            <div key={t.uid} className="typingBubble">
              <strong>{t.uid}</strong> typing: <span className="typingText">"{t.text}"</span>
            </div>
          ))
        ) : null}
      </div>

      {/* messages */}
      <main className="msgArea" role="log" aria-live="polite">
        {messages.map((m) => {
          const mine = normalizeUID(m.uid) === CURRENT_UID;
          return (
            <article
              key={m.id}
              className={`msgRow ${mine ? "mine" : "other"}`}
              onContextMenu={(ev) => onMsgContext(m, ev)}
              onTouchStart={(ev) => onMsgMouseDown(m, ev)}
              onTouchEnd={onMsgMouseUp}
              onMouseDown={(ev) => { if (ev.button === 0) onMsgMouseDown(m, ev); }}
              onMouseUp={onMsgMouseUp}
              aria-label={`message from ${m.uid}`}
            >
              <div className={`bubble ${mine ? "mineBubble" : "otherBubble"}`}>
                <div className="msgText">{m.text}</div>

                {m.edited && <div className="editedTag">edited</div>}

                <div className="msgFooter">
                  <span className="time">
                    {m.createdAt?.seconds ? new Date(m.createdAt.seconds * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                  </span>
                  {mine && <span className="seen">{Array.isArray(m.readBy) ? (m.readBy.length > 1 ? "Seen" : "Sent") : ""}</span>}
                </div>

                <div className="msgControls">
                  {(mine || isOwner()) && (
                    <>
                      <button className="ctrlBtn" onClick={() => { setEditingMsg(m); setText(m.text); inputRef.current?.focus(); }}>Edit</button>
                      <button className="ctrlBtn danger" onClick={() => deleteMessage(m)}>Delete</button>
                    </>
                  )}
                  <button className="ctrlBtn" onClick={() => copyToClipboard(m.text, "Message copied")}>Copy</button>
                </div>
              </div>
            </article>
          );
        })}
        <div ref={listRef} />
      </main>

      {/* input */}
      <form className="inputBar" onSubmit={sendMsg} aria-label="Send message">
        {editingMsg && (
          <div className="editBanner">
            Editing...
            <button className="btn tiny ghost" onClick={(ev) => { ev.preventDefault(); setEditingMsg(null); setText(""); }}>Cancel</button>
          </div>
        )}

        <input
          ref={inputRef}
          className="textInput"
          value={text}
          onChange={(e) => onInputChange(e.target.value)}
          placeholder="Type a message"
          aria-label="Message input"
          autoComplete="off"
        />

        <button
          type="submit"
          className={`btn primary sendBtn ${processing ? "loading" : ""}`}
          disabled={!text.trim() || processing}
        >
          {editingMsg ? "Update" : "Send"}
        </button>
      </form>

      {/* kick modal */}
      {showKickModal && (
        <div className="modalLayer" role="dialog" aria-modal="true">
          <div className="modal">
            <h3>Kick user</h3>
            <p className="muted">Enter the UID (exact) to remove and block from room.</p>
            <input value={kickUid} onChange={(e) => setKickUid(e.target.value)} placeholder="uid" />
            <div className="modalBtns">
              <button className="btn danger" onClick={kickUser}>Kick</button>
              <button className="btn ghost" onClick={() => setShowKickModal(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* message meta modal (long press) */}
      {showMsgModal && selectedMsgMeta && (
        <div className="modalLayer" role="dialog" aria-modal="true">
          <div className="modal">
            <h3>Message info</h3>
            <div className="metaRow"><strong>Message ID:</strong> <span className="mono">{selectedMsgMeta.id}</span></div>
            <div className="metaRow"><strong>Sender UID:</strong> <span className="mono">{selectedMsgMeta.uid}</span></div>
            <div className="metaRow"><strong>Text:</strong> <span>{selectedMsgMeta.text}</span></div>
            <div className="modalBtns">
              <button className="btn" onClick={() => copyToClipboard(selectedMsgMeta.id, "ID copied")}>Copy ID</button>
              <button className="btn" onClick={() => copyToClipboard(selectedMsgMeta.uid, "UID copied")}>Copy UID</button>
              <button className="btn ghost" onClick={() => setShowMsgModal(false)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* toasts */}
      <div className="toastBox" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className="toast">{t.m}</div>)}
      </div>

      {/* styles */}
      <style>{`
        :root {
          --bg: #f6f8fb;
          --card: #ffffff;
          --text: #0b1b2b;
          --muted: #5f6b76;
          --sent: #b7f0d6; /* unique sent color */
          --recv: #ffffff;
          --accent: #2b8bff;
          --danger: #ff615e;
        }
        *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
        html,body,#root{height:100%;margin:0;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,"Helvetica Neue",Arial}

        .chatWrap{display:flex;flex-direction:column;height:100vh;background:linear-gradient(180deg,#e9f2ff 0%, #f6f8fb 100%);color:var(--text)}

        /* header */
        .header{display:flex;align-items:center;gap:12px;padding:10px 12px;background:transparent;border-bottom:1px solid rgba(11,27,38,0.06);position:sticky;top:0;z-index:40}
        .btn{border:0;background:transparent;padding:8px 12px;border-radius:10px;cursor:pointer;font-weight:600;color:var(--text)}
        .btn.icon.back{font-size:20px}
        .roomInfo{flex:1;min-width:0}
        .roomName{font-weight:700;font-size:17px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .roomMeta{font-size:13px;color:var(--muted);margin-top:3px}
        .headerActions{display:flex;gap:8px;align-items:center}

        /* typing area */
        .typingArea{padding:6px 12px;display:flex;flex-direction:column;gap:6px}
        .typingBubble{background:#fff;border:1px solid rgba(11,27,38,0.04);padding:8px 10px;border-radius:12px;font-size:13px;color:var(--muted)}
        .typingText{color:#0b3450;font-style:italic}

        /* messages */
        .msgArea{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:8px;-webkit-overflow-scrolling:touch}
        .msgRow{display:flex;width:100%}
        .msgRow.mine{justify-content:flex-end}
        .msgRow.other{justify-content:flex-start}
        .bubble{max-width:78%;padding:10px 14px;border-radius:16px;position:relative;box-shadow: 0 1px 0 rgba(11,27,38,0.03)}
        .mineBubble{background:var(--sent);color:var(--text);border-bottom-right-radius:6px}
        .otherBubble{background:var(--recv);color:var(--text);border:1px solid rgba(11,27,38,0.03);border-bottom-left-radius:6px}
        .msgText{font-size:15px;line-height:1.35;white-space:pre-wrap}
        .editedTag{font-size:11px;color:var(--muted);margin-top:6px}
        .msgFooter{display:flex;gap:8px;align-items:center;justify-content:flex-end;margin-top:6px;font-size:11px;color:var(--muted)}
        .seen{font-weight:700;color:var(--muted)}
        .msgControls{display:flex;gap:8px;margin-top:8px;justify-content:flex-end}
        .ctrlBtn{background:transparent;border:1px solid rgba(11,27,38,0.04);padding:6px 8px;border-radius:8px;cursor:pointer;font-size:12px}
        .ctrlBtn.danger{border-color:rgba(255,97,94,0.12);color:var(--danger)}

        /* input */
        .inputBar{display:flex;gap:8px;align-items:center;padding:10px;background:transparent;border-top:1px solid rgba(11,27,38,0.04)}
        .textInput{flex:1;padding:12px 14px;border-radius:22px;border:1px solid rgba(11,27,38,0.06);font-size:15px;min-height:44px;outline:none;background:#fff}
        .textInput:focus{box-shadow:0 6px 20px rgba(43,139,255,0.08);border-color:rgba(43,139,255,0.18)}
        .sendBtn{background:var(--accent);color:#fff;border-radius:20px;padding:10px 14px;min-width:68px}
        .sendBtn[disabled]{opacity:0.5;cursor:default}

        .editBanner{display:flex;gap:10px;align-items:center;padding:6px 10px;background:#fff8e6;color:#806400;border-radius:8px;margin-bottom:6px}
        .editBanner .btn{padding:6px 8px;border-radius:8px}

        /* modal */
        .modalLayer{position:fixed;inset:0;background:rgba(3,12,20,0.45);display:flex;align-items:center;justify-content:center;z-index:90}
        .modal{background:#fff;padding:16px;border-radius:12px;width:92%;max-width:420px;box-shadow:0 14px 40px rgba(2,10,20,0.18)}
        .modal h3{margin:0 0 8px 0}
        .modal .muted{color:var(--muted);font-size:13px;margin-bottom:8px}
        .modal input{width:100%;padding:10px;border-radius:8px;border:1px solid rgba(11,27,38,0.06);margin-bottom:10px}
        .modalBtns{display:flex;gap:8px}

        /* toasts */
        .toastBox{position:fixed;right:14px;bottom:14px;display:flex;flex-direction:column;gap:8px;z-index:95}
        .toast{background:rgba(0,0,0,0.7);color:#fff;padding:10px 12px;border-radius:8px;font-size:13px}

        /* responsive */
        @media (max-width:640px){
          .bubble{max-width:88%}
          .roomName{font-size:15px}
          .typingBubble{font-size:13px}
          .ctrlBtn{font-size:12px;padding:6px 8px}
        }
      `}</style>
    </motion.div>
  );
}
