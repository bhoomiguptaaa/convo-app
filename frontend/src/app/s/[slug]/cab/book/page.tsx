"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  Calendar,
  Car,
  Check,
  ChevronRight,
  DollarSign,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Plane,
  User,
  Users,
} from "lucide-react";
import { BackendWakeupBanner } from "@/components/BackendWakeupBanner";
import {
  Badge,
  Button,
  Card,
  Input,
  PortalHeader,
  Textarea,
} from "@/components/ui";
import { getApiBase, getShopBySlug, type Shop } from "@/lib/api";
import {
  addDaysToDateString,
  DEFAULT_SHOP_TIMEZONE,
  formatDateTimeInTimeZone,
  getDateInTimeZone,
  getTimeZoneShortLabel,
  normalizeTimeZone,
  toUtcIsoFromShopDateTime,
} from "@/lib/timezone";

type VehicleType = "SEDAN_4" | "SUV" | "VAN";

interface BookingResponse {
  booking_id: string;
  status: string;
  pickup_text: string;
  drop_text: string;
  pickup_time: string;
  vehicle_type: string;
  distance_miles: number;
  duration_minutes: number;
  raw_price: number;
  final_price: number;
  currency: string;
  pricing_breakdown: Record<string, number>;
  message: string;
}

const VEHICLE_OPTIONS: {
  value: VehicleType;
  label: string;
  capacity: string;
}[] = [
  { value: "SEDAN_4", label: "Sedan", capacity: "Up to 4 pax" },
  { value: "SUV", label: "SUV", capacity: "Up to 6 pax" },
  { value: "VAN", label: "Van", capacity: "Up to 10 pax" },
];

