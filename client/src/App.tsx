import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./components/AppLayout";
import { GuestOnly, RequireAuth } from "./components/RequireAuth";
import Bots from "./pages/Bots";
import Documents from "./pages/Documents";
import Login from "./pages/Login";
import NotFound from "./pages/NotFound";
import Register from "./pages/Register";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route path="/" element={<Navigate to="/bots" replace />} />
        <Route path="/bots" element={<Bots />} />
        <Route path="/bots/:botId/documents" element={<Documents />} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
