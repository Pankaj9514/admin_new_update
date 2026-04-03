"use client";

import { type ChangeEvent, useEffect, useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  BookMarked,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  Copy,
  Download,
  Eye,
  FileUp,
  FileText,
  Files,
  Plus,
  PlayCircle,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  Volume2,
  Workflow,
  X,
  XCircle,
} from "lucide-react";
import {
  createAssessmentRecord,
  createCourseRecord,
  fetchAssessmentRecords,
  fetchCourseRecords,
  generateCourseDraft,
} from "@/lib/database";
import type { AssessmentContent } from "@/lib/types";
import {
  contentOptions,
  CourseCard,
  type Course,
  learners,
  libraryItems,
  type LearningPathWizardStep,
  mapCourseRecord,
} from "./catalog";

const buildNarrationSnippet = (script?: string): string => {
  const raw = String(script || "").trim();
  if (!raw) return "";
  const withoutRepeatedIntro = raw.replace(
    /^Hello,\s*I am[^.]*\.\s*Welcome to[^.]*\.\s*In this lesson,\s*we cover[^.]*\.\s*/i,
    "",
  );
  const cleaned = (withoutRepeatedIntro || raw).trim();
  if (cleaned.length <= 220) return cleaned;
  return `${cleaned.slice(0, 217).trim()}...`;
};

