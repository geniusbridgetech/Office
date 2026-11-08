
import { HashRouter as Router } from "react-router-dom";
import Auth from "../Navigation/Auth";
import Login from "../Navigation/Login";
import { useAuth } from "../context/AuthContext";

export default function Navigation() {
  const { isLoggedIn } = useAuth();
  return (
    <div className="flex-1 h-full min-h-0 w-full flex flex-col overflow-y-auto custom-scrollbar">
      <Router>
        {isLoggedIn ? <Auth /> : <Login />}
      </Router>
    </div>
  );
}

