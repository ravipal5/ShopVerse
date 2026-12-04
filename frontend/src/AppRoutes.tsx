
import { BrowserRouter, Navigate, Routes, Route } from "react-router-dom";
import App from "./App";
import ProductDetails from "./pages/ProductDetails";
import CartPage from "./pages/CartPage";
import { CartProvider } from "./context/CartContext";
import CheckoutPage from "./pages/CheckoutPage";
import Login from "./pages/Login";
import Register from "./pages/Register";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import OrdersPage from "./pages/OrdersPage";
import AccountPage from "./pages/AccountPage";
import ForgotPassword from "./pages/ForgotPassword";
import FloatingCart from "./components/FloatingCart";
import QrApprovalPage from "./pages/QrApprovalPage";
import { WishlistProvider } from "./context/WishlistContext";
import AdminDashboard from "./pages/AdminDashboard";
import { ShoppingAssistantProvider } from "./context/ShoppingAssistantContext";

function AppRoutes() {
  return (
    <BrowserRouter>
     <AuthProvider>
      <CartProvider>
       <WishlistProvider>
        <ShoppingAssistantProvider>
        <Routes>
          <Route path="/" element={<App />} />
          <Route path="/products" element={<Navigate to="/?browse=1" replace />} />
          <Route
            path="/products/:productId"
            element={<ProductDetails />}
          />
          <Route path="/cart" element={<CartPage />} />

          <Route path="/login" element={<Login />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/register" element={<Register />} />
          <Route path="/qr-payment" element={<QrApprovalPage />} />
          <Route element={<ProtectedRoute />}>
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/orders" element={<OrdersPage />} />
              <Route path="/orders/:orderId" element={<OrdersPage />} />
              <Route path="/orders/:orderId/invoice" element={<Navigate to=".." relative="path" replace />} />
              <Route path="/account" element={<AccountPage />} />
              <Route path="/account/:section" element={<AccountPage />} />
              <Route path="/admin" element={<AdminDashboard />} />
            </Route>
        </Routes>
        <FloatingCart />
        </ShoppingAssistantProvider>
       </WishlistProvider>
      </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default AppRoutes;