function CreateContentBuilder({
  selectedType,
  onClose,
}: {
  selectedType: string;
  onClose: () => void;
}) {
  const [step, setStep] = useState<LearningPathWizardStep>(1);
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [priceMode, setPriceMode] = useState<"paid" | "free">("paid");
  const [audienceTargeting, setAudienceTargeting] = useState({
    department: "Computer Science",
    semester: "Semester 1",
    batch: "Batch 2026",
    skillLevel: "Beginner",
  });
  const [prerequisites, setPrerequisites] = useState<string[]>(["Basic camera handling", "Laptop with internet"]);
  const [prerequisiteInput, setPrerequisiteInput] = useState("");
  const [activeSource, setActiveSource] = useState<"library" | "stage" | "course" | "page" | "upload">("library");
  const [showLibraryModal, setShowLibraryModal] = useState(false);
  const [librarySearch, setLibrarySearch] = useState("");
  const [tempSelectedLibraryIds, setTempSelectedLibraryIds] = useState<number[]>([1, 2, 3]);
  const [selectedLibraryIds, setSelectedLibraryIds] = useState<number[]>([]);
  const [autoAssign, setAutoAssign] = useState(false);
  const [learnerSearch, setLearnerSearch] = useState("");
  const [selectedLearnerIds, setSelectedLearnerIds] = useState<number[]>([1]);
  const [recommendationType, setRecommendationType] = useState<"mandatory" | "optional">("mandatory");
  const [recommendationPriority, setRecommendationPriority] = useState<"high" | "medium" | "low">("high");
  const [recommendationReason, setRecommendationReason] = useState(
    "Recommended to strengthen practical photography basics before advanced media courses.",
  );
  const [recommendationExpiry, setRecommendationExpiry] = useState("2026-09-30");
  const [publishStatus, setPublishStatus] = useState<"draft" | "in-review" | "approved" | "published">("draft");
  const [completion, setCompletion] = useState({
    certification: false,
    reenrollment: false,
    gamification: false,
    review: false,
  });
  const [showUploadSuccess, setShowUploadSuccess] = useState(false);

  const selectedOption = contentOptions.find((opt) => opt.id === selectedType);
  const titleText = selectedOption?.title || "Learning Path";
  const heading = selectedType === "learning-path" ? "Create Learning Path" : `Create ${titleText}`;
  const totalSteps = 6;
  const progressCount = step;

  const stepLabel =
    step === 1
      ? "Step: 1  Learning Path Overview"
      : step === 2
        ? "Step: 2  Add Content"
        : step === 3
          ? "Step: 3  Select Learner"
          : step === 4
            ? "Step: 4  Recommendation Rules"
            : step === 5
              ? "Step: 5  Publish Workflow"
              : "Step: 6  Outcomes";

  const continueLabel = step === 5 ? "Publish Path" : step === 6 ? "Finish" : "Continue";

  const selectedLibraryItems = libraryItems.filter((item) => selectedLibraryIds.includes(item.id));

  const filteredLibraryItems = libraryItems.filter((item) =>
    item.title.toLowerCase().includes(librarySearch.toLowerCase()),
  );

  const filteredLearners = learners.filter((learner) =>
    learner.name.toLowerCase().includes(learnerSearch.toLowerCase()),
  );

  const selectedLearners = learners.filter((learner) => selectedLearnerIds.includes(learner.id));
  const enrolledCount = selectedLearnerIds.length === 0 ? 120 : selectedLearnerIds.length * 24;
  const startedCount = Math.max(0, Math.round(enrolledCount * 0.76));
  const completedCount = Math.max(0, Math.round(startedCount * 0.68));
  const dropOffCount = Math.max(0, startedCount - completedCount);

  const goNext = async () => {
    if (step === 1) {
      setStep(2);
      return;
    }

    if (step === 2) {
      if (selectedLibraryIds.length === 0) {
        setShowLibraryModal(true);
        return;
      }
      setStep(3);
      return;
    }

    if (step === 3) {
      setStep(4);
      return;
    }

    if (step === 4) {
      setStep(5);
      return;
    }

    if (step === 5) {
      setCompletion({
        certification: true,
        reenrollment: true,
        gamification: true,
        review: true,
      });
      setPublishStatus("published");
      setStep(6);
      return;
    }

    onClose();
  };

  const addPrerequisite = () => {
    const cleaned = prerequisiteInput.trim();
    if (!cleaned || prerequisites.some((item) => item.toLowerCase() === cleaned.toLowerCase())) {
      return;
    }
    setPrerequisites((prev) => [...prev, cleaned]);
    setPrerequisiteInput("");
  };

  const removePrerequisite = (value: string) => {
    setPrerequisites((prev) => prev.filter((item) => item !== value));
  };

  const toggleLibraryItem = (id: number) => {
    setTempSelectedLibraryIds((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));
  };

  const applyLibrarySelection = () => {
    setSelectedLibraryIds(tempSelectedLibraryIds);
    setShowLibraryModal(false);
  };

  const toggleLearner = (id: number) => {
    setSelectedLearnerIds((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));
  };

  const sourceButtons = [
    { id: "library", label: "Library", icon: BookOpen },
    { id: "stage", label: "Stage", icon: Workflow },
    { id: "course", label: "Course", icon: BookMarked },
    { id: "page", label: "Page", icon: FileText },
    { id: "upload", label: "Upload", icon: Upload },
  ] as const;

  return (
    <div className="min-h-screen bg-slate-100 p-3 sm:p-5">
      <div className="mx-auto w-full max-w-7xl rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-4 py-4 sm:px-6">
          <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-3">
            <div className="flex items-center gap-3">
              <button
                onClick={onClose}
                className="rounded-md p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{heading}</h1>
            </div>

            <p className="text-center text-sm font-semibold text-slate-700">{stepLabel}</p>

            <div className="flex justify-start lg:justify-end">
              <button
                className="rounded-lg px-4 py-2 text-sm font-semibold text-white"
                style={{ backgroundColor: "#ea580b" }}
                onClick={goNext}
              >
                {continueLabel}
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-6 gap-2">
            {Array.from({ length: totalSteps }, (_, index) => index + 1).map((i) => (
              <div
                key={i}
                className="h-1 rounded-full"
                style={{ backgroundColor: i <= progressCount ? "#ea580b" : "#e2e8f0" }}
              />
            ))}
          </div>
        </div>

        <div className="space-y-4 p-4 sm:p-6">
          {step === 1 && (
            <>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50">
                  <div className="border-b border-slate-200 px-4 py-3">
                    <h3 className="text-base font-semibold text-slate-800">Media</h3>
                  </div>
                  <div className="p-4">
                    <div className="rounded-lg border border-dashed border-slate-300 bg-white p-4">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded bg-orange-100 text-[10px] font-bold text-orange-700">
                              JPG
                            </span>
                            <div>
                              <p className="text-sm font-semibold text-slate-700">Basic camera use and theory.jpg</p>
                              <p className="text-xs text-slate-400">500kb</p>
                            </div>
                          </div>
                          <button className="text-slate-400 hover:text-slate-600">
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                        <div className="mt-3 flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-slate-200">
                            <div className="h-2 w-[70%] rounded-full" style={{ backgroundColor: "#ea580b" }} />
                          </div>
                          <span className="text-xs font-semibold text-slate-500">70%</span>
                        </div>
                      </div>
                      <button className="mt-3 inline-flex items-center gap-2 text-xs font-semibold text-slate-500 hover:text-slate-700">
                        <Upload className="h-3.5 w-3.5" />
                        Replace media
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-4 lg:col-span-2">
                  <div>
                    <label className="mb-2 block text-sm font-semibold text-slate-800">
                      Title <span style={{ color: "#ea580b" }}>*</span>
                    </label>
                    <input
                      defaultValue="Beginner's Photography: Basic Camera Use and Theory"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-700 outline-none ring-[#ea580b] transition focus:ring-2"
                    />
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50">
                    <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                      <p className="text-sm font-semibold text-slate-800">
                        Full description <span style={{ color: "#ea580b" }}>*</span>
                      </p>
                      <button className="text-xs font-semibold text-slate-500 hover:text-slate-700">Edit</button>
                    </div>
                    <div className="border-b border-slate-200 px-4 py-2 text-sm text-slate-600">
                      <div className="flex items-center gap-4">
                        <span>Normal</span>
                        <span className="font-bold">B</span>
                        <span className="italic">I</span>
                        <span className="underline">U</span>
                        <span>•</span>
                        <span>☰</span>
                        <span>Tx</span>
                      </div>
                    </div>
                    <textarea
                      defaultValue="This learning path covers the fundamentals of photography, from understanding camera settings (ISO, shutter speed, aperture) to basic composition techniques. Perfect for beginners looking to take control of their camera and capture stunning images with confidence!"
                      rows={5}
                      className="w-full resize-none rounded-b-xl bg-slate-50 px-4 py-3 text-sm text-slate-700 outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50">
                  <div className="border-b border-slate-200 px-4 py-3">
                    <h3 className="text-base font-semibold text-slate-800">Intro Video</h3>
                  </div>
                  <div className="p-4">
                    <div className="relative overflow-hidden rounded-lg border border-slate-200">
                      <img
                        src="https://images.unsplash.com/photo-1489515217757-5fd1be406fef?w=900&h=520&fit=crop&crop=center"
                        alt="Intro video"
                        className="h-52 w-full object-cover"
                      />
                      <button
                        className="absolute inset-0 m-auto h-12 w-12 rounded-full bg-white/90 p-0 text-[#ea580b] shadow"
                        aria-label="Play intro video"
                      >
                        <PlayCircle className="m-auto h-8 w-8" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50">
                  <div className="border-b border-slate-200 px-4 py-3">
                    <h3 className="text-base font-semibold text-slate-800">Option</h3>
                  </div>
                  <div className="space-y-3 p-4">
                    {["Category", "Estimate duration", "Trainer", "Language"].map((item) => (
                      <button
                        key={item}
                        className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700"
                      >
                        <span className="flex items-center gap-2">
                          {item === "Estimate duration" ? <Clock3 className="h-4 w-4 text-slate-400" /> : <span className="text-slate-400">⋯</span>}
                          {item}
                        </span>
                        <ChevronDown className="h-4 w-4 text-slate-400" />
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50">
                  <div className="border-b border-slate-200 px-4 py-3">
                    <h3 className="text-base font-semibold text-slate-800">Visibility</h3>
                  </div>
                  <div className="space-y-4 p-4">
                    <button className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700">
                      <span className="flex items-center gap-2">
                        <Eye className="h-4 w-4 text-slate-400" />
                        Public
                      </span>
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    </button>

                    <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2.5">
                      <span className="text-sm font-medium text-slate-700">Schedule</span>
                      <button
                        type="button"
                        onClick={() => setScheduleEnabled((v) => !v)}
                        className="relative h-6 w-11 rounded-full transition"
                        style={{ backgroundColor: scheduleEnabled ? "#ea580b" : "#e2e8f0" }}
                      >
                        <span
                          className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition"
                          style={{ left: scheduleEnabled ? "22px" : "2px" }}
                        />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Regular Price</p>
                        <input
                          defaultValue="$74"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                        />
                      </div>
                      <div>
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Sale Price</p>
                        <input
                          defaultValue="$49"
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                        />
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Price mode</p>
                      <div className="flex items-center gap-6">
                        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                          <input
                            type="radio"
                            checked={priceMode === "paid"}
                            onChange={() => setPriceMode("paid")}
                            className="accent-[#ea580b]"
                          />
                          Paid
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                          <input
                            type="radio"
                            checked={priceMode === "free"}
                            onChange={() => setPriceMode("free")}
                            className="accent-[#ea580b]"
                          />
                          Free
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="mb-4">
                  <h3 className="text-lg font-semibold text-slate-900">Audience Targeting</h3>
                  <p className="text-sm text-slate-500">
                    Define who should receive this recommendation in the student portal.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Department</span>
                    <select
                      value={audienceTargeting.department}
                      onChange={(e) =>
                        setAudienceTargeting((prev) => ({
                          ...prev,
                          department: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                    >
                      <option>Computer Science</option>
                      <option>Business</option>
                      <option>Design</option>
                      <option>Engineering</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Semester</span>
                    <select
                      value={audienceTargeting.semester}
                      onChange={(e) =>
                        setAudienceTargeting((prev) => ({
                          ...prev,
                          semester: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                    >
                      <option>Semester 1</option>
                      <option>Semester 2</option>
                      <option>Semester 3</option>
                      <option>Semester 4</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Batch</span>
                    <select
                      value={audienceTargeting.batch}
                      onChange={(e) =>
                        setAudienceTargeting((prev) => ({
                          ...prev,
                          batch: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                    >
                      <option>Batch 2026</option>
                      <option>Batch 2025</option>
                      <option>Batch 2024</option>
                    </select>
                  </label>

                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Skill Level</span>
                    <select
                      value={audienceTargeting.skillLevel}
                      onChange={(e) =>
                        setAudienceTargeting((prev) => ({
                          ...prev,
                          skillLevel: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                    >
                      <option>Beginner</option>
                      <option>Intermediate</option>
                      <option>Advanced</option>
                    </select>
                  </label>
                </div>

                <div className="mt-4">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Prerequisites</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {prerequisites.map((item) => (
                      <span key={item} className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-[#ea580b]">
                        {item}
                        <button
                          type="button"
                          onClick={() => removePrerequisite(item)}
                          className="rounded-full p-0.5 text-[#ea580b]/80 transition hover:bg-orange-100"
                          aria-label={`Remove ${item}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      value={prerequisiteInput}
                      onChange={(e) => setPrerequisiteInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addPrerequisite();
                        }
                      }}
                      placeholder="Add prerequisite"
                      className="min-w-[220px] flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                    />
                    <button
                      type="button"
                      onClick={addPrerequisite}
                      className="rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div>
                <p className="mb-2 text-sm font-semibold text-[#ea580b]">Learning path</p>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
                  Beginner's Photography: Basic Camera Use and Theory
                </h2>
                <p className="mt-4 max-w-4xl text-sm leading-7 text-slate-600 sm:text-base">
                  This learning path covers the fundamentals of photography, from understanding camera settings (ISO, shutter speed, aperture) to basic composition techniques. Perfect for beginners looking to take control of their camera and capture stunning images with confidence!
                </p>
                <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">Prototyping</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">Not Urgent</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">1 Week</span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">English</span>
                </div>
              </div>

              {selectedLibraryIds.length === 0 ? (
                <div>
                  <h3 className="mb-4 text-lg font-semibold text-slate-800">Content</h3>
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                    {sourceButtons.map((btn) => {
                      const Icon = btn.icon;
                      const active = activeSource === btn.id;
                      return (
                        <button
                          key={btn.id}
                          className="flex flex-col items-center gap-2 rounded-xl border bg-white p-5 transition"
                          style={{
                            borderColor: active ? "#ea580b" : "#e2e8f0",
                            boxShadow: active ? "inset 0 -2px 0 #ea580b" : "none",
                            color: active ? "#ea580b" : "#64748b",
                          }}
                          onClick={() => {
                            setActiveSource(btn.id);
                            if (btn.id === "library") {
                              setShowLibraryModal(true);
                            }
                          }}
                        >
                          <Icon className="h-6 w-6" />
                          <span className="text-base font-medium">{btn.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-lg font-semibold text-slate-800">List Your Priority Path</h3>
                    <select className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] transition focus:ring-2">
                      <option>Sort by: Sequential</option>
                      <option>Sort by: Title</option>
                    </select>
                  </div>

                  <div className="space-y-3">
                    {selectedLibraryItems.map((item) => (
                      <article key={item.id} className="rounded-xl border border-slate-200 bg-white p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h4 className="text-base font-semibold text-slate-800">{item.title}</h4>
                            <p className="mt-1 text-sm font-medium text-slate-500">{item.chapters} Chapter</p>
                            <p className="mt-2 text-sm text-slate-500">{item.description}</p>
                          </div>
                          <div className="text-sm font-medium text-slate-400">{item.date}</div>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">Select Learners</h3>
                  <p className="text-sm text-slate-500">Enroll learners in your path.</p>
                </div>
                <p className="text-sm font-semibold text-slate-500">Learner {filteredLearners.length}</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-slate-700">Auto Assign</span>
                  <button
                    type="button"
                    onClick={() => setAutoAssign((v) => !v)}
                    className="relative h-6 w-11 rounded-full transition"
                    style={{ backgroundColor: autoAssign ? "#ea580b" : "#e2e8f0" }}
                  >
                    <span
                      className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition"
                      style={{ left: autoAssign ? "22px" : "2px" }}
                    />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-600">
                    Add Filter
                  </button>
                  <input
                    value={learnerSearch}
                    onChange={(e) => setLearnerSearch(e.target.value)}
                    placeholder="Search Learner"
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] transition focus:ring-2"
                  />
                </div>
              </div>

              <div className="max-h-[560px] overflow-y-auto pr-2">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {filteredLearners.map((learner) => {
                    const checked = selectedLearnerIds.includes(learner.id);
                    return (
                      <button
                        key={learner.id}
                        onClick={() => toggleLearner(learner.id)}
                        className="rounded-xl border bg-white p-4 text-left transition"
                        style={{
                          borderColor: checked ? "#ea580b" : "#e2e8f0",
                          boxShadow: checked ? "0 0 0 1px #ea580b inset" : "none",
                        }}
                      >
                        <div className="mb-3 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <img src={learner.avatar} alt={learner.name} className="h-9 w-9 rounded-full object-cover" />
                            <p className="text-sm font-semibold text-slate-800">{learner.name}</p>
                          </div>
                          <input readOnly type="checkbox" checked={checked} className="accent-[#ea580b]" />
                        </div>
                        <div className="flex gap-2">
                          {learner.tags.map((tag) => (
                            <span key={tag} className="rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-[#ea580b]">
                              {tag}
                            </span>
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Recommendation Rules</h3>
                <p className="text-sm text-slate-500">
                  Configure how this learning path is suggested to students in the portal.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
                <div className="space-y-4 xl:col-span-2">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="mb-3 text-sm font-semibold text-slate-800">Recommendation Logic</p>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      <label className="space-y-1">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Type</span>
                        <div className="flex items-center gap-5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
                          <label className="flex items-center gap-2 text-sm text-slate-700">
                            <input
                              type="radio"
                              checked={recommendationType === "mandatory"}
                              onChange={() => setRecommendationType("mandatory")}
                              className="accent-[#ea580b]"
                            />
                            Mandatory
                          </label>
                          <label className="flex items-center gap-2 text-sm text-slate-700">
                            <input
                              type="radio"
                              checked={recommendationType === "optional"}
                              onChange={() => setRecommendationType("optional")}
                              className="accent-[#ea580b]"
                            />
                            Optional
                          </label>
                        </div>
                      </label>

                      <label className="space-y-1">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Priority</span>
                        <select
                          value={recommendationPriority}
                          onChange={(e) =>
                            setRecommendationPriority(e.target.value as "high" | "medium" | "low")
                          }
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                        >
                          <option value="high">High</option>
                          <option value="medium">Medium</option>
                          <option value="low">Low</option>
                        </select>
                      </label>

                      <label className="space-y-1 md:col-span-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Expiry Date</span>
                        <input
                          type="date"
                          value={recommendationExpiry}
                          onChange={(e) => setRecommendationExpiry(e.target.value)}
                          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                        />
                      </label>

                      <label className="space-y-1 md:col-span-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Recommendation Reason</span>
                        <textarea
                          value={recommendationReason}
                          onChange={(e) => setRecommendationReason(e.target.value)}
                          rows={3}
                          className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-sm font-semibold text-slate-800">Completion & Engagement Controls</p>
                    {[
                      { key: "certification", title: "Certification", desc: "Issue completion certificate automatically." },
                      { key: "reenrollment", title: "Re-Enrollment", desc: "Re-assign students who do not finish on time." },
                      { key: "gamification", title: "Gamification", desc: "Reward points for chapter completion and activity." },
                      { key: "review", title: "Learning Path Review", desc: "Collect student rating and qualitative feedback." },
                    ].map((item) => {
                      const key = item.key as keyof typeof completion;
                      const value = completion[key];
                      return (
                        <div key={item.key} className="rounded-lg border border-slate-200 px-3 py-3">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-slate-800">{item.title}</p>
                              <p className="text-sm text-slate-500">{item.desc}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setCompletion((prev) => ({ ...prev, [key]: !prev[key] }))}
                              className="relative h-6 w-11 rounded-full transition"
                              style={{ backgroundColor: value ? "#ea580b" : "#e2e8f0" }}
                            >
                              <span
                                className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition"
                                style={{ left: value ? "22px" : "2px" }}
                              />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="mb-3 text-sm font-semibold text-slate-800">Target Summary</p>
                  <div className="space-y-2 text-sm text-slate-600">
                    <p><span className="font-semibold text-slate-800">Department:</span> {audienceTargeting.department}</p>
                    <p><span className="font-semibold text-slate-800">Semester:</span> {audienceTargeting.semester}</p>
                    <p><span className="font-semibold text-slate-800">Batch:</span> {audienceTargeting.batch}</p>
                    <p><span className="font-semibold text-slate-800">Skill:</span> {audienceTargeting.skillLevel}</p>
                    <p><span className="font-semibold text-slate-800">Selected Learners:</span> {selectedLearnerIds.length}</p>
                  </div>
                  <div className="mt-4 border-t border-slate-200 pt-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Prerequisites</p>
                    <div className="flex flex-wrap gap-2">
                      {prerequisites.map((item) => (
                        <span key={item} className="rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-[#ea580b]">
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Publish Workflow</h3>
                <p className="text-sm text-slate-500">
                  Review exactly what students will see, then publish from Draft to Live.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="mb-3 text-sm font-semibold text-slate-800">Workflow Status</p>
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { id: "draft", label: "Draft" },
                    { id: "in-review", label: "In Review" },
                    { id: "approved", label: "Approved" },
                    { id: "published", label: "Published" },
                  ].map((status) => {
                    const active = publishStatus === status.id;
                    return (
                      <button
                        key={status.id}
                        type="button"
                        onClick={() => setPublishStatus(status.id as "draft" | "in-review" | "approved" | "published")}
                        className="rounded-full border px-3 py-1 text-xs font-semibold transition"
                        style={{
                          backgroundColor: active ? "#fff7ed" : "#ffffff",
                          borderColor: active ? "#fdba74" : "#e2e8f0",
                          color: active ? "#ea580b" : "#64748b",
                        }}
                      >
                        {status.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="mb-2 text-sm font-semibold text-slate-800">Student Portal Preview</p>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <span className="inline-flex rounded-full bg-orange-100 px-3 py-1 text-xs font-semibold text-orange-700">
                      {recommendationType === "mandatory" ? "Mandatory" : "Recommended"} • {recommendationPriority.toUpperCase()} Priority
                    </span>
                    <h4 className="mt-3 text-base font-semibold text-slate-900">
                      Beginner&apos;s Photography: Basic Camera Use and Theory
                    </h4>
                    <p className="mt-2 text-sm text-slate-600">{recommendationReason}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600">{audienceTargeting.department}</span>
                      <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600">{audienceTargeting.semester}</span>
                      <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-600">Expires {recommendationExpiry}</span>
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="mb-2 text-sm font-semibold text-slate-800">Publish Checklist</p>
                  <div className="space-y-2 text-sm text-slate-600">
                    <p>• Content items linked: <span className="font-semibold text-slate-800">{selectedLibraryIds.length}</span></p>
                    <p>• Learners assigned: <span className="font-semibold text-slate-800">{selectedLearnerIds.length}</span></p>
                    <p>• Recommendation type: <span className="font-semibold text-slate-800 capitalize">{recommendationType}</span></p>
                    <p>• Current status: <span className="font-semibold text-[#ea580b] capitalize">{publishStatus.replace("-", " ")}</span></p>
                  </div>
                  <button
                    type="button"
                    className="mt-4 w-full rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
                    onClick={() => setPublishStatus("published")}
                  >
                    Mark as Published
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 6 && (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Post-Publish Outcomes</h3>
                <p className="text-sm text-slate-500">
                  Track enrollment and completion to improve future recommendations.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  { label: "Enrolled", value: enrolledCount },
                  { label: "Started", value: startedCount },
                  { label: "Completed", value: completedCount },
                  { label: "Drop-off", value: dropOffCount },
                ].map((metric) => (
                  <div key={metric.label} className="rounded-xl border border-slate-200 bg-white p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{metric.label}</p>
                    <p className="mt-2 text-2xl font-bold text-slate-900">{metric.value}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <p className="mb-3 text-sm font-semibold text-slate-800">Admin Actions</p>
                <div className="flex flex-wrap gap-2">
                  <button className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">
                    Re-recommend to inactive learners
                  </button>
                  <button className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50">
                    Download engagement report
                  </button>
                  <button className="rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600">
                    Create follow-up path
                  </button>
                </div>

                <div className="mt-4 rounded-lg bg-orange-50 px-4 py-3 text-sm text-orange-800">
                  Recommendation is live for {audienceTargeting.department}, {audienceTargeting.semester}, {audienceTargeting.batch}.
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {showLibraryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 py-8 backdrop-blur-[2px]">
          <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-xl font-semibold text-slate-900">Select From Library</h3>
              <button
                className="rounded-md p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                onClick={() => setShowLibraryModal(false)}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button className="rounded-lg bg-orange-50 px-3 py-1.5 text-sm font-semibold text-[#ea580b]">
                  Figma Basic
                </button>
                <button className="rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-500">Folder LMS</button>
              </div>
              <input
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder="Search"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] transition focus:ring-2"
              />
            </div>

            <div className="max-h-80 space-y-1 overflow-y-auto rounded-lg border border-slate-200">
              {filteredLibraryItems.map((item) => {
                const checked = tempSelectedLibraryIds.includes(item.id);
                return (
                  <label key={item.id} className="flex cursor-pointer items-center justify-between px-3 py-2 hover:bg-slate-50">
                    <span className="text-sm font-medium text-slate-700">{item.title}</span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleLibraryItem(item.id)}
                      className="accent-[#ea580b]"
                    />
                  </label>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between">
              <p className="text-sm font-medium text-slate-500">Mobile and Desktop Direction Layout</p>
              <button
                className="rounded-lg px-6 py-2 text-sm font-semibold text-white disabled:opacity-60"
                style={{ backgroundColor: "#ea580b" }}
                onClick={applyLibrarySelection}
                disabled={tempSelectedLibraryIds.length === 0}
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}

      {showUploadSuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 py-8 backdrop-blur-[2px]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-2xl">
            <div className="mb-3 flex justify-end">
              <button
                className="rounded-md p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                onClick={() => setShowUploadSuccess(false)}
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-orange-50 text-3xl">✅</div>
            <p className="text-2xl font-semibold text-[#ea580b]">Successfully Uploaded</p>
          </div>
        </div>
      )}
    </div>
  );
}

type BrdBuilderStep = 1 | 2 | 3 | 4 | 5;

type MicroLesson = {
  id: number;
  title: string;
  description: string;
  durationMinutes: number;
  script?: string;
  audioUrl?: string;
  presenterName?: string;
  presenterAvatarUrl?: string;
};

type AssessmentQuestion = {
  id: number;
  question: string;
  options: [string, string, string, string];
  correctOptionIndex: number;
};

type ContentLibraryEntry = {
  id: string;
  type: "Course" | "Assessment";
  title: string;
  createdAt: string;
  published: boolean;
  completionRate: number;
  averageScore?: number;
};

function BrdCourseBuilder({
  selectedType,
  onClose,
  onSave,
}: {
  selectedType: string;
  onClose: () => void;
  onSave: (payload: {
    course: {
      title: string;
      description: string;
      category: string;
      status: "draft" | "published" | "unpublished";
      version: number;
      metadata_fields: Record<string, unknown>;
    };
    assessment: {
      title: string;
      description: string;
      status: "draft" | "published" | "unpublished";
      version: number;
      question_count: number;
      pass_threshold: number;
      mandatory: boolean;
      certificate_on_pass: boolean;
      questions: Array<Record<string, unknown>>;
      metadata_fields: Record<string, unknown>;
    };
  }) => Promise<void> | void;
}) {
  const [step, setStep] = useState<BrdBuilderStep>(1);
  const [workflowError, setWorkflowError] = useState("");
  const [sourceType, setSourceType] = useState<"pdf" | "video">("pdf");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfFileName, setPdfFileName] = useState("");
  const [pdfFileSizeMb, setPdfFileSizeMb] = useState(0);
  const [videoInputMode, setVideoInputMode] = useState<"file" | "url">("file");
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoFileName, setVideoFileName] = useState("");
  const [videoFileSizeMb, setVideoFileSizeMb] = useState(0);
  const [videoSourceUrl, setVideoSourceUrl] = useState("");
  const [draftGenerated, setDraftGenerated] = useState(false);
  const [generatingDraft, setGeneratingDraft] = useState(false);
  const [courseTitle, setCourseTitle] = useState("Photography Foundation Program");
  const [courseDescription, setCourseDescription] = useState(
    "A structured micro-lesson course generated from your institute material.",
  );
  const [topicTag, setTopicTag] = useState("Photography Basics");
  const [roleTag, setRoleTag] = useState("Creative Track");
  const [microLessons, setMicroLessons] = useState<MicroLesson[]>([]);
  const [assessmentTitle, setAssessmentTitle] = useState("Photography Foundation Assessment");
  const [assessmentQuestions, setAssessmentQuestions] = useState<AssessmentQuestion[]>([]);
  const [passThreshold, setPassThreshold] = useState(70);
  const [isAssessmentMandatory, setIsAssessmentMandatory] = useState(true);
  const [certificateOnPass, setCertificateOnPass] = useState(false);
  const [coursePublished, setCoursePublished] = useState(false);
  const [courseEverPublished, setCourseEverPublished] = useState(false);
  const [assessmentPublished, setAssessmentPublished] = useState(false);
  const [assessmentEverPublished, setAssessmentEverPublished] = useState(false);
  const [courseVersion, setCourseVersion] = useState(1);
  const [assessmentVersion, setAssessmentVersion] = useState(1);
  const [courseDirty, setCourseDirty] = useState(false);
  const [assessmentDirty, setAssessmentDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [courseCompletionRate] = useState(41);
  const [assessmentCompletionRate] = useState(33);
  const [assessmentAverageScore] = useState(76);
  const [duplicateEntries, setDuplicateEntries] = useState<ContentLibraryEntry[]>([]);
  const [generatePresenterAssets, setGeneratePresenterAssets] = useState(true);
  const [presenterName, setPresenterName] = useState("AI Instructor");
  const [presenterVoice, setPresenterVoice] = useState("alloy");
  const [presenterAvatarUrl, setPresenterAvatarUrl] = useState("");
  const [audioLessonsCount, setAudioLessonsCount] = useState(0);
  const [voiceGenerationNote, setVoiceGenerationNote] = useState("");

  const selectedOption = contentOptions.find((opt) => opt.id === selectedType);
  const heading = selectedOption?.title === "Learning path" ? "Course Studio" : `${selectedOption?.title ?? "Course"} Studio`;
  const totalSteps = 5;

  const stepLabels: Record<BrdBuilderStep, string> = {
    1: "Step: 1  Source Upload & Draft Generation",
    2: "Step: 2  Course Review & Edit",
    3: "Step: 3  Assessment Review & Thresholds",
    4: "Step: 4  Independent Publish Controls",
    5: "Step: 5  Content Library",
  };

  const creationDate = useMemo(
    () =>
      new Date().toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      }),
    [],
  );

  const libraryEntries = useMemo<ContentLibraryEntry[]>(
    () => [
      {
        id: "course-primary",
        type: "Course",
        title: `${courseTitle} v${courseVersion}`,
        createdAt: creationDate,
        published: coursePublished,
        completionRate: courseCompletionRate,
      },
      {
        id: "assessment-primary",
        type: "Assessment",
        title: `${assessmentTitle} v${assessmentVersion}`,
        createdAt: creationDate,
        published: assessmentPublished,
        completionRate: assessmentCompletionRate,
        averageScore: assessmentAverageScore,
      },
      ...duplicateEntries,
    ],
    [
      assessmentAverageScore,
      assessmentCompletionRate,
      assessmentPublished,
      assessmentTitle,
      assessmentVersion,
      courseCompletionRate,
      coursePublished,
      courseTitle,
      courseVersion,
      creationDate,
      duplicateEntries,
    ],
  );

  const continueLabel = step === 5 ? "Finish" : "Continue";
  const activeSourceName =
    sourceType === "pdf" ? pdfFileName : videoInputMode === "file" ? videoFileName : videoSourceUrl;
  const activeSourceMeta =
    sourceType === "pdf"
      ? `Size: ${pdfFileSizeMb} MB`
      : videoInputMode === "file"
        ? `Size: ${videoFileSizeMb} MB`
        : "Source: URL";

  const resolveBackendAssetUrl = (value?: string) => {
    const normalized = String(value || "").trim();
    if (!normalized) return "";
    if (normalized.startsWith("http://") || normalized.startsWith("https://")) return normalized;
    const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api").replace(/\/api\/?$/, "");
    const normalizedPath = normalized.startsWith("/") ? normalized : `/${normalized}`;
    return `${base}${normalizedPath}`;
  };

  const handlePdfUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setWorkflowError("Only PDF files are supported as per BRD.");
      return;
    }

    const sizeMb = file.size / (1024 * 1024);
    if (sizeMb > 20) {
      setWorkflowError("Maximum supported PDF size is 20MB.");
      return;
    }

    setPdfFile(file);
    setPdfFileName(file.name);
    setPdfFileSizeMb(Number(sizeMb.toFixed(2)));
    setDraftGenerated(false);
    setWorkflowError("");
  };

  const handleVideoUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const lowerName = file.name.toLowerCase();
    const isVideo =
      file.type.startsWith("video/") ||
      lowerName.endsWith(".mp4") ||
      lowerName.endsWith(".mov") ||
      lowerName.endsWith(".mkv") ||
      lowerName.endsWith(".webm");
    if (!isVideo) {
      setWorkflowError("Only video files are supported for Video Upload.");
      return;
    }

    const sizeMb = file.size / (1024 * 1024);
    if (sizeMb > 500) {
      setWorkflowError("Maximum supported video size is 500MB.");
      return;
    }

    setVideoFile(file);
    setVideoFileName(file.name);
    setVideoFileSizeMb(Number(sizeMb.toFixed(2)));
    setDraftGenerated(false);
    setWorkflowError("");
  };

  const isValidUrl = (value: string) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  };

  const canGenerateDraft =
    sourceType === "pdf"
      ? Boolean(pdfFile)
      : videoInputMode === "file"
        ? Boolean(videoFile)
        : isValidUrl(videoSourceUrl.trim());

  const handleVideoUrlChange = (event: ChangeEvent<HTMLInputElement>) => {
    setVideoSourceUrl(event.target.value);
    setDraftGenerated(false);
    setWorkflowError("");
  };

  const generateDraftFromSource = async () => {
    try {
      setWorkflowError("");
      setGeneratingDraft(true);
      setAudioLessonsCount(0);
      setVoiceGenerationNote("");
      setPresenterAvatarUrl("");

      if (sourceType === "pdf") {
        if (!pdfFile) {
          setWorkflowError("Upload a PDF first to generate draft content.");
          return;
        }
      } else if (videoInputMode === "file") {
        if (!videoFile) {
          setWorkflowError("Upload a video file first to generate draft content.");
          return;
        }
      } else {
        const cleanedUrl = videoSourceUrl.trim();
        if (!cleanedUrl) {
          setWorkflowError("Paste a video URL first to generate draft content.");
          return;
        }
        if (!isValidUrl(cleanedUrl)) {
          setWorkflowError("Enter a valid video URL (http/https).");
          return;
        }
      }

      const payload =
        sourceType === "pdf"
          ? {
              source_type: "pdf" as const,
              file: pdfFile ?? undefined,
              question_count: 5,
              generate_presenter: generatePresenterAssets,
              presenter_name: presenterName.trim(),
              presenter_voice: presenterVoice,
            }
          : videoInputMode === "file"
            ? {
                source_type: "video" as const,
                file: videoFile ?? undefined,
                question_count: 5,
                generate_presenter: generatePresenterAssets,
                presenter_name: presenterName.trim(),
                presenter_voice: presenterVoice,
              }
            : {
                source_type: "video_url" as const,
                source_url: videoSourceUrl.trim(),
                question_count: 5,
                generate_presenter: generatePresenterAssets,
                presenter_name: presenterName.trim(),
                presenter_voice: presenterVoice,
              };

      const draft = await generateCourseDraft(payload);
      const narratedLessonsByIndex = new Map<number, {
        script: string;
        audio_url?: string | null;
        presenter_name?: string;
        presenter_avatar_url?: string;
      }>();
      for (const item of draft.narrated_lessons || []) {
        const idx = Number(item.lesson_index || 0);
        if (!idx || narratedLessonsByIndex.has(idx)) continue;
        narratedLessonsByIndex.set(idx, {
          script: String(item.script || ""),
          audio_url: item.audio_url || "",
          presenter_name: item.presenter_name || "",
          presenter_avatar_url: item.presenter_avatar_url || "",
        });
      }
      const generatedLessons: MicroLesson[] = (draft.micro_lessons || []).map((lesson, index) => ({
        id: index + 1,
        title: String(lesson.title || `Micro-Lesson ${index + 1}`),
        description: String(lesson.description || ""),
        durationMinutes: Math.max(3, Math.min(7, Number(lesson.duration_minutes || 5))),
        script: String(narratedLessonsByIndex.get(index + 1)?.script || ""),
        audioUrl: resolveBackendAssetUrl(String(narratedLessonsByIndex.get(index + 1)?.audio_url || "")),
        presenterName: String(
          narratedLessonsByIndex.get(index + 1)?.presenter_name ||
            draft.presenter?.name ||
            presenterName,
        ),
        presenterAvatarUrl: resolveBackendAssetUrl(
          String(narratedLessonsByIndex.get(index + 1)?.presenter_avatar_url || draft.presenter?.avatar_url || ""),
        ),
      }));

      const generatedQuestions: AssessmentQuestion[] = (draft.assessment_questions || []).map((question, index) => {
        const options = Array.isArray(question.options) ? question.options.slice(0, 4).map(String) : [];
        while (options.length < 4) {
          options.push(`Option ${String.fromCharCode(65 + options.length)}`);
        }
        return {
          id: index + 1,
          question: String(question.question || `Question ${index + 1}`),
          options: options as [string, string, string, string],
          correctOptionIndex: Math.max(0, Math.min(3, Number(question.correct_option_index || 0))),
        };
      });

      setMicroLessons(generatedLessons);
      setAssessmentQuestions(generatedQuestions);
      setCourseTitle(draft.course_title || "Generated Course");
      setCourseDescription(
        draft.course_description || "A structured micro-lesson course generated from your institute material.",
      );
      setTopicTag(draft.topic_tag || "General");
      setRoleTag(draft.role_tag || "Foundation Track");
      setAssessmentTitle(draft.assessment_title || "Generated Assessment");
      setPresenterAvatarUrl(resolveBackendAssetUrl(String(draft.presenter?.avatar_url || "")));
      setPresenterName(String(draft.presenter?.name || presenterName));
      setPresenterVoice(String(draft.presenter?.voice || presenterVoice));
      const generatedAudioLessons = Number(draft.presenter?.audio_generated_lessons || 0);
      const totalLessons = Number(draft.presenter?.total_lessons || generatedLessons.length || 0);
      setAudioLessonsCount(generatedAudioLessons);
      setVoiceGenerationNote(
        generatePresenterAssets
          ? generatedAudioLessons > 0
            ? `Voice generated for ${generatedAudioLessons}/${totalLessons} lessons`
            : `Presenter ready, but voice generation unavailable (check OpenAI TTS access).`
          : "Presenter generation disabled.",
      );
      setDraftGenerated(true);
      setCourseDirty(true);
      setAssessmentDirty(true);
    } catch (error) {
      console.error("Failed to generate draft from backend", error);
      setWorkflowError("Failed to generate draft from backend. Please try again.");
    } finally {
      setGeneratingDraft(false);
    }
  };

  const addLesson = () => {
    setMicroLessons((prev) => [
      ...prev,
      {
        id: Date.now(),
        title: `New Micro-Lesson ${prev.length + 1}`,
        description: "Add lesson description here.",
        durationMinutes: 5,
      },
    ]);
    setCourseDirty(true);
  };

  const updateLesson = (id: number, key: keyof MicroLesson, value: string | number) => {
    setMicroLessons((prev) =>
      prev.map((lesson) => (lesson.id === id ? { ...lesson, [key]: value } : lesson)),
    );
    setCourseDirty(true);
  };

  const moveLesson = (id: number, direction: "up" | "down") => {
    setMicroLessons((prev) => {
      const index = prev.findIndex((lesson) => lesson.id === id);
      if (index < 0) return prev;
      const nextIndex = direction === "up" ? index - 1 : index + 1;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const updated = [...prev];
      [updated[index], updated[nextIndex]] = [updated[nextIndex], updated[index]];
      return updated;
    });
    setCourseDirty(true);
  };

  const removeLesson = (id: number) => {
    setMicroLessons((prev) => prev.filter((lesson) => lesson.id !== id));
    setCourseDirty(true);
  };

  const addQuestion = () => {
    setAssessmentQuestions((prev) => [
      ...prev,
      {
        id: Date.now(),
        question: "New question text",
        options: ["Option A", "Option B", "Option C", "Option D"],
        correctOptionIndex: 0,
      },
    ]);
    setAssessmentDirty(true);
  };

  const updateQuestion = (id: number, value: string) => {
    setAssessmentQuestions((prev) =>
      prev.map((question) => (question.id === id ? { ...question, question: value } : question)),
    );
    setAssessmentDirty(true);
  };

  const updateOption = (id: number, index: 0 | 1 | 2 | 3, value: string) => {
    setAssessmentQuestions((prev) =>
      prev.map((question) => {
        if (question.id !== id) return question;
        const updatedOptions = [...question.options] as [string, string, string, string];
        updatedOptions[index] = value;
        return { ...question, options: updatedOptions };
      }),
    );
    setAssessmentDirty(true);
  };

  const updateCorrectOption = (id: number, index: number) => {
    setAssessmentQuestions((prev) =>
      prev.map((question) =>
        question.id === id ? { ...question, correctOptionIndex: index } : question,
      ),
    );
    setAssessmentDirty(true);
  };

  const removeQuestion = (id: number) => {
    setAssessmentQuestions((prev) => prev.filter((question) => question.id !== id));
    setAssessmentDirty(true);
  };

  const publishCourse = () => {
    if (!coursePublished) {
      setCoursePublished(true);
      setCourseEverPublished(true);
      setCourseDirty(false);
      return;
    }
    if (courseDirty) {
      setCourseVersion((prev) => prev + 1);
      setCourseDirty(false);
    }
  };

  const publishAssessment = () => {
    if (!assessmentPublished) {
      setAssessmentPublished(true);
      setAssessmentEverPublished(true);
      setAssessmentDirty(false);
      return;
    }
    if (assessmentDirty) {
      setAssessmentVersion((prev) => prev + 1);
      setAssessmentDirty(false);
    }
  };

  const duplicateLibraryEntry = (entry: ContentLibraryEntry) => {
    const duplicate: ContentLibraryEntry = {
      ...entry,
      id: `${entry.id}-${Date.now()}`,
      title: `${entry.title} (Copy)`,
      published: false,
      createdAt: creationDate,
    };
    setDuplicateEntries((prev) => [duplicate, ...prev]);
  };

  const goNext = async () => {
    if (step === 1) {
      if (!draftGenerated) {
        setWorkflowError("Generate draft course and assessment from PDF before continuing.");
        return;
      }
      setWorkflowError("");
      setStep(2);
      return;
    }

    if (step === 2) {
      if (microLessons.length === 0) {
        setWorkflowError("At least one micro-lesson is required.");
        return;
      }
      setWorkflowError("");
      setStep(3);
      return;
    }

    if (step === 3) {
      if (assessmentQuestions.length === 0) {
        setWorkflowError("At least one assessment question is required.");
        return;
      }
      if (passThreshold < 50 || passThreshold > 100) {
        setWorkflowError("Pass threshold must be between 50% and 100%.");
        return;
      }
      setWorkflowError("");
      setStep(4);
      return;
    }

    if (step === 4) {
      setWorkflowError("");
      setStep(5);
      return;
    }

    const courseStatus: "draft" | "published" | "unpublished" = coursePublished
      ? "published"
      : courseEverPublished
        ? "unpublished"
        : "draft";
    const assessmentStatus: "draft" | "published" | "unpublished" = assessmentPublished
      ? "published"
      : assessmentEverPublished
        ? "unpublished"
        : "draft";

    setSaving(true);
    try {
      await onSave({
        course: {
          title: courseTitle.trim() || "Generated Course",
          description: courseDescription,
          category: "DEVELOPMENTS",
          status: courseStatus,
          version: courseVersion,
          metadata_fields: {
            source_type: sourceType,
            source_name: activeSourceName,
            source_meta: activeSourceMeta,
            topic_tag: topicTag,
            role_tag: roleTag,
            micro_lessons: microLessons,
            presenter: {
              enabled: generatePresenterAssets,
              name: presenterName,
              voice: presenterVoice,
              avatar_url: presenterAvatarUrl,
              audio_generated_lessons: audioLessonsCount,
            },
            voice_generation_note: voiceGenerationNote,
          },
        },
        assessment: {
          title: assessmentTitle.trim() || "Generated Assessment",
          description: `Auto-generated assessment for ${courseTitle || "course"}`,
          status: assessmentStatus,
          version: assessmentVersion,
          question_count: assessmentQuestions.length,
          pass_threshold: passThreshold,
          mandatory: isAssessmentMandatory,
          certificate_on_pass: certificateOnPass,
          questions: assessmentQuestions as unknown as Array<Record<string, unknown>>,
          metadata_fields: {
            linked_course_title: courseTitle,
          },
        },
      });
      onClose();
    } catch (saveError) {
      console.error("Failed to save generated content", saveError);
      setWorkflowError("Failed to save generated content to backend. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 p-3 sm:p-5">
      <div className="mx-auto w-full max-w-7xl rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-4 py-4 sm:px-6">
          <div className="grid grid-cols-1 items-center gap-3 lg:grid-cols-3">
            <div className="flex items-center gap-3">
              <button
                onClick={onClose}
                className="rounded-md p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
              <h1 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">{heading}</h1>
            </div>

            <p className="text-center text-sm font-semibold text-slate-700">{stepLabels[step]}</p>

            <div className="flex items-center justify-start gap-2 lg:justify-end">
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep((prev) => (prev > 1 ? ((prev - 1) as BrdBuilderStep) : prev))}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Back
                </button>
              )}
              <button
                className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-orange-600"
                onClick={goNext}
                disabled={saving}
              >
                {step === 5 && saving ? "Saving..." : continueLabel}
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-5 gap-2">
            {Array.from({ length: totalSteps }, (_, index) => index + 1).map((i) => (
              <div
                key={i}
                className="h-1 rounded-full"
                style={{ backgroundColor: i <= step ? "#ea580b" : "#e2e8f0" }}
              />
            ))}
          </div>
        </div>

        <div className="space-y-4 p-4 sm:p-6">
          {workflowError && (
            <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-medium text-orange-700">
              {workflowError}
            </div>
          )}

          {step === 1 && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
                <div className="mb-4">
                  <h2 className="text-lg font-semibold text-slate-900">Source to Course + Assessment Generator</h2>
                  <p className="text-sm text-slate-500">
                    Choose one source type and upload one file. System generates draft micro-lessons and a draft assessment. Nothing is auto-published.
                  </p>
                </div>

                <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSourceType("pdf");
                      setVideoFile(null);
                      setVideoFileName("");
                      setVideoFileSizeMb(0);
                      setDraftGenerated(false);
                      setWorkflowError("");
                    }}
                    className="rounded-xl border px-4 py-3 text-left transition"
                    style={{
                      borderColor: sourceType === "pdf" ? "#ea580b" : "#e2e8f0",
                      backgroundColor: sourceType === "pdf" ? "#fff7ed" : "#ffffff",
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[#ea580b]" />
                      <p className="text-sm font-semibold text-slate-800">PDF Upload</p>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">One PDF file • Max 20MB</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSourceType("video");
                      setVideoInputMode("file");
                      setPdfFile(null);
                      setPdfFileName("");
                      setPdfFileSizeMb(0);
                      setDraftGenerated(false);
                      setWorkflowError("");
                    }}
                    className="rounded-xl border px-4 py-3 text-left transition"
                    style={{
                      borderColor: sourceType === "video" ? "#ea580b" : "#e2e8f0",
                      backgroundColor: sourceType === "video" ? "#fff7ed" : "#ffffff",
                    }}
                  >
                    <div className="flex items-center gap-2">
                      <PlayCircle className="h-4 w-4 text-[#ea580b]" />
                      <p className="text-sm font-semibold text-slate-800">Video Upload</p>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">One video file • Max 500MB</p>
                  </button>
                </div>

                {sourceType === "video" && (
                  <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setVideoInputMode("file")}
                      className="rounded-lg border px-3 py-2 text-sm font-semibold transition"
                      style={{
                        borderColor: videoInputMode === "file" ? "#ea580b" : "#e2e8f0",
                        backgroundColor: videoInputMode === "file" ? "#fff7ed" : "#ffffff",
                        color: videoInputMode === "file" ? "#ea580b" : "#475569",
                      }}
                    >
                      Upload Video File
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setVideoInputMode("url");
                        setVideoFile(null);
                        setVideoFileName("");
                        setVideoFileSizeMb(0);
                        setDraftGenerated(false);
                      }}
                      className="rounded-lg border px-3 py-2 text-sm font-semibold transition"
                      style={{
                        borderColor: videoInputMode === "url" ? "#ea580b" : "#e2e8f0",
                        backgroundColor: videoInputMode === "url" ? "#fff7ed" : "#ffffff",
                        color: videoInputMode === "url" ? "#ea580b" : "#475569",
                      }}
                    >
                      Use Video URL
                    </button>
                  </div>
                )}

                {sourceType === "video" && videoInputMode === "url" ? (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Video URL
                    </label>
                    <input
                      type="url"
                      value={videoSourceUrl}
                      onChange={handleVideoUrlChange}
                      placeholder="https://example.com/video.mp4 or video page URL"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                    />
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-sm font-semibold text-slate-600 transition hover:border-orange-300 hover:bg-orange-50/40">
                    <FileUp className="h-5 w-5 text-[#ea580b]" />
                    {sourceType === "pdf" ? "Upload Source PDF" : "Upload Source Video"}
                    <input
                      type="file"
                      accept={sourceType === "pdf" ? ".pdf,application/pdf" : "video/*,.mp4,.mov,.mkv,.webm"}
                      className="hidden"
                      onChange={sourceType === "pdf" ? handlePdfUpload : handleVideoUpload}
                    />
                  </label>
                )}

                {activeSourceName && (
                  <div className="mt-4 rounded-lg border border-slate-200 bg-white px-4 py-3">
                    <p className="text-sm font-semibold text-slate-800">{activeSourceName}</p>
                    <p className="text-xs text-slate-500">{activeSourceMeta}</p>
                  </div>
                )}

                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-800">AI Presenter + Voice</p>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
                      <input
                        type="checkbox"
                        checked={generatePresenterAssets}
                        onChange={(event) => setGeneratePresenterAssets(event.target.checked)}
                        className="accent-[#ea580b]"
                      />
                      Enable
                    </label>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      value={presenterName}
                      onChange={(event) => setPresenterName(event.target.value)}
                      placeholder="Presenter name"
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                      disabled={!generatePresenterAssets}
                    />
                    <select
                      value={presenterVoice}
                      onChange={(event) => setPresenterVoice(event.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                      disabled={!generatePresenterAssets}
                    >
                      <option value="alloy">Alloy</option>
                      <option value="ash">Ash</option>
                      <option value="ballad">Ballad</option>
                      <option value="coral">Coral</option>
                      <option value="echo">Echo</option>
                      <option value="fable">Fable</option>
                      <option value="nova">Nova</option>
                      <option value="onyx">Onyx</option>
                      <option value="sage">Sage</option>
                      <option value="shimmer">Shimmer</option>
                    </select>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    PDF/Video source can generate narrator scripts + real voice audio per lesson.
                  </p>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={generateDraftFromSource}
                    disabled={!canGenerateDraft || generatingDraft}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition ${
                      canGenerateDraft
                        ? "bg-[#38BDF8] hover:bg-[#0EA5E9]"
                        : "bg-orange-500 hover:bg-orange-600"
                    }`}
                  >
                    <Sparkles className="h-4 w-4" />
                    {generatingDraft ? "Generating..." : "Generate Draft"}
                  </button>
                  <span className="text-xs font-semibold text-slate-500">
                    Supported sources: PDF (20MB), Video file (500MB), or Video URL • Choose one source type
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h3 className="text-base font-semibold text-slate-900">Draft Summary</h3>
                <div className="mt-3 space-y-2 text-sm text-slate-600">
                  <p className="flex items-center gap-2">
                    {draftGenerated ? (
                      <CheckCircle2 className="h-4 w-4 text-[#ea580b]" />
                    ) : (
                      <XCircle className="h-4 w-4 text-slate-400" />
                    )}
                    Course draft generated
                  </p>
                  <p className="flex items-center gap-2">
                    {draftGenerated ? (
                      <CheckCircle2 className="h-4 w-4 text-[#ea580b]" />
                    ) : (
                      <XCircle className="h-4 w-4 text-slate-400" />
                    )}
                    Assessment draft generated
                  </p>
                  <p className="flex items-center gap-2">
                    {draftGenerated && audioLessonsCount > 0 ? (
                      <CheckCircle2 className="h-4 w-4 text-[#ea580b]" />
                    ) : (
                      <XCircle className="h-4 w-4 text-slate-400" />
                    )}
                    Voice lessons generated
                  </p>
                  <p>Micro-lessons: <span className="font-semibold text-slate-800">{microLessons.length}</span></p>
                  <p>Questions: <span className="font-semibold text-slate-800">{assessmentQuestions.length}</span></p>
                  {voiceGenerationNote ? (
                    <p className="text-xs text-slate-500">{voiceGenerationNote}</p>
                  ) : null}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-lg font-semibold text-slate-900">Course Review & Edit</h2>
                <p className="text-sm text-slate-500">
                  Edit title/description, topic tags, and all generated micro-lessons before publish.
                </p>
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  <input
                    value={courseTitle}
                    onChange={(e) => {
                      setCourseTitle(e.target.value);
                      setCourseDirty(true);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                    placeholder="Course title"
                  />
                  <input
                    value={topicTag}
                    onChange={(e) => {
                      setTopicTag(e.target.value);
                      setCourseDirty(true);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                    placeholder="Topic tag"
                  />
                  <input
                    value={roleTag}
                    onChange={(e) => {
                      setRoleTag(e.target.value);
                      setCourseDirty(true);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                    placeholder="Role category"
                  />
                  <textarea
                    value={courseDescription}
                    onChange={(e) => {
                      setCourseDescription(e.target.value);
                      setCourseDirty(true);
                    }}
                    rows={2}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                    placeholder="Course description"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900">Micro-Lessons (3 to 7 min)</h3>
                  <button
                    type="button"
                    onClick={addLesson}
                    className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-semibold text-[#ea580b]"
                  >
                    Add Lesson
                  </button>
                </div>
                <div className="space-y-3">
                  {microLessons.map((lesson, index) => (
                    <div key={lesson.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Lesson {index + 1}</p>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveLesson(lesson.id, "up")}
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveLesson(lesson.id, "down")}
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeLesson(lesson.id)}
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_120px]">
                        <input
                          value={lesson.title}
                          onChange={(e) => updateLesson(lesson.id, "title", e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                        />
                        <input
                          type="number"
                          min={3}
                          max={7}
                          value={lesson.durationMinutes}
                          onChange={(e) =>
                            updateLesson(
                              lesson.id,
                              "durationMinutes",
                              Math.max(3, Math.min(7, Number(e.target.value) || 3)),
                            )
                          }
                          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={lesson.description}
                        onChange={(e) => updateLesson(lesson.id, "description", e.target.value)}
                        className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                      />
                      {(lesson.presenterName || lesson.audioUrl || lesson.script) && (
                        <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
                          <div className="mb-2 flex items-center gap-2 text-xs text-slate-600">
                            {lesson.presenterAvatarUrl ? (
                              <img
                                src={lesson.presenterAvatarUrl}
                                alt={lesson.presenterName || "Presenter"}
                                className="h-7 w-7 rounded-full border border-slate-200 object-cover"
                              />
                            ) : (
                              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-100">
                                <UserRound className="h-4 w-4 text-slate-500" />
                              </span>
                            )}
                            <span className="font-semibold">{lesson.presenterName || presenterName}</span>
                            <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-[#ea580b]">
                              {presenterVoice}
                            </span>
                          </div>
                          {lesson.script ? (
                            <p className="text-xs text-slate-600 line-clamp-3">{buildNarrationSnippet(lesson.script)}</p>
                          ) : null}
                          {lesson.audioUrl ? (
                            <div className="mt-2">
                              <p className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                                <Volume2 className="h-3.5 w-3.5" />
                                Narration Preview
                              </p>
                              <audio controls preload="none" src={lesson.audioUrl} className="w-full" />
                            </div>
                          ) : null}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-lg font-semibold text-slate-900">Assessment Review & Pass Threshold</h2>
                <p className="text-sm text-slate-500">
                  Edit generated questions, set correct answers, and configure threshold and certificate rules.
                </p>

                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  <input
                    value={assessmentTitle}
                    onChange={(e) => {
                      setAssessmentTitle(e.target.value);
                      setAssessmentDirty(true);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                    placeholder="Assessment title"
                  />
                  <div className="grid grid-cols-[1fr_80px] gap-2">
                    <input
                      type="range"
                      min={50}
                      max={100}
                      value={passThreshold}
                      onChange={(e) => {
                        setPassThreshold(Number(e.target.value));
                        setAssessmentDirty(true);
                      }}
                      className="accent-[#ea580b]"
                    />
                    <input
                      type="number"
                      min={50}
                      max={100}
                      value={passThreshold}
                      onChange={(e) => {
                        const value = Math.max(50, Math.min(100, Number(e.target.value) || 70));
                        setPassThreshold(value);
                        setAssessmentDirty(true);
                      }}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                    />
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="radio"
                      checked={isAssessmentMandatory}
                      onChange={() => {
                        setIsAssessmentMandatory(true);
                        setAssessmentDirty(true);
                      }}
                      className="accent-[#ea580b]"
                    />
                    Mandatory
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="radio"
                      checked={!isAssessmentMandatory}
                      onChange={() => {
                        setIsAssessmentMandatory(false);
                        setAssessmentDirty(true);
                      }}
                      className="accent-[#ea580b]"
                    />
                    Optional
                  </label>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={certificateOnPass}
                      onChange={(e) => {
                        setCertificateOnPass(e.target.checked);
                        setAssessmentDirty(true);
                      }}
                      className="accent-[#ea580b]"
                    />
                    Generate certificate on pass
                  </label>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-semibold text-slate-900">Question Editor</h3>
                  <button
                    type="button"
                    onClick={addQuestion}
                    className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-semibold text-[#ea580b]"
                  >
                    Add Question
                  </button>
                </div>

                <div className="space-y-3">
                  {assessmentQuestions.map((question, questionIndex) => (
                    <div key={question.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Question {questionIndex + 1}</p>
                        <button
                          type="button"
                          onClick={() => removeQuestion(question.id)}
                          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        value={question.question}
                        onChange={(e) => updateQuestion(question.id, e.target.value)}
                        className="mb-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                      />
                      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                        {question.options.map((option, optionIndex) => (
                          <div key={`${question.id}-${optionIndex}`} className="flex items-center gap-2">
                            <input
                              type="radio"
                              checked={question.correctOptionIndex === optionIndex}
                              onChange={() => updateCorrectOption(question.id, optionIndex)}
                              className="accent-[#ea580b]"
                            />
                            <input
                              value={option}
                              onChange={(e) =>
                                updateOption(question.id, optionIndex as 0 | 1 | 2 | 3, e.target.value)
                              }
                              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="mb-3 flex items-center gap-2">
                  <FileText className="h-5 w-5 text-[#ea580b]" />
                  <h3 className="text-base font-semibold text-slate-900">Course Publishing</h3>
                </div>
                <p className="text-sm text-slate-600">
                  Publish and unpublish course independently. Unpublish removes visibility but preserves learner completion records.
                </p>
                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                  <p>Status: <span className="font-semibold text-slate-900">{coursePublished ? "Published" : "Unpublished"}</span></p>
                  <p>Version: <span className="font-semibold text-slate-900">v{courseVersion}</span></p>
                  <p>Completion records retained: <span className="font-semibold text-slate-900">Yes</span></p>
                </div>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={publishCourse}
                    className="rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
                  >
                    {coursePublished && courseDirty ? "Republish New Version" : "Publish Course"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCoursePublished(false)}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Unpublish
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="mb-3 flex items-center gap-2">
                  <ClipboardCheck className="h-5 w-5 text-[#ea580b]" />
                  <h3 className="text-base font-semibold text-slate-900">Assessment Publishing</h3>
                </div>
                <p className="text-sm text-slate-600">
                  Publish and unpublish assessment independently. Updated threshold applies to future attempts only.
                </p>
                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                  <p>Status: <span className="font-semibold text-slate-900">{assessmentPublished ? "Published" : "Unpublished"}</span></p>
                  <p>Version: <span className="font-semibold text-slate-900">v{assessmentVersion}</span></p>
                  <p>Pass threshold: <span className="font-semibold text-slate-900">{passThreshold}%</span></p>
                </div>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={publishAssessment}
                    className="rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
                  >
                    {assessmentPublished && assessmentDirty ? "Republish New Version" : "Publish Assessment"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAssessmentPublished(false)}
                    className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    Unpublish
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Files className="h-5 w-5 text-[#ea580b]" />
                  <h3 className="text-lg font-semibold text-slate-900">Content Library</h3>
                </div>
                <p className="text-xs font-semibold text-slate-500">Instance-authored courses and assessments only</p>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Title</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Type</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Created</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Published</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Completion Rate</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Average Score</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {libraryEntries.map((entry) => (
                      <tr key={entry.id}>
                        <td className="px-3 py-2 font-medium text-slate-800">{entry.title}</td>
                        <td className="px-3 py-2 text-slate-600">{entry.type}</td>
                        <td className="px-3 py-2 text-slate-600">{entry.createdAt}</td>
                        <td className="px-3 py-2">
                          <span className={`rounded-full px-2 py-1 text-xs font-semibold ${entry.published ? "bg-orange-100 text-orange-700" : "bg-slate-100 text-slate-600"}`}>
                            {entry.published ? "Published" : "Draft"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{entry.completionRate}%</td>
                        <td className="px-3 py-2 text-slate-600">
                          {entry.type === "Assessment" ? `${entry.averageScore ?? 0}%` : "-"}
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => duplicateLibraryEntry(entry)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            Duplicate
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CourseContentModal({
  course,
  assessments,
  loading,
  error,
  autoPlayToken,
  onClose,
}: {
  course: Course;
  assessments: AssessmentContent[];
  loading: boolean;
  error: string;
  autoPlayToken: number;
  onClose: () => void;
}) {
  const statusLabel = (course.status || "draft").replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
  const playableLessons = useMemo(
    () =>
      course.microLessons
        .map((lesson, lessonIndex) => ({ ...lesson, lessonIndex }))
        .filter((lesson) => Boolean(lesson.audioUrl || lesson.script || lesson.presenterName)),
    [course.microLessons],
  );
  const [activePreviewLesson, setActivePreviewLesson] = useState(0);

  useEffect(() => {
    setActivePreviewLesson(0);
  }, [course.id]);

  const activeLesson = playableLessons[activePreviewLesson] || null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 px-4 py-8 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">{course.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded-full bg-orange-50 px-2.5 py-1 text-[#ea580b]">{course.category}</span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">{statusLabel}</span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">v{course.version}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            aria-label="Close course details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700 sm:grid-cols-3">
          <p><span className="font-semibold text-slate-900">Source:</span> {course.sourceName || "-"}</p>
          <p><span className="font-semibold text-slate-900">Topic:</span> {course.topicTag || "-"}</p>
          <p><span className="font-semibold text-slate-900">Track:</span> {course.roleTag || "-"}</p>
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-base font-semibold text-slate-900">Course Description</h3>
          <p className="mt-2 text-sm text-slate-600">
            {course.description || "No description available for this course yet."}
          </p>
        </div>

        {activeLesson && (
          <div className="mt-4 rounded-xl border border-orange-200 bg-orange-50/50 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-900">Course Player</h3>
              <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-[#ea580b]">
                Lesson {activeLesson.lessonIndex + 1}
              </span>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center gap-2 text-xs text-slate-600">
                {activeLesson.presenterAvatarUrl ? (
                  <img
                    src={activeLesson.presenterAvatarUrl}
                    alt={activeLesson.presenterName || "Presenter"}
                    className="h-7 w-7 rounded-full border border-slate-200 object-cover"
                  />
                ) : (
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-slate-100">
                    <UserRound className="h-4 w-4 text-slate-500" />
                  </span>
                )}
                <span className="font-semibold">{activeLesson.presenterName || "AI Instructor"}</span>
              </div>
              <p className="text-sm font-semibold text-slate-800">{activeLesson.title}</p>
              {activeLesson.script ? (
                <p className="mt-1 text-xs text-slate-600">{buildNarrationSnippet(activeLesson.script)}</p>
              ) : null}
              {activeLesson.audioUrl ? (
                <div className="mt-2">
                  <audio
                    key={`${course.id}-${activeLesson.lessonIndex}-${autoPlayToken}`}
                    controls
                    autoPlay={Boolean(autoPlayToken)}
                    preload="none"
                    src={activeLesson.audioUrl}
                    className="w-full"
                  />
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">No narration audio available for this lesson.</p>
              )}
            </div>
          </div>
        )}

        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-base font-semibold text-slate-900">Micro-Lessons</h3>
          {course.microLessons.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No lessons found.</p>
          ) : (
            <div className="mt-3 space-y-2">
              {course.microLessons.map((lesson, index) => (
                <div key={`${course.id}-lesson-${index}`} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="text-sm font-semibold text-slate-800">
                    {index + 1}. {lesson.title}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{lesson.durationMinutes} min</p>
                  <p className="mt-2 text-sm text-slate-600">{lesson.description}</p>
                  {(lesson.presenterName || lesson.audioUrl || lesson.script) && (
                    <div className="mt-2 rounded-md border border-slate-200 bg-white p-2">
                      <div className="mb-2 flex items-center gap-2 text-xs text-slate-600">
                        {lesson.presenterAvatarUrl ? (
                          <img
                            src={lesson.presenterAvatarUrl}
                            alt={lesson.presenterName || "Presenter"}
                            className="h-6 w-6 rounded-full border border-slate-200 object-cover"
                          />
                        ) : (
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-slate-100">
                            <UserRound className="h-3.5 w-3.5 text-slate-500" />
                          </span>
                        )}
                        <span className="font-semibold">{lesson.presenterName || "AI Instructor"}</span>
                      </div>
                      {lesson.script ? <p className="text-xs text-slate-600">{buildNarrationSnippet(lesson.script)}</p> : null}
                      {lesson.audioUrl ? (
                        <button
                          type="button"
                          onClick={() => {
                            const indexToPlay = playableLessons.findIndex(
                              (playable) => playable.lessonIndex === index,
                            );
                            if (indexToPlay >= 0) setActivePreviewLesson(indexToPlay);
                          }}
                          className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-1 text-[11px] font-semibold text-orange-700 transition hover:bg-orange-100"
                        >
                          <PlayCircle className="h-3.5 w-3.5" />
                          Play Lesson
                        </button>
                      ) : null}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-base font-semibold text-slate-900">Linked Assessments</h3>
          {loading && <p className="mt-2 text-sm text-slate-500">Loading assessments...</p>}
          {!loading && error && <p className="mt-2 text-sm font-medium text-red-600">{error}</p>}
          {!loading && !error && assessments.length === 0 && (
            <p className="mt-2 text-sm text-slate-500">No linked assessment found for this course.</p>
          )}
          {!loading && !error && assessments.length > 0 && (
            <div className="mt-3 space-y-3">
              {assessments.map((assessment) => {
                const questions = Array.isArray(assessment.questions)
                  ? assessment.questions.filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
                  : [];
                const assessmentStatus = String(assessment.status || "draft")
                  .replace(/_/g, " ")
                  .replace(/\b\w/g, (ch) => ch.toUpperCase());
                return (
                  <div key={assessment.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-800">{assessment.title}</p>
                      <p className="text-xs font-semibold text-slate-600">
                        {assessmentStatus} • v{assessment.version || 1}
                      </p>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Questions: {assessment.question_count || questions.length} • Pass threshold: {assessment.pass_threshold || 70}%
                    </p>
                    {questions.length > 0 && (
                      <div className="mt-2 space-y-2">
                        {questions.map((question, index) => (
                          <div key={`${assessment.id}-q-${index}`} className="rounded-md border border-slate-200 bg-white p-2">
                            <p className="text-sm font-medium text-slate-700">
                              Q{index + 1}. {String(question.question || "")}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CoursesPage() {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("latest");
  const [category, setCategory] = useState("all");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedContentType, setSelectedContentType] = useState<string>("learning-path");
  const [isCreateBuilderOpen, setIsCreateBuilderOpen] = useState(false);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [courseLoadError, setCourseLoadError] = useState("");
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [linkedAssessments, setLinkedAssessments] = useState<AssessmentContent[]>([]);
  const [loadingLinkedAssessments, setLoadingLinkedAssessments] = useState(false);
  const [linkedAssessmentsError, setLinkedAssessmentsError] = useState("");
  const [coursePreviewAutoplayToken, setCoursePreviewAutoplayToken] = useState(0);

  const loadCourses = async () => {
    setLoadingCourses(true);
    try {
      const records = await fetchCourseRecords({ sort: "latest" });
      setCourses(records.map(mapCourseRecord));
      setCourseLoadError("");
    } catch (error) {
      console.error("Failed to fetch courses", error);
      setCourseLoadError("Unable to load courses from backend.");
    } finally {
      setLoadingCourses(false);
    }
  };

  useEffect(() => {
    loadCourses();
  }, []);

  const openCourseContent = async (course: Course, options?: { autoplay?: boolean }) => {
    setSelectedCourse(course);
    setCoursePreviewAutoplayToken(options?.autoplay ? Date.now() : 0);
    setLoadingLinkedAssessments(true);
    setLinkedAssessmentsError("");
    try {
      const assessments = await fetchAssessmentRecords({ course_id: course.id, sort: "latest" });
      setLinkedAssessments(assessments);
    } catch (error) {
      console.error("Failed to fetch linked assessments", error);
      setLinkedAssessments([]);
      setLinkedAssessmentsError("Unable to load linked assessments from backend.");
    } finally {
      setLoadingLinkedAssessments(false);
    }
  };

  const openCoursePlayback = async (course: Course) => {
    await openCourseContent(course, { autoplay: true });
  };

  const sorted = useMemo(() => {
    const searchTerm = search.trim().toLowerCase();

    const filtered = courses.filter((c) => {
      const matchSearch = searchTerm ? c.title.toLowerCase().includes(searchTerm) : true;
      const matchCategory = category === "all" || c.category.toLowerCase() === category.toLowerCase();
      return matchSearch && matchCategory;
    });

    return [...filtered].sort((a, b) => {
      if (sort === "price-asc") return parseFloat(a.price.slice(1)) - parseFloat(b.price.slice(1));
      if (sort === "price-desc") return parseFloat(b.price.slice(1)) - parseFloat(a.price.slice(1));
      if (sort === "rating") return b.rating - a.rating;
      return a.id - b.id;
    });
  }, [courses, search, sort, category]);

  if (isCreateBuilderOpen) {
    return (
      <BrdCourseBuilder
        selectedType={selectedContentType}
        onClose={() => setIsCreateBuilderOpen(false)}
        onSave={async ({ course, assessment }) => {
          const createdCourse = await createCourseRecord(course);
          await createAssessmentRecord({
            ...assessment,
            course_id: createdCourse.id,
          });
          await loadCourses();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Courses</h1>
          <button
            className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition"
            style={{ backgroundColor: "#ea580b" }}
            onClick={() => {
              setSelectedContentType("learning-path");
              setIsCreateModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Content
          </button>
        </div>

        <div className="mb-7 flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-xs sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search in your courses..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 outline-none ring-[#ea580b] transition focus:ring-2"
            />
          </div>

          <div className="flex-1" />

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] transition focus:ring-2"
          >
            <option value="latest">Sort by Latest</option>
            <option value="price-asc">Price: Low to High</option>
            <option value="price-desc">Price: High to Low</option>
            <option value="rating">Top Rated</option>
          </select>

          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] transition focus:ring-2"
          >
            <option value="all">All Category</option>
            <option value="developments">Developments</option>
            <option value="design">Design</option>
            <option value="marketing">Marketing</option>
            <option value="data science">Data Science</option>
          </select>
        </div>

        <section className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {loadingCourses && (
            <div className="col-span-full py-16 text-center text-sm text-slate-500">
              Loading courses...
            </div>
          )}
          {!loadingCourses && sorted.map((course) => (
            <CourseCard
              key={course.id}
              course={course}
              onOpen={(item) => openCourseContent(item)}
              onPlay={openCoursePlayback}
            />
          ))}
          {!loadingCourses && sorted.length === 0 && (
            <div className="col-span-full py-16 text-center text-sm text-slate-400">
              No courses found matching your criteria.
            </div>
          )}
        </section>

        {courseLoadError && (
          <p className="mt-4 text-center text-xs font-medium text-red-600">{courseLoadError}</p>
        )}

        <p className="mt-8 text-center text-xs text-slate-400">
          Showing {sorted.length} of {courses.length} courses
        </p>
      </main>

      {selectedCourse && (
        <CourseContentModal
          course={selectedCourse}
          assessments={linkedAssessments}
          loading={loadingLinkedAssessments}
          error={linkedAssessmentsError}
          autoPlayToken={coursePreviewAutoplayToken}
          onClose={() => {
            setSelectedCourse(null);
            setLinkedAssessments([]);
            setLinkedAssessmentsError("");
            setCoursePreviewAutoplayToken(0);
          }}
        />
      )}

      {isCreateModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 py-8 backdrop-blur-[2px]"
          onClick={() => setIsCreateModalOpen(false)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between">
              <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">Create new content</h2>
              <button
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                onClick={() => setIsCreateModalOpen(false)}
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {contentOptions.map((option) => {
                const Icon = option.icon;
                const isSelected = selectedContentType === option.id;

                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setSelectedContentType(option.id)}
                    className="rounded-xl border p-4 text-left transition hover:shadow-sm"
                    style={{
                      borderColor: isSelected ? "#ea580b" : "#e2e8f0",
                      backgroundColor: isSelected ? "#fff7ed" : "#f8fafc",
                    }}
                  >
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md"
                          style={{ backgroundColor: option.iconBg, color: option.iconColor }}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="text-base font-semibold text-slate-800">{option.title}</span>
                      </div>

                      {option.aiPowered && (
                        <span className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-700">
                          <Sparkles className="h-3.5 w-3.5" style={{ color: "#ea580b" }} />
                          Ai Powered
                        </span>
                      )}
                    </div>

                    <p className="text-sm leading-relaxed text-slate-500">{option.description}</p>
                  </button>
                );
              })}
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                className="rounded-lg px-5 py-2.5 text-sm font-semibold text-white transition"
                style={{ backgroundColor: "#ea580b" }}
                onClick={() => {
                  setIsCreateModalOpen(false);
                  setIsCreateBuilderOpen(true);
                }}
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
