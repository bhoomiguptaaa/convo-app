/**
 * Clerk Sign Up Page - Convo Styled
 * 
 * This page renders Clerk's SignUp component with Convo's futuristic dark UI/UX.
 * Supports redirect_url query param to return users to their intended destination.
 * 
 * Use Cases:
 * - "Create New Cab Service" button → /sign-up?redirect_url=/s/<slug>/owner/cab/setup
 * - Generic signup → /sign-up (redirects to /onboarding)
 */

"use client";

import { SignUp } from "@clerk/nextjs";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";

// Convo appearance configuration for Clerk Core 3 dark theme
const convoClerkAppearance = {
  variables: {
    // Core 3 palette matching Convo's dark theme
    colorPrimary: "#a855f7",
    colorPrimaryForeground: "#ffffff",
    colorForeground: "#f8fafc",
    colorMutedForeground: "#cbd5e1",
    colorMuted: "#1e293b",
    colorBackground: "#0f1629",
    colorInput: "#1a2235",
    colorInputForeground: "#ffffff",
    colorNeutral: "#e2e8f0",
    colorBorder: "rgba(148, 163, 184, 0.3)",
    colorDanger: "#ef4444",
    borderRadius: "0.75rem",
    fontFamily: "'Inter', system-ui, -apple-system, sans-serif",
  },
  elements: {
    // Root card styling with glassmorphism
    card: "bg-transparent shadow-none !text-slate-100",
    rootBox: "w-full",
    main: "!text-slate-100",

    // Header styling with high-contrast text
    headerTitle: "!text-white text-2xl font-bold",
    headerSubtitle: "!text-slate-300 tracking-wide",

    // Form elements with glow effects and crisp white text on dark inputs
    formButtonPrimary:
      "bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#00d4ff] hover:from-[#00d4ff] hover:via-[#7c3aed] hover:to-[#a855f7] " +
      "!text-white font-bold transition-all duration-500 transform hover:scale-[1.02] " +
      "shadow-[0_0_20px_rgba(168,85,247,0.5)] hover:shadow-[0_0_30px_rgba(0,212,255,0.6)] " +
      "border border-[#a855f7]/50 hover:border-[#00d4ff]/50",
    formFieldInput:
      "!bg-[#1a2235] backdrop-blur-sm border-2 border-slate-600/60 !text-white " +
      "focus:border-[#a855f7] focus:ring-2 focus:ring-[#a855f7]/40 focus:shadow-[0_0_15px_rgba(168,85,247,0.3)] " +
      "placeholder:!text-slate-400 transition-all duration-300 rounded-xl",
    formFieldInputShowPasswordButton: "!text-slate-300 hover:!text-white",
    otpCodeFieldInput: "!bg-[#1a2235] !text-white border-2 border-slate-600/60 rounded-xl",
    formFieldLabel: "!text-slate-200 font-semibold tracking-wide",
    formFieldHintText: "!text-slate-400 text-xs",
    formFieldAction: "!text-[#a855f7] hover:!text-[#00d4ff] transition-colors duration-300 font-medium",

    // Social buttons with white text visibility
    socialButtonsBlockButton:
      "!bg-[#1a2235] backdrop-blur-sm border-2 border-slate-600/50 !text-white " +
      "hover:!bg-[#243049] hover:border-[#a855f7]/60 hover:shadow-[0_0_15px_rgba(168,85,247,0.2)] " +
      "transition-all duration-300 transform hover:scale-[1.02]",
    socialButtonsBlockButtonText: "!text-white font-semibold",
    socialButtonsProviderIcon: "brightness-110 contrast-110",

    // Divider with subtle glow
    dividerLine: "bg-gradient-to-r from-transparent via-slate-600 to-transparent",
    dividerText: "!text-slate-300 px-3",

    // Footer & alternate links
    footer: "hidden",
    footerActionText: "!text-slate-300 text-sm",
    footerActionLink: "!text-[#a855f7] hover:!text-[#00d4ff] transition-colors duration-300",
    formResendCodeLink: "!text-[#00d4ff] hover:!text-[#a855f7]",
    alternativeMethodsBlockButtonText: "!text-slate-200",

    // Identity preview with glow
    identityPreview: "!bg-[#1a2235] backdrop-blur-sm border border-[#a855f7]/30",
    identityPreviewText: "!text-white font-medium",
    identityPreviewEditButton: "!text-[#a855f7] hover:!text-[#00d4ff] transition-colors duration-300",

    // Alert/Error styling with neon effect
    alert: "bg-[hsl(0,84%,60%)]/20 backdrop-blur-sm border border-[hsl(0,84%,60%)]/50 text-[hsl(0,84%,70%)] shadow-[0_0_15px_rgba(239,68,68,0.2)]",
    alertText: "text-[hsl(0,84%,70%)] font-medium",
  },
};

