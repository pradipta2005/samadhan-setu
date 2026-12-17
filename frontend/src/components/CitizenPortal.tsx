import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  Languages,
  MapPin,
  Search,
  Send,
  ThumbsUp,
  Users,
} from "lucide-react";
import { api } from "../api";
import {
  detectLocationMismatch,
  getLanguageLabel,
  INDIAN_STATES_AND_UTS,
} from "../constants";
import type {
  AnalyzeResponse,
  DemoChip,
  PriorityLevel,
  TicketDetailResponse,
} from "../types";
import { isCrossLingualMatch } from "../utils/detectScript";
import { formatIST } from "../utils/formatTime";

function detectWardFromText(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes("ward 15")) return "Ward 15 - Station";
  if (lower.includes("ward 12") || text.includes("வார்டு 12")) return "Ward 12";
  if (lower.includes("ward 07") || text.includes("०७")) return "Ward 07 - North";
  if (lower.includes("ward 04")) return "Ward 04 - Central";
  if (lower.includes("ward 21")) return "Ward 21 - South";
  if (lower.includes("sector 7")) return "Sector 7";
  return "";
}

function getPriorityStyle(priority: PriorityLevel): {
  badge: string;
  dot: string;
  label: string;
} {
  switch (priority) {
    case "CRITICAL":
      return {
        badge:
          "border-red-200 bg-red-50/70 text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400",
        dot: "bg-[#DC2626]",
        label: "Critical",
      };
    case "HIGH":
      return {
        badge:
          "border-amber-200 bg-amber-50/70 text-[#D97706] dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-400",
        dot: "bg-[#D97706]",
        label: "High",
      };
    default:
      return {
        badge:
          "border-emerald-200 bg-emerald-50/70 text-[#059669] dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-400",
        dot: "bg-[#059669]",
        label: "Routine",
      };
  }
}

interface CitizenPortalProps {
  onComplaintSubmitted?: (ticketId: string | null) => void;
  onViewInCommandCenter?: () => void;
}

const DEMO_CHIP_PINS: Record<string, string> = {
  DEMO_BN: "700001",
  DEMO_HI: "110001",
  DEMO_TA: "600017",
  DEMO_MR: "411038",
  DEMO_HINGLISH: "500016",
  DEMO_BANGLISH: "711101",
  DEMO_EN: "800001",
  DEMO_SPAM: "400001",
};

