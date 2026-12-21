import { lazy, Suspense } from "react";
import { BrowserRouter, Link, Navigate, Routes, Route } from "react-router-dom";
import App from "./App";
import { CartProvider } from "./context/CartContext";
import { AuthProvider } from "./context/AuthContext";
import ProtectedRoute from "./components/ProtectedRoute";
import FloatingCart from "./components/FloatingCart";
import { WishlistProvider } from "./context/WishlistContext";
import { ShoppingAssistantProvider } from "./context/ShoppingAssistantContext";

const ProductDetails = lazy(() => import("./pages/ProductDetails"));
const CartPage = lazy(() => import("./pages/CartPage"));
const CheckoutPage = lazy(() => import("./pages/CheckoutPage"));
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));
const OrdersPage = lazy(() => import("./pages/OrdersPage"));
const AccountPage = lazy(() => import("./pages/AccountPage"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const QrApprovalPage = lazy(() => import("./pages/QrApprovalPage"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));

function AppRoutes() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CartProvider>
          <WishlistProvider>
            <ShoppingAssistantProvider>
              <Suspense
                fallback={
                  <main className="mx-auto max-w-7xl p-6">
                    <p role="status">Loading page…</p>
                  </main>
                }
              >
                <Routes>
                  <Route path="/" element={<App />} />
                  <Route path="/products" element={<Navigate to="/?browse=1" replace />} />
                  <Route path="/products/:productId" element={<ProductDetails />} />
                  <Route path="/cart" element={<CartPage />} />

                  <Route path="/login" element={<Login />} />
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/register" element={<Register />} />
                  <Route path="/qr-payment" element={<QrApprovalPage />} />
                  <Route element={<ProtectedRoute />}>
                    <Route path="/checkout" element={<CheckoutPage />} />
                    <Route path="/orders" element={<OrdersPage />} />
                    <Route path="/orders/:orderId" element={<OrdersPage />} />
                    <Route
                      path="/orders/:orderId/invoice"
                      element={<Navigate to=".." relative="path" replace />}
                    />
                    <Route path="/account" element={<AccountPage />} />
                    <Route path="/account/:section" element={<AccountPage />} />
                    <Route path="/admin" element={<AdminDashboard />} />
                  </Route>
                  <Route
                    path="*"
                    element={
                      <main className="mx-auto max-w-xl p-6 sm:py-16">
                        <h1 className="text-2xl font-bold text-[#12342b]">Page not found</h1>
                        <p className="mt-3 text-slate-600">
                          This page may have moved or been removed.
                        </p>
                        <Link
                          to="/"
                          className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-[#17463a] px-4 font-semibold text-white"
                        >
                          Back to ShopVerse
                        </Link>
                      </main>
                    }
                  />
                </Routes>
              </Suspense>
              <FloatingCart />
            </ShoppingAssistantProvider>
          </WishlistProvider>
        </CartProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default AppRoutes;
