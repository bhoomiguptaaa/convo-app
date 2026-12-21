"use client";

import React, { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Clock,
  Loader2,
  MapPin,
  Search,
  Store,
  Users,
  WifiOff,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Input,
  PortalHeader,
} from "@/components/ui";
import { apiFetch, isApiError } from "@/lib/api";

type Shop = {
  id: number;
  slug: string;
  name: string;
  timezone?: string;
  address?: string;
};

type FetchState = "idle" | "loading" | "success" | "error";
type ErrorType = "network" | "server" | "empty" | null;

const subscribeToStorage = (onStoreChange: () => void) => {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
};
const getRecentShopSnapshot = () =>
  localStorage.getItem("employee_recent_shop");
const getRecentShopServerSnapshot = () => null;

function classifyShopFetchError(err: unknown): {
  type: ErrorType;
  message: string;
} {
  if (isApiError(err)) {
    if (err.status === 503) {
      return {
        type: "network",
        message: "Backend server is unavailable. Please try again later.",
      };
    }
    if (err.status >= 500) {
      return {
        type: "server",
        message: "Server error. Please try again later.",
      };
    }
    return {
      type: "server",
      message: err.detail || "Failed to load shops.",
    };
  }
  return {
    type: "network",
    message: "Connection error. Please check your network.",
  };
}

