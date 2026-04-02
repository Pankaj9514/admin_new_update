"use client";

import { type ChangeEvent, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  FileUp,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import { createAssessmentRecord, fetchAssessmentRecords } from "@/lib/database";
import type { AssessmentContent } from "@/lib/types";

type AssessmentStatus = "Draft" | "Published" | "Unpublished";

type AssessmentRecord = {
  id: number;
  title: string;
  createdAt: string;
  status: AssessmentStatus;
  completionRate: number;
  averageScore: number;
  version: number;
  questionCount: number;
  passThreshold: number;
  mandatory: boolean;
  certificateOnPass: boolean;
};

type AssessmentQuestion = {
  id: number;
  question: string;
  options: [string, string, string, string];
  correctOptionIndex: number;
};

type BuilderStep = 1 | 2 | 3 | 4 | 5;

const toUiStatus = (status?: string): AssessmentStatus => {
  if (status === "published") return "Published";
  if (status === "unpublished") return "Unpublished";
  return "Draft";
};

const toApiStatus = (status: AssessmentStatus): "draft" | "published" | "unpublished" => {
  if (status === "Published") return "published";
  if (status === "Unpublished") return "unpublished";
  return "draft";
};

const formatDate = (isoDate?: string) =>
  isoDate
    ? new Date(isoDate).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      });

const mapAssessment = (record: AssessmentContent): AssessmentRecord => ({
  id: record.id,
  title: record.title || "Untitled Assessment",
  createdAt: formatDate(record.created_at),
  status: toUiStatus(record.status),
  completionRate: Number(record.completion_rate || 0),
  averageScore: Number(record.average_score || 0),
  version: Number(record.version || 1),
  questionCount: Number(record.question_count || (record.questions?.length || 0)),
  passThreshold: Number(record.pass_threshold || 70),
  mandatory: Boolean(record.mandatory),
  certificateOnPass: Boolean(record.certificate_on_pass),
});

function statusChip(status: AssessmentStatus) {
  if (status === "Published") {
    return "bg-orange-100 text-orange-700";
  }
  if (status === "Unpublished") {
    return "bg-slate-200 text-slate-700";
  }
  return "bg-slate-100 text-slate-600";
}