export default function CabBookPage() {
  const params = useParams();
  const router = useRouter();
  const slug = params?.slug as string;
  const API_BASE = getApiBase();

  const [shop, setShop] = useState<Shop | null>(null);
  const [shopLoading, setShopLoading] = useState(true);
  const [shopError, setShopError] = useState<string | null>(null);

  const [pickupLocation, setPickupLocation] = useState("");
  const [dropoffLocation, setDropoffLocation] = useState("");
  const [pickupDate, setPickupDate] = useState("");
  const [pickupTime, setPickupTime] = useState("");
  const [vehicleType, setVehicleType] = useState<VehicleType>("SEDAN_4");
  const [passengers, setPassengers] = useState(1);
  const [luggage, setLuggage] = useState(0);
  const [flightNumber, setFlightNumber] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [notes, setNotes] = useState("");

  const [step, setStep] = useState<"form" | "confirm" | "success">("form");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookingResult, setBookingResult] = useState<BookingResponse | null>(
    null
  );

  useEffect(() => {
    const tz = normalizeTimeZone(shop?.timezone || DEFAULT_SHOP_TIMEZONE);
    const todayInShop = getDateInTimeZone(tz);
    setPickupDate(addDaysToDateString(todayInShop, 1));
    setPickupTime("10:00");
  }, [shop?.timezone]);

  const activeTimeZone = normalizeTimeZone(shop?.timezone);
  const tzLabel = getTimeZoneShortLabel(activeTimeZone);

  useEffect(() => {
    async function loadShop() {
      setShopLoading(true);
      try {
        const shopData = await getShopBySlug(slug);
        setShop(shopData);
      } catch (err) {
        console.error("Failed to load shop:", err);
        setShopError("Shop not found");
      } finally {
        setShopLoading(false);
      }
    }

    if (slug) {
      loadShop();
    }
  }, [slug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickupLocation || !dropoffLocation || !pickupDate || !pickupTime) {
      setError("Please fill in all required fields");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const pickupIso = toUtcIsoFromShopDateTime(
        pickupDate,
        pickupTime,
        activeTimeZone
      );

      const res = await fetch(`${API_BASE}/s/${slug}/cab/book`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          pickup_text: pickupLocation,
          drop_text: dropoffLocation,
          pickup_time: pickupIso,
          vehicle_type: vehicleType,
          passengers,
          luggage,
          flight_number: flightNumber || undefined,
          customer_name: customerName || undefined,
          customer_email: customerEmail || undefined,
          customer_phone: customerPhone || undefined,
          notes: notes || undefined,
          channel: "WEB",
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Failed to create booking");
      }

      const data: BookingResponse = await res.json();
      setBookingResult(data);
      setStep("success");
    } catch (err) {
      console.error("Booking error:", err);
      setError(
        err instanceof Error ? err.message : "Failed to create booking"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const formatDuration = (minutes: number) => {
    const hours = Math.floor(minutes / 60);
    const mins = minutes % 60;
    if (hours > 0) {
      return `${hours}h ${mins}m`;
    }
    return `${mins} min`;
  };

  if (shopLoading) {
    return (
      <main
        role="status"
        className="min-h-screen bg-[#090d16] flex items-center justify-center"
      >
        <div className="text-center">
          <Loader2
            className="w-8 h-8 text-indigo-400 animate-spin mx-auto mb-3"
            aria-hidden="true"
          />
          <p className="text-sm text-slate-300">Loading cab service...</p>
        </div>
      </main>
    );
  }

  if (shopError) {
    return (
      <main className="min-h-screen bg-[#090d16] flex items-center justify-center p-4">
        <Card role="alert" className="p-8 max-w-sm w-full text-center space-y-4">
          <AlertCircle
            className="w-10 h-10 text-rose-300 mx-auto"
            aria-hidden="true"
          />
          <p className="text-sm text-rose-300">{shopError}</p>
          <Button type="button" variant="primary" onClick={() => router.push("/")}>
            Go Home
          </Button>
        </Card>
      </main>
    );
  }

  if (step === "success" && bookingResult) {
    return (
      <div className="min-h-screen bg-[#090d16] text-slate-50 flex flex-col">
        <PortalHeader
          subtitle={`${shop?.name || "Cab Booking"} · ${tzLabel}`}
          maxWidthClassName="max-w-2xl"
        />

        <main className="max-w-lg w-full mx-auto px-4 py-10 space-y-6">
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 flex items-center justify-center mx-auto mb-4">
              <Check className="w-8 h-8" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-bold text-slate-50 mb-1">
              Booking Confirmed
            </h1>
            <p className="text-sm text-slate-300">
              Your ride request has been submitted successfully.
            </p>
          </div>

          <Card className="p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="flex flex-col items-center gap-1 pt-1" aria-hidden="true">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                <div className="w-px h-8 bg-slate-700" />
                <div className="w-2.5 h-2.5 rounded-full bg-rose-400" />
              </div>
              <div className="flex-1 space-y-3">
                <div>
                  <p className="text-xs text-slate-400">Pickup</p>
                  <p className="text-sm font-medium text-slate-50">
                    {bookingResult.pickup_text}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-slate-400">Drop-off</p>
                  <p className="text-sm font-medium text-slate-50">
                    {bookingResult.drop_text}
                  </p>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-800/90 pt-4 grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-xs text-slate-400">Distance</p>
                <p className="text-sm font-semibold text-slate-50 tabular-nums mt-0.5">
                  {bookingResult.distance_miles.toFixed(1)} mi
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Duration</p>
                <p className="text-sm font-semibold text-slate-50 mt-0.5">
                  {formatDuration(bookingResult.duration_minutes)}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Vehicle</p>
                <p className="text-sm font-semibold text-slate-50 mt-0.5">
                  {bookingResult.vehicle_type}
                </p>
              </div>
            </div>

            <div className="border-t border-slate-800/90 pt-4 text-center text-xs text-slate-300">
              Pickup scheduled for{" "}
              <span className="text-slate-50 font-semibold">
                {formatDateTimeInTimeZone(
                  bookingResult.pickup_time,
                  activeTimeZone
                )}{" "}
                {tzLabel}
              </span>
            </div>

            <div className="border-t border-slate-800/90 pt-4 text-center">
              <p className="text-xs text-slate-400">Estimated Fare</p>
              <p className="text-3xl font-bold text-indigo-300 tabular-nums mt-1">
                ${bookingResult.final_price.toFixed(2)}
              </p>
              <p className="text-xs text-slate-300 mt-1">
                {bookingResult.message}
              </p>
            </div>

            <div className="text-center pt-1">
              <p className="text-xs text-slate-400 mb-1">Booking Reference</p>
              <Badge variant="accent" className="font-mono">
                {bookingResult.booking_id.slice(0, 8).toUpperCase()}
              </Badge>
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-semibold text-slate-50 mb-3">
              What happens next
            </h3>
            <ul className="space-y-2 text-xs text-slate-300">
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" aria-hidden="true" />
                <span>You&apos;ll receive confirmation with your trip details.</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" aria-hidden="true" />
                <span>The assigned driver will contact you before pickup.</span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Payment is settled at completion of your trip.</span>
              </li>
            </ul>
          </Card>

          <div className="text-center">
            <Button
              type="button"
              variant="primary"
              size="lg"
              onClick={() => {
                setStep("form");
                setBookingResult(null);
                setPickupLocation("");
                setDropoffLocation("");
              }}
            >
              Book Another Ride
            </Button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-50 flex flex-col">
      <BackendWakeupBanner />
      <PortalHeader
        subtitle={`${shop?.name || "Cab Quoting"} · ${tzLabel}`}
        badge="Ride Quote"
        maxWidthClassName="max-w-2xl"
        rightSlot={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              router.push(shop?.category === "cab" ? "/" : `/s/${slug}/chat`)
            }
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back
          </Button>
        }
      />

      <main className="max-w-2xl w-full mx-auto px-4 sm:px-6 py-6 flex-1">
        {error && (
          <div
            role="alert"
            className="mb-6 p-4 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm flex items-center gap-3"
          >
            <AlertCircle className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <Card className="p-6 space-y-4">
            <h1 className="text-lg font-semibold text-slate-50 flex items-center gap-2">
              <MapPin className="w-5 h-5 text-indigo-300" aria-hidden="true" />
              Route
            </h1>

            <Input
              id="cab-pickup-location"
              label="Pickup Location *"
              type="text"
              value={pickupLocation}
              onChange={(e) => setPickupLocation(e.target.value)}
              placeholder="Enter pickup address or airport"
              required
            />

            <div className="flex justify-center" aria-hidden="true">
              <ChevronRight className="w-5 h-5 text-slate-400 rotate-90" />
            </div>

            <Input
              id="cab-dropoff-location"
              label="Drop-off Location *"
              type="text"
              value={dropoffLocation}
              onChange={(e) => setDropoffLocation(e.target.value)}
              placeholder="Enter destination address"
              required
            />
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-50 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-indigo-300" aria-hidden="true" />
              When ({tzLabel})
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="cab-pickup-date"
                label="Pickup Date *"
                type="date"
                value={pickupDate}
                onChange={(e) => setPickupDate(e.target.value)}
                min={getDateInTimeZone(activeTimeZone)}
                required
              />
              <Input
                id="cab-pickup-time"
                label="Pickup Time *"
                type="time"
                value={pickupTime}
                onChange={(e) => setPickupTime(e.target.value)}
                required
              />
            </div>
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-50 flex items-center gap-2">
              <Car className="w-5 h-5 text-indigo-300" aria-hidden="true" />
              Vehicle Type
            </h2>

            <div
              role="group"
              aria-label="Vehicle type"
              className="grid grid-cols-3 gap-3"
            >
              {VEHICLE_OPTIONS.map((option) => {
                const selected = vehicleType === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setVehicleType(option.value)}
                    className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? "border-indigo-400 bg-indigo-500/15"
                        : "border-slate-700/80 bg-[#182034] hover:border-slate-600"
                    }`}
                  >
                    <Car
                      className={`w-5 h-5 mb-2 ${
                        selected ? "text-indigo-300" : "text-slate-300"
                      }`}
                      aria-hidden="true"
                    />
                    <div className="text-sm font-semibold text-slate-50">
                      {option.label}
                    </div>
                    <div className="text-xs text-slate-300 mt-0.5">
                      {option.capacity}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-50 flex items-center gap-2">
              <Users className="w-5 h-5 text-indigo-300" aria-hidden="true" />
              Trip Details
            </h2>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="cab-passengers"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Passengers
                </label>
                <select
                  id="cab-passengers"
                  value={passengers}
                  onChange={(e) => setPassengers(Number(e.target.value))}
                  className="w-full h-10 px-3.5 rounded-xl bg-[#111726] border border-slate-800/90 text-sm text-slate-50 focus:outline-none focus:border-indigo-400"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "passenger" : "passengers"}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="cab-luggage"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Luggage
                </label>
                <select
                  id="cab-luggage"
                  value={luggage}
                  onChange={(e) => setLuggage(Number(e.target.value))}
                  className="w-full h-10 px-3.5 rounded-xl bg-[#111726] border border-slate-800/90 text-sm text-slate-50 focus:outline-none focus:border-indigo-400"
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? "piece" : "pieces"}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <Input
              id="cab-flight-number"
              label="Flight Number (optional)"
              type="text"
              value={flightNumber}
              onChange={(e) => setFlightNumber(e.target.value)}
              placeholder="e.g., AA1234"
              icon={<Plane className="w-4 h-4" aria-hidden="true" />}
              hint="For airport pickups we track flight arrival delays."
            />
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-50 flex items-center gap-2">
              <User className="w-5 h-5 text-indigo-300" aria-hidden="true" />
              Your Information
            </h2>

            <Input
              id="cab-customer-name"
              label="Your Name"
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Alex Rivera"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                id="cab-customer-email"
                label="Email"
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="alex@example.com"
                icon={<Mail className="w-4 h-4" aria-hidden="true" />}
              />
              <Input
                id="cab-customer-phone"
                label="Phone"
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+1 555-123-4567"
                icon={<Phone className="w-4 h-4" aria-hidden="true" />}
              />
            </div>

            <Textarea
              id="cab-notes"
              label="Special Requests (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Child seat required, wheelchair accessible, etc."
              rows={3}
            />
          </Card>

          <div className="space-y-2">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={submitting}
              disabled={submitting || !pickupLocation || !dropoffLocation}
              className="w-full h-12 text-base"
            >
              <DollarSign className="w-5 h-5" aria-hidden="true" />
              Get Quote &amp; Book
            </Button>
            <p className="text-center text-xs text-slate-400 inline-flex w-full justify-center items-center gap-1.5">
              <Briefcase className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Free cancellation up to 24 hours before pickup</span>
            </p>
          </div>
        </form>
      </main>
    </div>
  );
}
