
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export interface AuthUser {
  id: number;
  fullName: string;
  email: string;
}

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  refreshUser: () => Promise<void>;
  logout: (options?: { toStorefront?: boolean }) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
        credentials: "include",
      });

      if (!response.ok) {
        setUser(null);
        return;
      }

      const data = await response.json();

      setUser(
        data.authenticated
          ? {
              id: data.id,
              fullName: data.fullName,
              email: data.email,
            }
          : null
      );
    } catch (error) {
      console.error("Unable to check the login session:", error);
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isActive = true;

    async function checkSession() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
          credentials: "include",
        });

        if (!response.ok) {
          if (isActive) setUser(null);
          return;
        }

        const data = await response.json();

        if (isActive) {
          setUser(
            data.authenticated
              ? {
                  id: data.id,
                  fullName: data.fullName,
                  email: data.email,
                }
              : null
          );
        }
      } catch (error) {
        console.error("Unable to check the login session:", error);

        if (isActive) setUser(null);
      } finally {
        if (isActive) setIsLoading(false);
      }
    }

    void checkSession();

    return () => {
      isActive = false;
    };
  }, []);

  const logout = useCallback(async ({ toStorefront = false }: { toStorefront?: boolean } = {}) => {
    const csrfResponse = await fetch(`${API_BASE_URL}/api/auth/csrf`, {
      credentials: "include",
    });

    if (!csrfResponse.ok) {
      throw new Error("Unable to initialize secure logout.");
    }

    const csrfData: { token: string } = await csrfResponse.json();

    const response = await fetch(`${API_BASE_URL}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
      headers: {
        "X-XSRF-TOKEN": csrfData.token,
      },
    });

    if (!response.ok) {
      throw new Error("Logout failed. Please try again.");
    }

    if (toStorefront) window.location.replace("/");
    else setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: user !== null,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }

  return context;
}