function SignUpContent() {
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get("redirect_url");
  
  // Determine where to go after sign up
  // Priority: redirect_url param > default onboarding
  const afterSignUpUrl = redirectUrl || "/onboarding";
  
  return (
    <div className="min-h-screen bg-[#0a0e1a] flex items-center justify-center p-4 relative overflow-hidden">
      {/* Animated Background gradient effects */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none" suppressHydrationWarning>
        <div className="absolute top-1/4 right-1/4 w-96 h-96 bg-[#a855f7]/10 rounded-full blur-3xl animate-pulse" />
        <div className="absolute bottom-1/4 left-1/4 w-96 h-96 bg-[#00d4ff]/10 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
        <div className="absolute top-1/2 right-1/2 w-96 h-96 bg-[#ec4899]/5 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '2s' }} />
        
        {/* Grid pattern overlay */}
        <div className="absolute inset-0 bg-[linear-gradient(rgba(168,85,247,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(168,85,247,0.03)_1px,transparent_1px)] bg-[size:50px_50px]" />
      </div>
      
      <div className="w-full max-w-md relative z-10">
        {/* Logo & Header with glow */}
        <div className="mb-8 text-center space-y-3">
          <div className="inline-block">
            <h1 className="text-5xl font-black bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#00d4ff] bg-clip-text text-transparent mb-2 drop-shadow-[0_0_30px_rgba(168,85,247,0.5)]">
              Convo
            </h1>
          </div>
          <p className="text-[hsl(215,20%,65%)] text-lg tracking-wide">
            Multi-Tenant AI Booking Platform
          </p>
          <div className="h-[2px] w-24 mx-auto bg-gradient-to-r from-transparent via-[#a855f7] to-transparent" />
        </div>
        
        {/* Glassmorphism container with neon border */}
        <div className="relative group">
          {/* Glow effect behind card */}
          <div className="absolute -inset-0.5 bg-gradient-to-r from-[#a855f7] via-[#ec4899] to-[#00d4ff] rounded-2xl blur opacity-30 group-hover:opacity-50 transition-opacity duration-500" />
          
          {/* Main card with glassmorphism */}
          <div className="relative backdrop-blur-2xl bg-gradient-to-br from-[#0f1629]/90 via-[#1a2235]/70 to-[#0f1629]/90 rounded-2xl border border-[#a855f7]/30 p-1 shadow-2xl shadow-[#a855f7]/20">
            <SignUp 
              appearance={convoClerkAppearance}
              forceRedirectUrl={afterSignUpUrl}
              signInUrl="/sign-in"
              fallbackRedirectUrl={afterSignUpUrl}
            />
          </div>
        </div>
        
        {/* Custom footer with hover effect */}
        <p className="text-center text-sm text-[hsl(215,20%,65%)] mt-8">
          Already have an account?{" "}
          <a 
            href={redirectUrl ? `/sign-in?redirect_url=${encodeURIComponent(redirectUrl)}` : "/sign-in"} 
            className="font-semibold text-[#a855f7] hover:text-[#00d4ff] transition-all duration-300 hover:drop-shadow-[0_0_8px_rgba(168,85,247,0.8)] relative group"
          >
            Sign in
            <span className="absolute -bottom-1 left-0 w-0 h-[2px] bg-gradient-to-r from-[#a855f7] to-[#00d4ff] group-hover:w-full transition-all duration-300" />
          </a>
        </p>
      </div>
    </div>
  );
}

export default function SignUpPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-[#0a0e1a]">
        <div className="animate-pulse text-[#a855f7]">Loading...</div>
      </div>
    }>
      <SignUpContent />
    </Suspense>
  );
}