export default function EmployeeShopSelectionPage() {
  const router = useRouter();
  const [shops, setShops] = useState<Shop[]>([]);
  const [fetchState, setFetchState] = useState<FetchState>("loading");
  const [errorType, setErrorType] = useState<ErrorType>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const recentShop = useSyncExternalStore(
    subscribeToStorage,
    getRecentShopSnapshot,
    getRecentShopServerSnapshot
  );

  const applyShopsSuccess = useCallback((data: Shop[]) => {
    setShops(data);
    setFetchState("success");
    setErrorType(data.length === 0 ? "empty" : null);
    setErrorMessage("");
  }, []);

  const applyShopsError = useCallback((err: unknown) => {
    console.error("Failed to fetch shops:", err);
    const mapped = classifyShopFetchError(err);
    setFetchState("error");
    setErrorType(mapped.type);
    setErrorMessage(mapped.message);
  }, []);

  const fetchShops = useCallback(() => {
    setFetchState("loading");
    setErrorType(null);
    setErrorMessage("");
    void apiFetch<Shop[]>("/registry/shops", { skipAuth: true })
      .then(applyShopsSuccess)
      .catch(applyShopsError);
  }, [applyShopsSuccess, applyShopsError]);

  useEffect(() => {
    let cancelled = false;
    void apiFetch<Shop[]>("/registry/shops", { skipAuth: true })
      .then((data) => {
        if (!cancelled) applyShopsSuccess(data);
      })
      .catch((err) => {
        if (!cancelled) applyShopsError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [applyShopsSuccess, applyShopsError]);

  function selectShop(slug: string) {
    localStorage.setItem("employee_recent_shop", slug);
    router.push(`/employee/${slug}`);
  }

  const filteredShops = shops.filter(
    (shop) =>
      shop.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      shop.slug.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const hasRecentShop = recentShop && shops.find((s) => s.slug === recentShop);
  const isLoading = fetchState === "loading";
  const hasError = fetchState === "error";

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-50 flex flex-col">
      <PortalHeader
        subtitle="Employee Portal"
        navLinks={[
          { href: "/s/atelier-studio/chat", label: "Customer Chat" },
          { href: "/demo/owner", label: "Owner Demo" },
        ]}
      />

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <Card className="w-full max-w-md p-6 sm:p-8 shadow-2xl">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 mb-4">
              <Users className="w-7 h-7" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-bold text-slate-50">
              Employee Portal
            </h1>
            <p className="text-sm text-slate-300 mt-1">
              Select your shop to sign in with your PIN
            </p>
            <div className="mt-3">
              <Badge variant="accent">Demo Shop PIN: 1234</Badge>
            </div>
          </div>

          {hasRecentShop && (
            <div className="mb-5">
              <p className="text-xs font-medium text-slate-400 mb-2">
                Continue where you left off
              </p>
              <button
                type="button"
                onClick={() => selectShop(recentShop!)}
                className="w-full flex items-center justify-between p-3.5 rounded-xl bg-indigo-500/15 border border-indigo-500/30 hover:bg-indigo-500/20 transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg bg-indigo-500/20 text-indigo-300 flex items-center justify-center">
                    <Clock className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-semibold text-slate-50">
                      {shops.find((s) => s.slug === recentShop)?.name ||
                        recentShop}
                    </p>
                    <p className="text-xs text-slate-300">Recent shop</p>
                  </div>
                </div>
                <ArrowRight
                  className="w-4 h-4 text-indigo-300 group-hover:translate-x-0.5 transition-transform"
                  aria-hidden="true"
                />
              </button>
            </div>
          )}

          {hasRecentShop && (
            <div className="flex items-center gap-3 mb-5">
              <div className="flex-1 h-px bg-slate-800" />
              <span className="text-xs text-slate-400">or select a shop</span>
              <div className="flex-1 h-px bg-slate-800" />
            </div>
          )}

          <div className="mb-4">
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search shops..."
              aria-label="Search shops"
              icon={<Search className="w-4 h-4" aria-hidden="true" />}
            />
          </div>

          <div className="space-y-2 max-h-[280px] overflow-y-auto scrollbar-hide">
            {isLoading ? (
              <div className="text-center py-8">
                <Loader2
                  className="w-7 h-7 text-indigo-400 animate-spin mx-auto mb-2"
                  aria-hidden="true"
                />
                <p className="text-sm text-slate-300">Loading shops...</p>
              </div>
            ) : hasError ? (
              <div className="text-center py-6 space-y-2">
                {errorType === "network" ? (
                  <WifiOff
                    className="w-8 h-8 text-amber-300 mx-auto"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertCircle
                    className="w-8 h-8 text-rose-300 mx-auto"
                    aria-hidden="true"
                  />
                )}
                <p className="text-sm text-rose-300">{errorMessage}</p>
                <p className="text-xs text-slate-400">
                  {errorType === "network"
                    ? "Make sure the backend server is running."
                    : "Please try again later."}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={fetchShops}
                >
                  Try again
                </Button>
              </div>
            ) : filteredShops.length === 0 ? (
              <div className="text-center py-8">
                <Store
                  className="w-8 h-8 text-slate-400 mx-auto mb-2"
                  aria-hidden="true"
                />
                <p className="text-sm text-slate-300">
                  {searchQuery ? "No shops found" : "No shops available"}
                </p>
              </div>
            ) : (
              filteredShops.map((shop) => (
                <button
                  type="button"
                  key={shop.id}
                  onClick={() => selectShop(shop.slug)}
                  className="w-full flex items-center justify-between p-3.5 rounded-xl bg-[#182034] border border-slate-700/80 hover:border-slate-600 transition-colors group cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center shrink-0">
                      <Building2 className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="text-left min-w-0">
                      <p className="text-sm font-medium text-slate-50 truncate">
                        {shop.name}
                      </p>
                      <p className="text-xs text-slate-400 flex items-center gap-1 truncate mt-0.5">
                        {shop.address ? (
                          <>
                            <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{shop.address}</span>
                          </>
                        ) : (
                          shop.slug
                        )}
                      </p>
                    </div>
                  </div>
                  <ArrowRight
                    className="w-4 h-4 text-slate-400 group-hover:text-indigo-300 transition-colors shrink-0"
                    aria-hidden="true"
                  />
                </button>
              ))
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800/90">
            <p className="text-xs text-slate-400 mb-2">
              Or enter shop URL slug directly:
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const formData = new FormData(e.target as HTMLFormElement);
                const slug = formData.get("manual-slug") as string;
                if (slug?.trim()) {
                  selectShop(slug.trim().toLowerCase());
                }
              }}
              className="flex gap-2"
            >
              <div className="flex-1 min-w-0">
                <Input
                  type="text"
                  name="manual-slug"
                  placeholder="e.g., atelier-studio"
                  aria-label="Shop slug"
                />
              </div>
              <Button type="submit" variant="primary" size="md">
                Go
              </Button>
            </form>
          </div>
        </Card>
      </main>
    </div>
  );
}
