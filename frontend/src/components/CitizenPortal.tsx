import { useEffect, useMemo, useState } from "react";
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
  STATE_CITIES,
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

function isValidGrievanceText(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 10) return false;
  const letters = trimmed.match(/\p{L}/gu) ?? [];
  if (letters.length < 6) return false;
  const uniqueChars = new Set(trimmed.replace(/\s+/g, "").toLowerCase()).size;
  return uniqueChars >= 4;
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

export function CitizenPortal({
  onComplaintSubmitted,
  onViewInCommandCenter,
}: CitizenPortalProps) {
  const [citizenName, setCitizenName] = useState("");
  const [stateName, setStateName] = useState("");
  const [cityOrPin, setCityOrPin] = useState("");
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

  useEffect(() => {
    api
      .getDemoChips()
      .then(setChips)
      .catch(() => {
        // Ignore if backend is still starting
      });
  }, []);

  const citySuggestions = useMemo(() => {
    if (stateName && STATE_CITIES[stateName]) {
      return STATE_CITIES[stateName];
    }
    return [
      "Kolkata",
      "Howrah",
      "Patna",
      "Mumbai",
      "Pune",
      "Bengaluru",
      "Chennai",
      "Hyderabad",
      "New Delhi",
      "Jaipur",
      "Lucknow",
      "Ahmedabad",
      "Kochi",
      "Guwahati",
      "Bhopal",
      "Bhubaneswar",
    ];
  }, [stateName]);

  const locationMismatch = useMemo(
    () => detectLocationMismatch(stateName, cityOrPin),
    [stateName, cityOrPin]
  );

  const runAnalysis = async (
    shouldSubmit: boolean,
    overrideText?: string,
    overrideWard?: string
  ) => {
    const queryText = (overrideText ?? text).trim();
    if (!isValidGrievanceText(queryText)) {
      setError(
        "Please enter a meaningful grievance description (at least 10 characters) before checking."
      );
      return;
    }

    if (locationMismatch.mismatch && locationMismatch.detectedState) {
      setError(
        `${locationMismatch.matchedLabel ?? cityOrPin} belongs to ${locationMismatch.detectedState}. Switch the State / UT or update the City / PIN before continuing.`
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
        city_or_pin: cityOrPin.trim(),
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
    setActiveChipId(chip.id);
    setText(chip.query_text);
    setStateName("");
    setCityOrPin("");
    if (chipWard) {
      setLandmark(chipWard);
    }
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
  const displayLocation =
    [cityOrPin.trim(), stateName.trim()].filter(Boolean).join(", ") ||
    landmark.trim() ||
    "your area";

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
            <span>22 Indian Languages &amp; Code-Mixed</span>
          </div>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
            Submit a Grievance
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Describe the issue in any regional language. Reports are routed to the
            relevant department and matched with nearby citizens.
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
              <label
                htmlFor="state-select"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                State / UT{" "}
                <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <select
                id="state-select"
                value={stateName}
                onChange={(e) => {
                  setStateName(e.target.value);
                  setError(null);
                }}
                className={inputClass}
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
                htmlFor="city-pin-input"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                City / District / PIN Code
              </label>
              <input
                id="city-pin-input"
                type="text"
                list="state-city-suggestions"
                value={cityOrPin}
                onChange={(e) => {
                  setCityOrPin(e.target.value);
                  setError(null);
                }}
                placeholder="Patna, Howrah, or 700001"
                className={inputClass}
              />
              <datalist id="state-city-suggestions">
                {citySuggestions.map((city) => (
                  <option key={city} value={city} />
                ))}
              </datalist>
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
            </div>
          </div>

          {/* Smart Location Mismatch Banner */}
          {locationMismatch.mismatch && locationMismatch.detectedState && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-800/70 dark:bg-amber-950/40">
              <span className="font-medium text-amber-800 dark:text-amber-300">
                {locationMismatch.matchedLabel ?? cityOrPin} belongs to{" "}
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
              Grievance Description
            </label>
            <textarea
              id="complaint-text"
              rows={4}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setActiveChipId(null);
                if (error) setError(null);
              }}
              placeholder="Write in Hindi, Bengali, Tamil, Marathi, English, Hinglish, or any of India's 22 languages..."
              className={`${inputClass} resize-y p-3 leading-relaxed`}
            />
          </div>

          {/* Sample Queries */}
          {chips.length > 0 && (
            <div className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 dark:border-[#1E293B] dark:bg-[#0B1120]">
              <p className="mb-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
                Sample Queries
              </p>
              <div className="flex flex-wrap gap-1.5">
                {chips.map((chip) => {
                  const selected = activeChipId === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => handleChipClick(chip)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                        selected
                          ? "border-[#163C7A] bg-[#163C7A] text-white dark:border-[#2563EB] dark:bg-[#2563EB]"
                          : chip.is_spam
                            ? "border-amber-200 bg-white text-[#D97706] hover:border-amber-300 dark:border-amber-900/60 dark:bg-[#111827] dark:text-amber-400"
                            : "border-[#E2E8F0] bg-white text-slate-700 hover:border-[#163C7A] hover:text-[#163C7A] dark:border-[#1E293B] dark:bg-[#111827] dark:text-slate-300 dark:hover:border-[#3B82F6] dark:hover:text-white"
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
              <span>{submitting ? "Submitting..." : "Submit Grievance"}</span>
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
                <span>{trackedTicket.location}</span>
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
            <div className="mb-6">
              <p className="text-xs font-semibold tracking-wide text-[#F97316] uppercase">
                Routing Receipt
              </p>
              <h2 className="mt-1 text-lg font-bold tracking-tight text-[#163C7A] dark:text-[#F8FAFC]">
                Citizen Grievance Intake
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                Enter your complaint or select a regional sample to inspect department
                routing, SLA targets, and related reports.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[
                {
                  step: "01",
                  title: "Regional Input",
                  desc: "Write in Hindi, Bengali, Tamil, Marathi, English, Hinglish, or any of 22 scheduled languages.",
                },
                {
                  step: "02",
                  title: "Department Routing",
                  desc: "Assigned to the responsible civic department, specific sub-issue, and response SLA.",
                },
                {
                  step: "03",
                  title: "Duplicate Linking",
                  desc: "Matched with similar reports across India, prioritizing nearby city and PIN matches.",
                },
              ].map((card) => (
                <div
                  key={card.step}
                  className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-4 dark:border-[#1E293B] dark:bg-[#0B1120]"
                >
                  <div className="mb-2.5 font-mono text-xs font-bold text-[#F97316] tabular-nums">
                    {card.step}
                  </div>
                  <h3 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                    {card.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {card.desc}
                  </p>
                </div>
              ))}
            </div>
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
                  <span>Non-Civic Guardrail · Submission Blocked</span>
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
                    Guardrail Evidence: {result.explainability.out_of_scope_reason}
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
                    Why Param 2 routed this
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
                        Hazard Anchor: {result.explainability.matched_hazard.code}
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
                    Similar Reports
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Matched across India by semantic similarity, prioritizing the same
                    city, PIN, or ward.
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
                                Cross-Lingual Match • {crossLingual.label}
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