function AssessmentBuilder({
  existingAssessments,
  onClose,
  onSave,
}: {
  existingAssessments: AssessmentRecord[];
  onClose: () => void;
  onSave: (record: AssessmentRecord) => Promise<void> | void;
}) {
  const [step, setStep] = useState<BuilderStep>(1);
  const [error, setError] = useState("");
  const [pdfFileName, setPdfFileName] = useState("");
  const [pdfSizeMb, setPdfSizeMb] = useState(0);
  const [draftGenerated, setDraftGenerated] = useState(false);
  const [assessmentTitle, setAssessmentTitle] = useState("Generated Instance Assessment");
  const [questions, setQuestions] = useState<AssessmentQuestion[]>([]);
  const [passThreshold, setPassThreshold] = useState(70);
  const [mandatory, setMandatory] = useState(true);
  const [certificateOnPass, setCertificateOnPass] = useState(false);
  const [published, setPublished] = useState(false);
  const [everPublished, setEverPublished] = useState(false);
  const [version, setVersion] = useState(1);
  const [dirty, setDirty] = useState(false);
  const [duplicateEntries, setDuplicateEntries] = useState<AssessmentRecord[]>([]);

  const stepLabels: Record<BuilderStep, string> = {
    1: "Step: 1  PDF Upload & Draft Generation",
    2: "Step: 2  Assessment Review & Edit",
    3: "Step: 3  Pass Threshold & Settings",
    4: "Step: 4  Publish / Unpublish Controls",
    5: "Step: 5  Content Library",
  };

  const now = useMemo(
    () =>
      new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    [],
  );

  const currentStatus: AssessmentStatus = published
    ? "Published"
    : everPublished
      ? "Unpublished"
      : "Draft";

  const currentRecord: AssessmentRecord = {
    id: Date.now(),
    title: `${assessmentTitle} v${version}`,
    createdAt: now,
    status: currentStatus,
    completionRate: published ? 31 : 0,
    averageScore: published ? 74 : 0,
    version,
    questionCount: questions.length,
    passThreshold,
    mandatory,
    certificateOnPass,
  };

  const libraryRows = [...existingAssessments, ...duplicateEntries, currentRecord];

  const handlePdfUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      setError("Only PDF is supported.");
      return;
    }

    const sizeMb = file.size / (1024 * 1024);
    if (sizeMb > 20) {
      setError("Maximum PDF size is 20MB.");
      return;
    }

    setPdfFileName(file.name);
    setPdfSizeMb(Number(sizeMb.toFixed(2)));
    setError("");
  };

  const generateDraft = () => {
    if (!pdfFileName) {
      setError("Upload a PDF first.");
      return;
    }

    const generatedQuestions: AssessmentQuestion[] = Array.from({ length: 10 }, (_, index) => ({
      id: index + 1,
      question: `Generated question ${index + 1} from uploaded PDF`,
      options: [
        "Option A from source",
        "Option B from source",
        "Option C from source",
        "Option D from source",
      ],
      correctOptionIndex: 0,
    }));

    setQuestions(generatedQuestions);
    setAssessmentTitle(`${pdfFileName.replace(/\.pdf$/i, "")} Assessment`);
    setDraftGenerated(true);
    setDirty(true);
    setError("");
  };

  const updateQuestionText = (id: number, value: string) => {
    setQuestions((prev) =>
      prev.map((question) =>
        question.id === id ? { ...question, question: value } : question,
      ),
    );
    setDirty(true);
  };

  const updateOption = (id: number, optionIndex: 0 | 1 | 2 | 3, value: string) => {
    setQuestions((prev) =>
      prev.map((question) => {
        if (question.id !== id) return question;
        const options = [...question.options] as [string, string, string, string];
        options[optionIndex] = value;
        return { ...question, options };
      }),
    );
    setDirty(true);
  };

  const updateCorrectOption = (id: number, optionIndex: number) => {
    setQuestions((prev) =>
      prev.map((question) =>
        question.id === id
          ? { ...question, correctOptionIndex: optionIndex }
          : question,
      ),
    );
    setDirty(true);
  };

  const addQuestion = () => {
    if (questions.length >= 20) {
      setError("Maximum 20 questions allowed.");
      return;
    }

    setQuestions((prev) => [
      ...prev,
      {
        id: Date.now(),
        question: "New question",
        options: ["Option A", "Option B", "Option C", "Option D"],
        correctOptionIndex: 0,
      },
    ]);
    setError("");
    setDirty(true);
  };

  const removeQuestion = (id: number) => {
    setQuestions((prev) => prev.filter((question) => question.id !== id));
    setDirty(true);
  };

  const publishAssessment = () => {
    if (!published) {
      setPublished(true);
      setEverPublished(true);
      setDirty(false);
      return;
    }

    if (dirty) {
      setVersion((prev) => prev + 1);
      setDirty(false);
    }
  };

  const unpublishAssessment = () => {
    setPublished(false);
  };

  const duplicateEntry = (record: AssessmentRecord) => {
    setDuplicateEntries((prev) => [
      {
        ...record,
        id: Date.now() + prev.length,
        title: `${record.title} (Copy)`,
        createdAt: now,
        status: "Draft",
        version: 1,
      },
      ...prev,
    ]);
  };

  const goNext = async () => {
    if (step === 1) {
      if (!draftGenerated) {
        setError("Generate draft questions from PDF before continuing.");
        return;
      }
      setError("");
      setStep(2);
      return;
    }

    if (step === 2) {
      if (questions.length === 0) {
        setError("At least 1 question is required.");
        return;
      }
      setError("");
      setStep(3);
      return;
    }

    if (step === 3) {
      if (passThreshold < 50 || passThreshold > 100) {
        setError("Pass threshold must be 50% to 100%.");
        return;
      }
      setError("");
      setStep(4);
      return;
    }

    if (step === 4) {
      setStep(5);
      return;
    }

    try {
      await onSave(currentRecord);
      onClose();
    } catch (saveError) {
      console.error("Failed to save assessment", saveError);
      setError("Failed to save assessment to backend. Please try again.");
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
              <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">
                Assessment Authoring Studio
              </h1>
            </div>
            <p className="text-center text-sm font-semibold text-slate-700">{stepLabels[step]}</p>
            <div className="flex justify-start gap-2 lg:justify-end">
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep((prev) => (prev > 1 ? ((prev - 1) as BuilderStep) : prev))}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Back
                </button>
              )}
              <button
                type="button"
                onClick={goNext}
                className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-orange-600"
              >
                {step === 5 ? "Finish" : "Continue"}
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-5 gap-2">
            {Array.from({ length: 5 }, (_, index) => index + 1).map((value) => (
              <div
                key={value}
                className="h-1 rounded-full"
                style={{ backgroundColor: value <= step ? "#ea580b" : "#e2e8f0" }}
              />
            ))}
          </div>
        </div>

        <div className="space-y-4 p-4 sm:p-6">
          {error && (
            <div className="rounded-lg border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-700">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-5 xl:col-span-2">
                <h2 className="text-lg font-semibold text-slate-900">
                  PDF Upload & Draft Assessment Generation
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Upload one PDF (max 20MB). System generates draft MCQ assessment with 4 options each.
                </p>
                <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-sm font-semibold text-slate-600 transition hover:border-orange-300 hover:bg-orange-50/40">
                  <FileUp className="h-5 w-5 text-[#ea580b]" />
                  Upload PDF
                  <input type="file" accept=".pdf,application/pdf" className="hidden" onChange={handlePdfUpload} />
                </label>
                {pdfFileName && (
                  <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-sm font-semibold text-slate-800">{pdfFileName}</p>
                    <p className="text-xs text-slate-500">{pdfSizeMb} MB</p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={generateDraft}
                  className={`mt-4 inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition ${
                    pdfFileName ? "bg-[#38BDF8] hover:bg-[#0EA5E9]" : "bg-orange-500 hover:bg-orange-600"
                  }`}
                >
                  <Sparkles className="h-4 w-4" />
                  Generate Draft
                </button>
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
                    Assessment draft generated
                  </p>
                  <p>Questions: <span className="font-semibold text-slate-900">{questions.length}</span></p>
                  <p>Question type: <span className="font-semibold text-slate-900">MCQ (4 options)</span></p>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">Assessment Review & Edit</h2>
                  <p className="text-sm text-slate-500">
                    Edit question text/options/correct answer. Default 10 questions, maximum 20.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addQuestion}
                  className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-semibold text-[#ea580b]"
                >
                  Add Question
                </button>
              </div>

              <input
                value={assessmentTitle}
                onChange={(e) => {
                  setAssessmentTitle(e.target.value);
                  setDirty(true);
                }}
                className="mb-4 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                placeholder="Assessment title"
              />

              <div className="space-y-3">
                {questions.map((question, questionIndex) => (
                  <div key={question.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Question {questionIndex + 1}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeQuestion(question.id)}
                        className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <textarea
                      value={question.question}
                      onChange={(e) => updateQuestionText(question.id, e.target.value)}
                      rows={2}
                      className="mb-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                    />

                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      {question.options.map((option, optionIndex) => (
                        <label key={`${question.id}-${optionIndex}`} className="flex items-center gap-2">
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
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-lg font-semibold text-slate-900">Pass Threshold</h2>
                <p className="text-sm text-slate-500">Range: 50% to 100%. Default: 70%.</p>
                <div className="mt-4 grid grid-cols-[1fr_90px] items-center gap-2">
                  <input
                    type="range"
                    min={50}
                    max={100}
                    value={passThreshold}
                    onChange={(e) => {
                      setPassThreshold(Number(e.target.value));
                      setDirty(true);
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
                      setDirty(true);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none ring-[#ea580b] focus:ring-2"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-lg font-semibold text-slate-900">Assessment Settings</h2>
                <div className="mt-4 space-y-4">
                  <div className="flex items-center gap-6">
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="radio"
                        checked={mandatory}
                        onChange={() => {
                          setMandatory(true);
                          setDirty(true);
                        }}
                        className="accent-[#ea580b]"
                      />
                      Mandatory
                    </label>
                    <label className="flex items-center gap-2 text-sm text-slate-700">
                      <input
                        type="radio"
                        checked={!mandatory}
                        onChange={() => {
                          setMandatory(false);
                          setDirty(true);
                        }}
                        className="accent-[#ea580b]"
                      />
                      Optional
                    </label>
                  </div>

                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={certificateOnPass}
                      onChange={(e) => {
                        setCertificateOnPass(e.target.checked);
                        setDirty(true);
                      }}
                      className="accent-[#ea580b]"
                    />
                    Generate certificate on pass
                  </label>
                </div>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-semibold text-slate-900">Publish / Unpublish</h2>
              <p className="mt-1 text-sm text-slate-500">
                Unpublish removes from user view but completion records are retained. Republish after edits increments version.
              </p>
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                <p>Status: <span className="font-semibold text-slate-900">{currentStatus}</span></p>
                <p>Version: <span className="font-semibold text-slate-900">v{version}</span></p>
                <p>Questions: <span className="font-semibold text-slate-900">{questions.length}</span></p>
                <p>Pass threshold: <span className="font-semibold text-slate-900">{passThreshold}%</span></p>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={publishAssessment}
                  className="rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
                >
                  {published && dirty ? "Republish New Version" : "Publish Assessment"}
                </button>
                <button
                  type="button"
                  onClick={unpublishAssessment}
                  className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Unpublish
                </button>
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-semibold text-slate-900">Content Library</h2>
              <p className="mt-1 text-sm text-slate-500">
                Instance-authored assessments only.
              </p>
              <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Title</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Created</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Published</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Completion</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Avg Score</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-700">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {libraryRows.map((record) => (
                      <tr key={record.id}>
                        <td className="px-3 py-2 font-medium text-slate-800">{record.title}</td>
                        <td className="px-3 py-2 text-slate-600">{record.createdAt}</td>
                        <td className="px-3 py-2">
                          <span className={`rounded-full px-2 py-1 text-xs font-semibold ${statusChip(record.status)}`}>
                            {record.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{record.completionRate}%</td>
                        <td className="px-3 py-2 text-slate-600">
                          {record.averageScore > 0 ? `${record.averageScore}%` : "-"}
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => duplicateEntry(record)}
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

export default function AssessmentsPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | AssessmentStatus>("all");
  const [sort, setSort] = useState("latest");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [assessments, setAssessments] = useState<AssessmentRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const loadAssessments = async () => {
    setLoading(true);
    try {
      const records = await fetchAssessmentRecords();
      setAssessments(records.map(mapAssessment));
      setLoadError("");
    } catch (error) {
      console.error("Failed to fetch assessments", error);
      setLoadError("Unable to load assessments from backend.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAssessments();
  }, []);

  const filteredAssessments = useMemo(() => {
    const term = search.trim().toLowerCase();
    const bySearch = assessments.filter((record) =>
      term ? record.title.toLowerCase().includes(term) : true,
    );
    const byStatus =
      status === "all"
        ? bySearch
        : bySearch.filter((record) => record.status === status);

    return [...byStatus].sort((a, b) => {
      if (sort === "score") return b.averageScore - a.averageScore;
      if (sort === "title") return a.title.localeCompare(b.title);
      return b.id - a.id;
    });
  }, [assessments, search, sort, status]);

  const total = assessments.length;
  const published = assessments.filter((record) => record.status === "Published").length;
  const avgScore =
    assessments.length > 0
      ? Math.round(
          assessments.reduce((acc, record) => acc + record.averageScore, 0) /
            assessments.length,
        )
      : 0;
  const avgCompletion =
    assessments.length > 0
      ? Math.round(
          assessments.reduce((acc, record) => acc + record.completionRate, 0) /
            assessments.length,
        )
      : 0;

  if (isBuilderOpen) {
    return (
      <AssessmentBuilder
        existingAssessments={assessments}
        onClose={() => setIsBuilderOpen(false)}
        onSave={async (record) => {
          const normalizedTitle = record.title.replace(/\sv\d+$/i, "").trim() || "Generated Assessment";
          await createAssessmentRecord({
            title: normalizedTitle,
            status: toApiStatus(record.status),
            version: record.version,
            question_count: record.questionCount,
            pass_threshold: record.passThreshold,
            mandatory: record.mandatory,
            certificate_on_pass: record.certificateOnPass,
            completion_rate: record.completionRate,
            average_score: record.averageScore,
          });
          await loadAssessments();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-4 sm:p-6">
      <div className="mx-auto w-full max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Assessments</h1>
            <p className="mt-1 text-sm text-slate-500">
              Instance-authored assessment management (BRD aligned).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsCreateModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
          >
            <Plus className="h-4 w-4" />
            Add Assessment
          </button>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{total}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Published</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{published}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Avg Score</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{avgScore}%</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Avg Completion</p>
            <p className="mt-2 text-2xl font-bold text-slate-900">{avgCompletion}%</p>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="relative w-full max-w-xs sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search assessments..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 outline-none ring-[#ea580b] transition focus:ring-2"
            />
          </div>
          <select
            value={status}
            onChange={(e) =>
              setStatus(e.target.value as "all" | AssessmentStatus)
            }
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
          >
            <option value="all">All Status</option>
            <option value="Draft">Draft</option>
            <option value="Published">Published</option>
            <option value="Unpublished">Unpublished</option>
          </select>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none ring-[#ea580b] focus:ring-2"
          >
            <option value="latest">Sort by Latest</option>
            <option value="score">Sort by Score</option>
            <option value="title">Sort by Title</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Title</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Status</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Questions</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Threshold</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Completion</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Avg Score</th>
                <th className="px-3 py-3 text-left font-semibold text-slate-700">Version</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-slate-500">Loading assessments...</td>
                </tr>
              ) : filteredAssessments.map((assessment) => (
                <tr key={assessment.id}>
                  <td className="px-3 py-3 font-medium text-slate-800">{assessment.title}</td>
                  <td className="px-3 py-3">
                    <span
                      className={`rounded-full px-2 py-1 text-xs font-semibold ${statusChip(
                        assessment.status,
                      )}`}
                    >
                      {assessment.status}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-slate-600">{assessment.questionCount}</td>
                  <td className="px-3 py-3 text-slate-600">{assessment.passThreshold}%</td>
                  <td className="px-3 py-3 text-slate-600">{assessment.completionRate}%</td>
                  <td className="px-3 py-3 text-slate-600">{assessment.averageScore}%</td>
                  <td className="px-3 py-3 text-slate-600">v{assessment.version}</td>
                </tr>
              ))}
              {!loading && filteredAssessments.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-slate-500">No assessments found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {loadError && (
          <p className="mt-3 text-xs font-medium text-red-600">{loadError}</p>
        )}

        <p className="mt-4 text-xs text-slate-500">
          Assessment results shown here are for instance-authored assessments only.
        </p>
      </div>

      {isCreateModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4 py-8 backdrop-blur-[2px]"
          onClick={() => setIsCreateModalOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-5 flex items-start justify-between">
              <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
                Create Assessment
              </h2>
              <button
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                onClick={() => setIsCreateModalOpen(false)}
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl border border-orange-300 bg-orange-50 p-4">
              <h3 className="text-base font-semibold text-slate-900">
                PDF-Based Instance Assessment
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                BRD flow: upload PDF, generate draft MCQ assessment, review/edit, set threshold, publish, manage in content library.
              </p>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                className="rounded-lg bg-orange-500 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-600"
                onClick={() => {
                  setIsCreateModalOpen(false);
                  setIsBuilderOpen(true);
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
