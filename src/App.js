import React, { useEffect, useState } from "react";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Dashboard from "./pages/Dashboard";
import "./index.css";

function App() {
  const [user, setUser] = useState(null);
  const [page, setPage] = useState("login");

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });
    return () => unsub();
  }, []);

  if (user) return <Dashboard user={user} />;

  return (
    <div className="main-wrap">
      {page === "login" ? (
        <Login toSignup={() => setPage("signup")} />
      ) : (
        <Signup toLogin={() => setPage("login")} />
      )}
    </div>
  );
}

export default App;
