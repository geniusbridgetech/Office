// src/context/AuthContext.js
import { createContext, useContext, useEffect, useState } from "react";
import Loader from '../Utils/Loader/Loader'
const AuthContext = createContext();

export function AuthProvider({ children }) {
    const [isLoggedIn, setIsLoggedIn] = useState(() => localStorage.getItem("IsLoggedIn") === "1");
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        const checkAuth = () => {
            const loggedIn = localStorage.getItem("IsLoggedIn") === "1";
            setIsLoggedIn(loggedIn);
            setLoading(false);
        };

        window.addEventListener("storage", checkAuth);
        window.addEventListener("auth_state_changed", checkAuth);
        return () => {
            window.removeEventListener("storage", checkAuth);
            window.removeEventListener("auth_state_changed", checkAuth);
        };
    }, []);

    return (
        <AuthContext.Provider value={{ isLoggedIn, setIsLoggedIn, loading }}>
            {loading ? <Loader /> : children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    return useContext(AuthContext);
}
