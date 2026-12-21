"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignInButton, SignUpButton, UserButton, useUser } from "@clerk/nextjs";
import {
  ArrowRight,
  Car,
  ChevronDown,
  LayoutDashboard,
  LogIn,
  MessageSquare,
  Plus,
  Scissors,
  Sparkles,
  Store,
  UserCircle,
  Users,
} from "lucide-react";
import { BackendWakeupBanner } from "@/components/BackendWakeupBanner";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Input,
  LinkButton,
  PortalHeader,
} from "@/components/ui";
import { useApiClient } from "@/lib/clerk-api";

interface OwnerShopSummary {
  id: number;
  slug: string;
  name: string;
}

export default function OwnerLandingPage() {
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const { fetch: authFetch } = useApiClient();
  const [userShops, setUserShops] = useState<OwnerShopSummary[]>([]);
  const [loadingShops, setLoadingShops] = useState(false);
  const [showShopsDropdown, setShowShopsDropdown] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    if (!isLoaded || !userId) {
      return;
    }

    let isMounted = true;

    async function fetchUserShops(currentUserId: string) {
      setLoadingShops(true);
      try {
        const shops = await authFetch<OwnerShopSummary[]>(
          `/users/${currentUserId}/shops`
        );
        if (isMounted) {
          setUserShops(Array.isArray(shops) ? shops : []);
        }
      } catch (error) {
        console.error("Failed to fetch user shops:", error);
        if (isMounted) {
          setUserShops([]);
        }
      } finally {
        if (isMounted) {
          setLoadingShops(false);
        }
      }
    }

    fetchUserShops(userId);

    return () => {
      isMounted = false;
    };
  }, [isLoaded, userId, authFetch]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (showShopsDropdown && !target.closest(".shops-dropdown-container")) {
        setShowShopsDropdown(false);
      }
    };

    if (showShopsDropdown) {
      document.addEventListener("click", handleClickOutside);
      return () => document.removeEventListener("click", handleClickOutside);
    }
  }, [showShopsDropdown]);

  const features = [
    {
      icon: MessageSquare,
      title: "AI-Powered Chat",
      description: "Manage your shop through natural conversation",
    },
    {
      icon: Scissors,
      title: "Service Management",
      description: "Add, edit, and track your catalog pricing and durations",
    },
    {
      icon: Users,
      title: "Stylist Scheduling",
      description: "Coordinate team availability, shifts, and time off",
    },
  ];

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-50 flex flex-col">
      <BackendWakeupBanner />

      <PortalHeader
        subtitle="Owner Portal"
        badge="Multi-Tenant"
        maxWidthClassName="max-w-5xl"
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            {isLoaded && user && (
              <div className="relative shops-dropdown-container">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowShopsDropdown(!showShopsDropdown)}
                >
                  <Store
                    className="w-3.5 h-3.5 text-indigo-300"
                    aria-hidden="true"
                  />
                  <span>
                    {loadingShops
                      ? "Loading..."
                      : `My Shops (${userShops.length})`}
                  </span>
                  {userShops.length > 0 && (
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        showShopsDropdown ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  )}
                </Button>

                {userShops.length > 0 && showShopsDropdown && (
                  <div className="absolute right-0 mt-2 w-64 bg-[#111726] border border-slate-800/90 rounded-xl shadow-2xl z-50 p-2 space-y-1">
                    {userShops.map((shop) => (
                      <button
                        key={shop.id}
                        type="button"
                        onClick={() => {
                          setShowShopsDropdown(false);
                          router.push(`/s/${shop.slug}/owner`);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-[#182034] transition-colors cursor-pointer"
                      >
                        <div className="text-sm font-medium text-slate-50">
                          {shop.name}
                        </div>
                        <div className="text-xs text-slate-400 font-mono">
                          /{shop.slug}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {isLoaded && user ? (
              <UserButton />
            ) : (
              <div className="flex items-center gap-2">
                <SignInButton mode="modal" forceRedirectUrl="/owner-landing">
                  <Button type="button" variant="secondary" size="sm">
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                    Sign In
                  </Button>
                </SignInButton>
                <SignUpButton mode="modal" forceRedirectUrl="/onboarding">
                  <Button type="button" variant="primary" size="sm">
                    <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                    Sign Up
                  </Button>
                </SignUpButton>
              </div>
            )}

            <LinkButton href="/employee" variant="ghost" size="sm">
              <UserCircle className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Employee Portal</span>
            </LinkButton>
          </div>
        }
      />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-2xl space-y-10">
          {/* Hero */}
          <div className="text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center">
              <Store className="w-8 h-8" aria-hidden="true" />
            </div>
            <h1 className="text-3xl font-bold text-slate-50">
              Welcome to Convo
            </h1>
            <p className="text-sm sm:text-base text-slate-300 max-w-md mx-auto">
              Manage your salon, barbershop, or cab operation inside an isolated workspace, or explore the interactive demo right away.
            </p>
            <div>
              <LinkButton href="/demo/owner" variant="primary" size="lg">
                <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
                View Demo Dashboard
              </LinkButton>
            </div>
          </div>

          {/* Primary Cards */}
          <div className="grid md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => {
                if (!isLoaded || !user) {
                  router.push(
                    `/sign-up?redirect_url=${encodeURIComponent("/onboarding")}`
                  );
                } else {
                  router.push("/onboarding");
                }
              }}
              className="bg-[#111726] border border-slate-800/90 hover:border-slate-700 rounded-2xl p-6 text-left transition-colors group cursor-pointer"
            >
              <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center mb-4">
                <Plus className="w-5 h-5" aria-hidden="true" />
              </div>
              <h2 className="text-lg font-semibold text-slate-50 mb-1.5">
                Create a New Shop
              </h2>
              <p className="text-sm text-slate-300 mb-4">
                Set up your business in minutes with guided onboarding.
                {!isLoaded || !user ? " (Sign in required)" : ""}
              </p>
              <span className="text-sm font-medium text-indigo-300 inline-flex items-center gap-1.5 group-hover:gap-2 transition-all">
                Get started <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </span>
            </button>

            <Card className="p-6 text-left flex flex-col justify-between">
              <div>
                <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center mb-4">
                  <Store className="w-5 h-5" aria-hidden="true" />
                </div>
                <h2 className="text-lg font-semibold text-slate-50 mb-1.5">
                  Access Your Shop
                </h2>
                <p className="text-sm text-slate-300 mb-4">
                  Enter your shop slug to open your owner dashboard.
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget;
                  const input = form.elements.namedItem(
                    "slug"
                  ) as HTMLInputElement;
                  if (input.value.trim()) {
                    router.push(`/s/${input.value.trim()}/owner`);
                  }
                }}
                className="flex gap-2"
              >
                <div className="flex-1 min-w-0">
                  <Input
                    name="slug"
                    type="text"
                    placeholder="your-shop-slug"
                    aria-label="Shop slug"
                  />
                </div>
                <Button type="submit" variant="primary" size="md">
                  Go
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </form>
            </Card>
          </div>

          {/* Secondary Portals */}
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => {
                if (!isLoaded || !user) {
                  router.push(
                    `/sign-up?redirect_url=${encodeURIComponent("/onboarding/cab")}`
                  );
                } else {
                  router.push("/onboarding/cab");
                }
              }}
              className="w-full bg-[#111726] border border-slate-800/90 hover:border-slate-700 rounded-2xl p-5 flex items-center justify-between gap-4 transition-colors group cursor-pointer"
            >
              <div className="flex items-center gap-4 text-left">
                <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center shrink-0">
                  <Car className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-50">
                    I Run a Cab Service
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Configure driver dispatch, vehicle tiers, and ride quoting
                    {!isLoaded || !user ? " (Sign in required)" : ""}
                  </p>
                </div>
              </div>
              <ArrowRight
                className="w-5 h-5 text-slate-400 group-hover:text-indigo-300 transition-colors shrink-0"
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              onClick={() => router.push("/employee")}
              className="w-full bg-[#111726] border border-slate-800/90 hover:border-slate-700 rounded-2xl p-5 flex items-center justify-between gap-4 transition-colors group cursor-pointer"
            >
              <div className="flex items-center gap-4 text-left">
                <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center shrink-0">
                  <UserCircle className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-slate-50">
                      Employee Portal
                    </h3>
                    <Badge variant="neutral">PIN Login</Badge>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    For stylists and staff members to check schedules and request time off
                  </p>
                </div>
              </div>
              <ArrowRight
                className="w-5 h-5 text-slate-400 group-hover:text-indigo-300 transition-colors shrink-0"
                aria-hidden="true"
              />
            </button>
          </div>

          {/* Features */}
          <div className="space-y-4">
            <p className="text-xs font-semibold text-slate-400 text-center uppercase tracking-wider">
              What you can do with Convo
            </p>
            <div className="grid md:grid-cols-3 gap-4">
              {features.map((feature) => (
                <Card key={feature.title} className="text-center">
                  <CardContent className="space-y-2.5">
                    <div className="w-10 h-10 mx-auto rounded-xl bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 flex items-center justify-center">
                      <feature.icon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h4 className="text-sm font-semibold text-slate-50">
                      {feature.title}
                    </h4>
                    <p className="text-xs text-slate-300">
                      {feature.description}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>

          <p className="text-center text-xs text-slate-400">
            Setting up a new shop?{" "}
            <Link
              href="/onboarding"
              className="text-indigo-300 hover:text-indigo-200 underline underline-offset-2"
            >
              Start onboarding
            </Link>
            {" · "}
            <Link
              href="/"
              className="text-indigo-300 hover:text-indigo-200 underline underline-offset-2"
            >
              Back to Convo home
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