function normalizeStateForDropdown(rawState: string): string {
  const canonical = (s: string) =>
    s
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[^\w\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const key = canonical(rawState);
  if (!key) return "";
  if (key === "nct of delhi" || key === "new delhi" || key === "delhi") {
    return "Delhi";
  }

  const matched = INDIAN_STATES_AND_UTS.find((opt) => canonical(opt) === key);
  return matched ?? "";
}

export function CitizenPortal({
  onComplaintSubmitted,
  onViewInCommandCenter,
}: CitizenPortalProps) {
  const [citizenName, setCitizenName] = useState("");
  const [stateName, setStateName] = useState("");
  const [pincode, setPincode] = useState("");
  const [city, setCity] = useState("");
  const [landmark, setLandmark] = useState("");
  const [text, setText] = useState("");
  const [chips, setChips] = useState<DemoChip[]>([]);
  const [activeChipId, setActiveChipId] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);
  const [upvotedIds, setUpvotedIds] = useState<Record<string, boolean>>({});
  const [upvotingId, setUpvotingId] = useState<string | null>(null);

  const [trackInput, setTrackInput] = useState("");
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedTicket, setTrackedTicket] =
    useState<TicketDetailResponse | null>(null);
  const [pinStatus, setPinStatus] = useState<
    "idle" | "invalid" | "loading" | "found" | "not_found" | "error"
  >("idle");
  const [pinMessage, setPinMessage] = useState("");
  const [pinAreas, setPinAreas] = useState<string[]>([]);
  const [showAllAreas, setShowAllAreas] = useState(false);
  const [pinRetryNonce, setPinRetryNonce] = useState(0);
  const [pinError, setPinError] = useState<string | null>(null);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [pinLockOverridden, setPinLockOverridden] = useState(false);
  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement | null>(null);
  const autoFilledCityRef = useRef<string | null>(null);
  const autoFilledStateRef = useRef<string | null>(null);

  useEffect(() => {
    api
      .getDemoChips()
      .then(setChips)
      .catch(() => {
        // Ignore if backend is still starting
      });
  }, []);

  useEffect(() => {
    const cleanPin = pincode.trim();
    if (!cleanPin) {
      setPinStatus("idle");
      setPinMessage("");
      setPinAreas([]);
      setShowAllAreas(false);
      return;
    }

    if (!/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setPinStatus("invalid");
      setPinMessage("Enter a 6-digit Indian PIN code");
      setPinAreas([]);
      setShowAllAreas(false);
      return;
    }

    const controller = new AbortController();
    setPinStatus("loading");
    setPinMessage("Looking up PIN...");

    const timer = window.setTimeout(async () => {
      try {
        const res = await api.lookupPincode(cleanPin, controller.signal);
        if (controller.signal.aborted) return;

        if (res.found) {
          setPinStatus("found");
          const label = [res.district, res.state].filter(Boolean).join(", ");
          setPinMessage(`Found: ${label}`);
          setPinAreas(res.areas ?? []);
          setShowAllAreas(false);

          const nextCity = res.district.trim();
          const nextState = normalizeStateForDropdown(res.state);

          setCity((prev) => {
            if (!prev.trim() || prev === autoFilledCityRef.current) {
              autoFilledCityRef.current = nextCity;
              return nextCity;
            }
            return prev;
          });

          if (nextState) {
            setStateName((prev) => {
              if (!prev.trim() || prev === autoFilledStateRef.current) {
                autoFilledStateRef.current = nextState;
                return nextState;
              }
              return prev;
            });
          }
        } else {
          setPinStatus("not_found");
          setPinMessage(
            "PIN not found in offline directory — enter city and state manually."
          );
          setPinAreas([]);
          setShowAllAreas(false);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setPinStatus("error");
        setPinMessage("Could not verify PIN right now.");
        setPinAreas([]);
        setShowAllAreas(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [pincode, pinRetryNonce]);

  const handlePincodeChange = (rawValue: string) => {
    const digitsOnly = rawValue.replace(/\D/g, "").slice(0, 6);
    setPincode(digitsOnly);
    setPinError(null);
    setPinLockOverridden(false);
    setError(null);
  };

  const locationMismatch = useMemo(
    () => detectLocationMismatch(stateName, city || pincode),
    [stateName, city, pincode]
  );

  const runAnalysis = async (
    shouldSubmit: boolean,
    overrideText?: string,
    overrideWard?: string
  ) => {
    const queryText = (overrideText ?? text).trim();
    const hasValidPin = /^[1-9][0-9]{5}$/.test(pincode.trim());

    if (shouldSubmit && !hasValidPin) {
      setPinError(
        "Enter a 6-digit PIN code to auto-detect your district and state."
      );
      if (!queryText) {
        setDescriptionError("Please describe the issue before continuing.");
      }
      pinInputRef.current?.focus();
      return;
    }

    if (!queryText) {
      setDescriptionError("Please describe the issue before continuing.");
      descriptionRef.current?.focus();
      return;
    }

    if (shouldSubmit && (!city.trim() || !stateName.trim())) {
      setError(
        "Please ensure City / District and State / UT are filled before submitting."
      );
      return;
    }

    if (locationMismatch.mismatch && locationMismatch.detectedState) {
      setError(
        `${locationMismatch.matchedLabel ?? (city || pincode)} belongs to ${locationMismatch.detectedState}. Switch the State / UT or update the City / PIN before continuing.`
      );
      return;
    }

    setError(null);
    if (shouldSubmit) {
      setSubmitting(true);
    } else {
      setLoading(true);
    }

    try {
      const response = await api.analyze({
        citizen_name: citizenName.trim() || "Anonymous",
        state: stateName.trim(),
        city_or_pin: city.trim() || pincode.trim(),
        pincode: pincode.trim(),
        landmark: landmark.trim(),
        ward: overrideWard ?? "",
        text: queryText,
        threshold: 0.78,
        submit: shouldSubmit,
      });
      setResult(response);
      setUpvotedIds({});
      if (shouldSubmit && response.submitted) {
        if (response.ticket_id) {
          setTrackInput(response.ticket_id);
        }
        onComplaintSubmitted?.(response.ticket_id);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not process request. Please try again."
      );
    } finally {
      setLoading(false);
      setSubmitting(false);
    }
  };

  const handleChipClick = (chip: DemoChip) => {
    const chipWard = detectWardFromText(chip.query_text);
    const chipPin = chip.pincode || DEMO_CHIP_PINS[chip.id] || "";
    setActiveChipId(chip.id);
    setText(chip.query_text);
    setError(null);
    setPinError(null);
    setDescriptionError(null);
    setPinLockOverridden(false);
    setStateName("");
    setCity("");
    setLandmark(chipWard || "");
    setPinStatus("idle");
    setPinMessage("");
    setPinAreas([]);
    setShowAllAreas(false);
    autoFilledCityRef.current = null;
    autoFilledStateRef.current = null;
    setPincode(chipPin);
    void runAnalysis(false, chip.query_text, chipWard);
  };

  const handleToggleConfirmIssue = async (complaintId: string) => {
    if (upvotingId) return;
    const alreadyUpvoted = Boolean(upvotedIds[complaintId]);
    const action = alreadyUpvoted ? "remove" : "add";
    setUpvotingId(complaintId);
    setError(null);
    try {
      const res = await api.confirmIssue(complaintId, action);
      setUpvotedIds((prev) => ({ ...prev, [complaintId]: !alreadyUpvoted }));
      setResult((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          twins: prev.twins.map((twin) =>
            twin.complaint_id === complaintId
              ? { ...twin, upvotes: res.upvotes }
              : twin
          ),
        };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update confirmation.");
    } finally {
      setUpvotingId(null);
    }
  };

  const handleTrackTicket = async (overrideId?: string) => {
    const id = (overrideId ?? trackInput).trim();
    if (!id) {
      setTrackError("Enter a Ticket ID (e.g., JV-20261216-0001).");
      return;
    }
    setTracking(true);
    setTrackError(null);
    try {
      const detail = await api.getTicketDetail(id);
      setTrackedTicket(detail);
    } catch (err) {
      setTrackedTicket(null);
      setTrackError(
        err instanceof Error ? err.message : "Ticket not found."
      );
    } finally {
      setTracking(false);
    }
  };

  const priorityMeta = result ? getPriorityStyle(result.priority) : null;
  const isLocationLocked = pinStatus === "found" && !pinLockOverridden;
  const displayLocation =
    [
      landmark.trim(),
      [city.trim(), stateName.trim()].filter(Boolean).join(", "),
      /^[1-9][0-9]{5}$/.test(pincode.trim()) ? `PIN ${pincode.trim()}` : "",
    ]
      .filter(Boolean)
      .join(" · ") || "your area";

  const inputClass =
    "w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#163C7A] focus:bg-white focus:outline-none dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#F8FAFC] dark:placeholder:text-slate-500 dark:focus:border-[#3B82F6] dark:focus:bg-[#0B1120]";

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      {/* Left Column: Pan-India Civic Grievance Form */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="rounded-xl border border-[#E2E8F0] bg-white p-6 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827] lg:col-span-5"
      >
        <div className="mb-5 border-b border-[#E2E8F0] pb-4 dark:border-[#1E293B]">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F97316]">
            <Languages strokeWidth={1.75} className="h-3.5 w-3.5" />
            <span>22 Indian Languages</span>
          </div>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
            Report an Issue
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Describe the problem in any Indian language—Hindi, Bengali, Tamil,
            English, or others.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runAnalysis(true);
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="citizen-name"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Citizen Name{" "}
                <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="citizen-name"
                type="text"
                value={citizenName}
                onChange={(e) => setCitizenName(e.target.value)}
                placeholder="Ananya Das"
                className={inputClass}
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="state-select"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  State / UT
                </label>
                {isLocationLocked && (
                  <span className="flex items-center gap-1.5 text-[11px]">
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      Verified
                    </span>
                    <button
                      type="button"
                      onClick={() => setPinLockOverridden(true)}
                      className="font-semibold text-[#163C7A] hover:underline dark:text-[#60A5FA]"
                    >
                      Edit
                    </button>
                  </span>
                )}
              </div>
              <select
                id="state-select"
                value={stateName}
                disabled={isLocationLocked}
                onChange={(e) => {
                  autoFilledStateRef.current = null;
                  setStateName(e.target.value);
                  setError(null);
                }}
                className={`${inputClass} ${
                  isLocationLocked
                    ? "cursor-not-allowed opacity-75"
                    : ""
                }`}
              >
                <option value="">All India / Select State</option>
                {INDIAN_STATES_AND_UTS.map((state) => (
                  <option key={state} value={state}>
                    {state}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="pincode-input"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                PIN Code <span className="text-[#DC2626]">*</span>
              </label>
              <input
                ref={pinInputRef}
                id="pincode-input"
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                aria-required="true"
                value={pincode}
                onChange={(e) => handlePincodeChange(e.target.value)}
                placeholder="e.g., 711401"
                className={`${inputClass} ${
                  pinError
                    ? "border-red-400 ring-2 ring-red-500/15 dark:border-red-700"
                    : ""
                }`}
              />
              <div aria-live="polite" className="mt-1 min-h-[16px]">
                {pinError ? (
                  <p className="text-[11px] font-medium text-[#DC2626] dark:text-red-400">
                    {pinError}
                  </p>
                ) : (
                  <>
                    {pinStatus === "loading" && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {pinMessage}
                      </p>
                    )}
                    {pinStatus === "found" && (
                      <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                        {pinMessage}
                      </p>
                    )}
                    {pinStatus === "not_found" && (
                      <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        {pinMessage}
                      </p>
                    )}
                    {pinStatus === "invalid" && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {pinMessage}
                      </p>
                    )}
                    {pinStatus === "error" && (
                      <p className="flex items-center gap-2 text-[11px] text-red-600 dark:text-red-400">
                        <span>{pinMessage}</span>
                        <button
                          type="button"
                          onClick={() => setPinRetryNonce((n) => n + 1)}
                          className="font-semibold underline underline-offset-2 hover:text-red-700 dark:hover:text-red-300"
                        >
                          Retry
                        </button>
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="city-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  City / District
                </label>
                {isLocationLocked && (
                  <span className="flex items-center gap-1.5 text-[11px]">
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      Verified
                    </span>
                    <button
                      type="button"
                      onClick={() => setPinLockOverridden(true)}
                      className="font-semibold text-[#163C7A] hover:underline dark:text-[#60A5FA]"
                    >
                      Edit
                    </button>
                  </span>
                )}
              </div>
              <input
                id="city-input"
                type="text"
                readOnly={isLocationLocked}
                value={city}
                onChange={(e) => {
                  autoFilledCityRef.current = null;
                  setCity(e.target.value);
                  setError(null);
                }}
                placeholder="e.g., Howrah, Patna"
                className={`${inputClass} ${
                  isLocationLocked
                    ? "cursor-not-allowed opacity-75"
                    : pinStatus === "not_found" && !city.trim()
                      ? "border-[#163C7A] ring-2 ring-[#163C7A]/15 dark:border-[#3B82F6] dark:ring-[#3B82F6]/20"
                      : ""
                }`}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="landmark-input"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Locality / Landmark
            </label>
            <div className="relative">
              <MapPin
                strokeWidth={1.75}
                className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400"
              />
              <input
                id="landmark-input"
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="Near Main Market"
                className={`${inputClass} pl-9`}
              />
            </div>
            {pinAreas.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Select area:
                </span>
                {(showAllAreas ? pinAreas : pinAreas.slice(0, 6)).map(
                  (area) => {
                    const isSelected = landmark.trim() === area;
                    return (
                      <button
                        key={area}
                        type="button"
                        onClick={() => setLandmark(area)}
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                          isSelected
                            ? "bg-[#163C7A] text-white dark:bg-[#2563EB]"
                            : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900 dark:bg-[#0B1120] dark:text-slate-300 dark:hover:bg-[#1E293B]"
                        }`}
                      >
                        {area}
                      </button>
                    );
                  }
                )}
                {pinAreas.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllAreas((prev) => !prev)}
                    className="text-[11px] font-semibold text-[#163C7A] hover:underline dark:text-[#60A5FA]"
                  >
                    {showAllAreas
                      ? "Show less"
                      : `+${pinAreas.length - 6} more`}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Smart Location Mismatch Banner */}
          {locationMismatch.mismatch && locationMismatch.detectedState && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-800/70 dark:bg-amber-950/40">
              <span className="font-medium text-amber-800 dark:text-amber-300">
                {locationMismatch.matchedLabel ?? (city || pincode)} belongs to{" "}
                <strong className="font-semibold">
                  {locationMismatch.detectedState}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  if (locationMismatch.detectedState) {
                    setStateName(locationMismatch.detectedState);
                    setError(null);
                  }
                }}
                className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#163C7A] transition hover:border-[#163C7A] dark:border-amber-700 dark:bg-[#111827] dark:text-[#60A5FA]"
              >
                Switch State
              </button>
            </div>
          )}

          <div>
            <label
              htmlFor="complaint-text"
              className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Grievance Description <span className="text-[#DC2626]">*</span>
            </label>
            <textarea
              ref={descriptionRef}
              id="complaint-text"
              rows={4}
              required
              aria-required="true"
              aria-invalid={Boolean(descriptionError)}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setActiveChipId(null);
                if (e.target.value.trim()) setDescriptionError(null);
                if (error) setError(null);
              }}
              placeholder="Write in Hindi, Bengali, Tamil, Marathi, English, Hinglish, or any of India's 22 languages..."
              className={`${inputClass} resize-y p-3 leading-relaxed ${
                descriptionError
                  ? "border-red-400 ring-2 ring-red-500/15 dark:border-red-700"
                  : ""
              }`}
            />
            {descriptionError && (
              <p className="mt-1 text-[11px] font-medium text-[#DC2626] dark:text-red-400">
                {descriptionError}
              </p>
            )}
          </div>

          {/* Quick-fill sample queries */}
          {chips.length > 0 && (
            <div className="pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Try a sample:
                </span>
                {chips.map((chip) => {
                  const selected = activeChipId === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => handleChipClick(chip)}
                      className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                        selected
                          ? "bg-[#163C7A] text-white dark:bg-[#2563EB]"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 dark:bg-[#0B1120] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
            <button
              type="button"
              disabled={loading || submitting || locationMismatch.mismatch}
              onClick={() => void runAnalysis(false)}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-4 py-2.5 text-sm font-semibold text-[#163C7A] transition hover:border-[#163C7A] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#60A5FA] dark:hover:border-[#3B82F6]"
            >
              {loading ? "Checking..." : "Check & Preview"}
            </button>
            <button
              type="submit"
              disabled={loading || submitting || locationMismatch.mismatch}
              className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#163C7A] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#112f61] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#2563EB] dark:hover:bg-[#3B82F6]"
            >
              <Send strokeWidth={1.75} className="h-4 w-4 text-[#F97316]" />
              <span>{submitting ? "Submitting..." : "Report Issue"}</span>
            </button>
          </div>
        </form>
      </motion.section>

      {/* Right Column: Track Ticket + Live Routing Receipt */}
      <section className="space-y-4 lg:col-span-7">
        {/* Compact Track Ticket Bar */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleTrackTicket();
            }}
            className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
          >
            <label
              htmlFor="track-ticket-input"
              className="shrink-0 text-xs font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]"
            >
              Track Ticket
            </label>
            <div className="relative flex-1">
              <Search
                strokeWidth={1.75}
                className="pointer-events-none absolute top-2.5 left-3 h-3.5 w-3.5 text-slate-400"
              />
              <input
                id="track-ticket-input"
                type="text"
                value={trackInput}
                onChange={(e) => {
                  setTrackInput(e.target.value);
                  if (trackError) setTrackError(null);
                }}
                placeholder="Enter Ticket ID (e.g., JV-20261216-0001)"
                className={`${inputClass} py-1.5 pl-8 text-xs font-mono`}
              />
            </div>
            <button
              type="submit"
              disabled={tracking}
              className="shrink-0 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-1.5 text-xs font-semibold text-[#163C7A] transition hover:border-[#163C7A] hover:bg-white disabled:opacity-60 dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-[#60A5FA] dark:hover:border-[#3B82F6]"
            >
              {tracking ? "Tracking..." : "Track"}
            </button>
          </form>

          {trackError && (
            <p className="mt-2 text-xs font-medium text-[#DC2626] dark:text-red-400">
              {trackError}
            </p>
          )}

          {trackedTicket && (
            <div className="mt-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs dark:border-[#1E293B] dark:bg-[#0B1120]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-[#163C7A] tabular-nums dark:text-[#60A5FA]">
                    {trackedTicket.ticket_id}
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                      trackedTicket.status === "Resolved"
                        ? "border-emerald-200 bg-emerald-50 text-[#059669] dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-400"
                        : trackedTicket.status === "In Progress" ||
                            trackedTicket.status === "Action Taken"
                          ? "border-amber-200 bg-amber-50 text-[#D97706] dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-400"
                          : "border-slate-200 bg-white text-slate-700 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300"
                    }`}
                  >
                    {trackedTicket.status}
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {trackedTicket.department}
                  </span>
                </div>
                <span className="text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {trackedTicket.cluster_size} linked{" "}
                  {trackedTicket.cluster_size === 1 ? "report" : "reports"}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {trackedTicket.location}
                  {trackedTicket.pincode
                    ? ` · PIN ${trackedTicket.pincode}`
                    : ""}
                </span>
                {trackedTicket.created_at && (
                  <span>· Submitted · {formatIST(trackedTicket.created_at)}</span>
                )}
              </div>
              {trackedTicket.resolution_note && (
                <p className="mt-2 rounded border border-emerald-200 bg-emerald-50/70 px-2.5 py-1.5 text-[11px] font-medium text-[#059669] dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-400">
                  Resolution Note: {trackedTicket.resolution_note}
                </p>
              )}
            </div>
          )}
        </div>

        {(loading || submitting) && (
          <div className="space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-6 dark:border-[#1E293B] dark:bg-[#111827]">
            <div className="h-5 w-40 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
            <div className="h-14 w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70" />
            <div className="space-y-2">
              <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3.5 w-1/2 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
            <div className="h-28 w-full animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70" />
          </div>
        )}

        {!loading && !submitting && !result && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="rounded-xl border border-[#E2E8F0] bg-white p-6 transition-colors duration-300 dark:border-[#1E293B] dark:bg-[#111827] sm:p-7"
          >
            <div className="mb-4 border-b border-[#E2E8F0] pb-4 dark:border-[#1E293B]">
              <h2 className="text-base font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                How Your Report Is Handled
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Enter your concern or choose a sample on the left to preview routing,
                expected response time, and related local reports.
              </p>
            </div>

            <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {[
                {
                  title: "Write in your language",
                  desc: "Submit in Hindi, Bengali, Tamil, Marathi, English, or any of India's 22 scheduled languages.",
                },
                {
                  title: "Automatic department routing",
                  desc: "Your report is assigned to the responsible municipal department, specific issue, and service SLA.",
                },
                {
                  title: "Connected with nearby reports",
                  desc: "Similar reports from your city or PIN area are linked together so recurring problems get priority.",
                },
              ].map((row) => (
                <div key={row.title} className="py-3.5 first:pt-1 last:pb-1">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                    {row.title}
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {row.desc}
                  </p>
                </div>
              ))}
            </div>

            <p className="mt-5 border-t border-[#E2E8F0] pt-3.5 text-xs font-medium text-slate-500 dark:border-[#1E293B] dark:text-slate-400">
              Powered by BharatGen Param 2 · 22 Scheduled Languages
            </p>
          </motion.div>
        )}

        {!loading && !submitting && result && result.is_out_of_scope && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl border border-amber-300 bg-white p-6 dark:border-amber-800/60 dark:bg-[#111827]"
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-[#D97706] dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-400">
                <Info strokeWidth={1.75} className="h-4 w-4" />
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#D97706] dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#D97706]" />
                  <span>Not a civic issue</span>
                </div>
                <h2 className="mt-2.5 text-base font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                  {result.rejection_reason ||
                    "This appears to be a personal or non-civic query rather than a public service grievance."}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Routed to{" "}
                  <span className="font-semibold text-[#163C7A] dark:text-[#60A5FA]">
                    {result.department}
                  </span>{" "}
                  with Routine status so official department queues stay focused on public
                  infrastructure and civic services.
                </p>
                {result.explainability?.out_of_scope_reason && (
                  <p className="mt-2.5 rounded-md border border-amber-200 bg-amber-50/70 px-3 py-1.5 font-mono text-[11px] text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                    Score check: {result.explainability.out_of_scope_reason}
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}

        {!loading && !submitting && result && !result.is_out_of_scope && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-5"
          >
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:border-[#1E293B] dark:bg-[#111827]">
              {result.submitted && result.ticket_id && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/40">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#059669] dark:text-emerald-400">
                    <CheckCircle2 strokeWidth={1.75} className="h-4 w-4 shrink-0" />
                    <span>Grievance Registered</span>
                    <span className="rounded border border-emerald-200 bg-white px-2 py-0.5 font-mono text-xs font-bold text-[#163C7A] tabular-nums dark:border-emerald-800 dark:bg-[#0B1120] dark:text-[#60A5FA]">
                      {result.ticket_id}
                    </span>
                    {result.created_at && (
                      <span className="font-normal text-slate-600 tabular-nums dark:text-slate-300">
                        Submitted · {formatIST(result.created_at)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleTrackTicket(result.ticket_id ?? undefined)}
                      className="rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#059669] transition hover:border-emerald-400 dark:border-emerald-800 dark:bg-[#0B1120] dark:text-emerald-400"
                    >
                      Track this Ticket
                    </button>
                    {onViewInCommandCenter && (
                      <button
                        type="button"
                        onClick={onViewInCommandCenter}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#163C7A] px-3 py-1 text-xs font-semibold text-white transition hover:bg-[#112f61] dark:bg-[#2563EB] dark:hover:bg-[#3B82F6]"
                      >
                        <span>View in Command Center</span>
                        <ArrowRight strokeWidth={1.75} className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {priorityMeta && (
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${priorityMeta.badge}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${priorityMeta.dot}`} />
                      <span>{priorityMeta.label} Priority</span>
                    </span>
                  )}
                  {result.sub_issue && (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-xs font-medium text-slate-700 tabular-nums dark:border-[#1E293B] dark:bg-[#0B1120] dark:text-slate-300">
                      <Clock
                        strokeWidth={1.75}
                        className="h-3.5 w-3.5 text-[#163C7A] dark:text-[#60A5FA]"
                      />
                      SLA: {result.sub_issue.sla}
                    </span>
                  )}
                </div>
                <span className="text-xs font-medium text-slate-400">
                  {result.used_demo_cache ? "Cached sample" : "Live Param 2"}
                </span>
              </div>

              <div className="mt-4">
                <p className="text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
                  Department &amp; Issue Classification
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-lg font-bold tracking-tight text-[#163C7A] dark:text-[#60A5FA]">
                  <span>{result.department}</span>
                  {result.sub_issue && (
                    <>
                      <ArrowRight
                        strokeWidth={1.75}
                        className="h-4 w-4 text-[#F97316]"
                      />
                      <span className="text-slate-800 dark:text-[#F8FAFC]">
                        {result.sub_issue.title}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {result.ward_duplicates >= 3 && (
                <div className="mt-4 flex items-start gap-3 rounded-lg border border-orange-200 bg-orange-50/60 px-3.5 py-2.5 dark:border-orange-900/60 dark:bg-orange-950/30">
                  <Users
                    strokeWidth={1.75}
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]"
                  />
                  <div className="text-xs leading-relaxed text-slate-700 tabular-nums dark:text-slate-300">
                    <span className="font-semibold text-[#163C7A] dark:text-[#60A5FA]">
                      Local surge detected ({result.ward_duplicates} reports near{" "}
                      {displayLocation}):
                    </span>{" "}
                    Multiple citizens in this area reported the same issue across
                    different languages.
                  </div>
                </div>
              )}

              {/* Zero-LLM Explainability Strip */}
              {result.explainability && (
                <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#1E293B] dark:bg-[#0B1120]">
                  <p className="mb-2 text-[11px] font-bold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                    Why this department was chosen
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {result.explainability.top_departments
                      .slice(0, 2)
                      .map((item, idx) => {
                        const pct = Math.max(0, Math.min(100, item.score * 100));
                        return (
                          <div
                            key={item.department}
                            className="rounded-md border border-[#E2E8F0] bg-white px-2.5 py-2 dark:border-[#1E293B] dark:bg-[#111827]"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                                {item.department}
                              </span>
                              <span
                                className={`shrink-0 font-mono font-bold tabular-nums ${
                                  idx === 0
                                    ? "text-[#163C7A] dark:text-[#60A5FA]"
                                    : "text-slate-500 dark:text-slate-400"
                                }`}
                              >
                                {pct.toFixed(1)}%
                              </span>
                            </div>
                            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                style={{ width: `${pct}%` }}
                                className={`h-full rounded-full ${
                                  idx === 0
                                    ? "bg-[#163C7A] dark:bg-[#3B82F6]"
                                    : "bg-slate-300 dark:bg-slate-600"
                                }`}
                              />
                            </div>
                          </div>
                        );
                      })}
                  </div>
                  {result.explainability.matched_hazard && (
                    <div className="mt-2.5 inline-flex flex-wrap items-center gap-1.5 rounded-md border border-red-200 bg-red-50/80 px-2.5 py-1 text-[11px] font-semibold text-[#DC2626] tabular-nums dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400">
                      <span>
                        Safety alert: {result.explainability.matched_hazard.code}
                      </span>
                      <span>—</span>
                      <span className="font-normal">
                        {result.explainability.matched_hazard.label}
                      </span>
                      <span className="font-mono font-bold">
                        ({(result.explainability.matched_hazard.score * 100).toFixed(1)}%)
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Top 3 Department Confidence Bars */}
              <div className="mt-5 border-t border-[#E2E8F0] pt-4 dark:border-[#1E293B]">
                <p className="mb-3 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Department Confidence
                </p>
                <div className="space-y-2.5">
                  {result.top_departments.map((dept, index) => (
                    <div key={dept.code} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span
                          className={`font-medium ${
                            index === 0
                              ? "font-semibold text-[#163C7A] dark:text-[#60A5FA]"
                              : "text-slate-600 dark:text-slate-400"
                          }`}
                        >
                          {dept.department}{" "}
                          <span className="font-mono text-[11px] text-slate-400">
                            {dept.code}
                          </span>
                        </span>
                        <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                          {dept.confidence.toFixed(1)}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{
                            width: `${Math.min(100, dept.confidence)}%`,
                          }}
                          transition={{ duration: 0.35, delay: index * 0.04 }}
                          className={`h-full rounded-full ${
                            index === 0
                              ? "bg-[#163C7A] dark:bg-[#3B82F6]"
                              : "bg-slate-300 dark:bg-slate-600"
                          }`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Similar Reports Across India (Deduplicated & Toggleable +1) */}
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-6 dark:border-[#1E293B] dark:bg-[#111827]">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                    Similar reports nearby
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Reports from nearby citizens about the same problem.
                  </p>
                </div>
                {result.priority === "CRITICAL" && (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50/70 px-2.5 py-1 text-xs font-semibold text-[#DC2626] dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400">
                    <AlertTriangle strokeWidth={1.75} className="h-3.5 w-3.5" />
                    Safety Alert
                  </span>
                )}
              </div>

              <div className="space-y-2.5">
                {result.twins.map((twin) => {
                  const alreadyUpvoted = Boolean(upvotedIds[twin.complaint_id]);
                  const isBusy = upvotingId === twin.complaint_id;
                  const crossLingual = isCrossLingualMatch(
                    text,
                    twin.complaint_text,
                    twin.language
                  );
                  return (
                    <div
                      key={twin.complaint_id}
                      className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]/60 p-3.5 transition hover:border-slate-300 hover:bg-white dark:border-[#1E293B] dark:bg-[#0B1120] dark:hover:border-slate-700 dark:hover:bg-[#0F172A]"
                    >
                      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                        <div className="min-w-0 flex-1">
                          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                            {crossLingual.isCrossLingual && (
                              <span className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 dark:border-indigo-900/60 dark:bg-indigo-950/50 dark:text-indigo-300">
                                Matched from {crossLingual.label}
                              </span>
                            )}
                            <span className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-semibold text-[#163C7A] dark:border-[#1E293B] dark:bg-[#111827] dark:text-[#60A5FA]">
                              {getLanguageLabel(twin.language)}
                            </span>
                            <span className="rounded border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-semibold text-[#F97316] tabular-nums dark:border-orange-900/60 dark:bg-orange-950/40">
                              Match: {twin.similarity.toFixed(1)}%
                            </span>
                            <span className="rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 break-words dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300">
                              {twin.ward}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  twin.status === "Resolved"
                                    ? "bg-[#059669]"
                                    : twin.status === "Action Taken"
                                      ? "bg-[#D97706]"
                                      : "bg-slate-400"
                                }`}
                              />
                              {twin.status}
                            </span>
                          </div>
                          <p className="text-sm leading-relaxed break-words text-slate-800 dark:text-slate-200">
                            {twin.complaint_text}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          title={
                            alreadyUpvoted
                              ? "Click to undo confirmation"
                              : "Confirm same issue"
                          }
                          onClick={() =>
                            void handleToggleConfirmIssue(twin.complaint_id)
                          }
                          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums transition ${
                            alreadyUpvoted
                              ? "border-emerald-200 bg-emerald-50 text-[#059669] hover:border-emerald-300 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-400"
                              : "border-[#E2E8F0] bg-white text-[#163C7A] hover:border-[#F97316] hover:text-[#F97316] dark:border-[#1E293B] dark:bg-[#111827] dark:text-[#60A5FA] dark:hover:border-[#F97316] dark:hover:text-[#F97316]"
                          } disabled:opacity-60`}
                        >
                          <ThumbsUp strokeWidth={1.75} className="h-3.5 w-3.5" />
                          <span>
                            {alreadyUpvoted ? "Confirmed" : "+1 Same Issue"}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700 dark:bg-[#0B1120] dark:text-slate-200">
                            {twin.upvotes}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </section>
    </div>
  );
}
